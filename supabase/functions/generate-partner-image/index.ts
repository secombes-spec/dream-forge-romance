import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { partnerId, scenarioContext } = await req.json();
    const REPLICATE_API_TOKEN = Deno.env.get("REPLICATE_API_TOKEN");
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

    if (!REPLICATE_API_TOKEN) throw new Error("Clé REPLICATE manquante");

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // 1. Initialisation Bucket
    const { data: buckets } = await supabase.storage.listBuckets();
    if (!buckets?.find(b => b.name === 'partner_gallery')) {
        await supabase.storage.createBucket('partner_gallery', { public: true });
    }

    const { data: partner } = await supabase.from("virtual_partners").select("*").eq("id", partnerId).single();
    if (!partner) throw new Error("Partner not found");

    // 2. SCAN VISUEL (Récupération ou Création)
    let visualDescription = partner.visual_description;

    if (!visualDescription && OPENAI_API_KEY) {
        // Logique de scan (inchangée, permet de fixer le visage)
        const { data: firstImage } = await supabase.from("partner_images").select("image_url").eq("partner_id", partnerId).order("created_at", { ascending: true }).limit(1).single();
        const refUrl = firstImage?.image_url || partner.image_url;

        if (refUrl) {
            try {
                const analysisRes = await fetch("https://api.openai.com/v1/chat/completions", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
                    body: JSON.stringify({
                        model: "gpt-4o",
                        messages: [
                            { role: "system", content: "Describe physical traits: Age, Ethnicity, Eye color, Hair style/color, Body shape. Dense prompt." },
                            { role: "user", content: [{ type: "image_url", image_url: { url: refUrl } }] }
                        ],
                        max_tokens: 100
                    })
                });
                const analysisData = await analysisRes.json();
                visualDescription = analysisData.choices?.[0]?.message?.content;
                if (visualDescription) await supabase.from("virtual_partners").update({ visual_description: visualDescription }).eq("id", partnerId);
            } catch (e) { console.error("Scan failed", e); }
        }
    }

    if (!visualDescription) visualDescription = `young ${partner.ethnicity} woman, ${partner.age} years old, ${partner.hair_color} hair`;

    // 3. PROMPT
    const prompt = `Photo of ${visualDescription}. Wearing ${partner.style}. ${scenarioContext ? `In ${scenarioContext}. Medium shot.` : `Close up portrait.`} High quality, 8k.`;
    console.log("PROMPT:", prompt);

    // 4. APPEL API CORRECT (L'URL MAGIQUE)
    // On utilise l'endpoint du MODELE, pas l'endpoint générique. Plus besoin de Version ID.
    const response = await fetch("https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions", {
      method: "POST",
      headers: { Authorization: `Token ${REPLICATE_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { 
            prompt, 
            aspect_ratio: "1:1",
            go_fast: true,
            megapixels: "1",
            output_format: "webp",
            disable_safety_checker: true 
        }
      })
    });

    if (response.status !== 201) {
        const txt = await response.text();
        throw new Error(`Replicate API Error (${response.status}): ${txt}`);
    }

    const prediction = await response.json();
    
    // VERIFICATION CRITIQUE : C'est ici que tu avais l'erreur "undefined reading get"
    if (!prediction || !prediction.urls || !prediction.urls.get) {
        console.error("Invalid API Response:", prediction);
        throw new Error("L'API Replicate a répondu un format inattendu (pas d'URL de suivi).");
    }

    let resultUrl = null;
    let attempts = 0;
    
    while (attempts < 60 && !resultUrl) {
        await new Promise(r => setTimeout(r, 1000));
        const check = await fetch(prediction.urls.get, { headers: { Authorization: `Token ${REPLICATE_API_TOKEN}` } });
        const checkData = await check.json();
        if (checkData.status === 'succeeded') resultUrl = checkData.output[0];
        else if (checkData.status === 'failed') throw new Error(checkData.error || "Generation failed");
        attempts++;
    }

    if (!resultUrl) throw new Error("Timeout");

    // 5. Sauvegarde
    const imageRes = await fetch(resultUrl);
    const imageBlob = await imageRes.blob();
    const fileName = `${partnerId}/${Date.now()}.webp`;

    const { error: uploadError } = await supabase.storage.from('partner_gallery').upload(fileName, imageBlob, { contentType: 'image/webp', upsert: false });
    if (uploadError) throw new Error("Storage Error: " + uploadError.message);

    const { data: { publicUrl } } = supabase.storage.from('partner_gallery').getPublicUrl(fileName);

    await supabase.from('partner_images').insert({ partner_id: partnerId, image_url: publicUrl, love_level: partner.love_level || 0 });

    return new Response(JSON.stringify({ imageUrl: publicUrl }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (error) {
    console.error("Critical Error:", error);
    return new Response(JSON.stringify({ error: error.message }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});