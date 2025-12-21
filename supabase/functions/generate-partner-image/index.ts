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
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

    if (!OPENAI_API_KEY) throw new Error("Clé OPENAI_API_KEY manquante");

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

    // =================================================================
    // ÉTAPE 1 : RÉCUPÉRATION / CRÉATION DE LA RÉFÉRENCE (Prompt Maître)
    // =================================================================
    let visualDescription = partner.visual_description;

    // Si on n'a pas encore le "Prompt Maître" en base, on doit le créer
    if (!visualDescription) {
        console.log("🔍 Pas de description de référence. Recherche de la 1ère image...");

        // On cherche l'image la plus ancienne (Reference Image)
        const { data: firstImage } = await supabase
            .from("partner_images")
            .select("image_url")
            .eq("partner_id", partnerId)
            .order("created_at", { ascending: true })
            .limit(1)
            .single();

        const refUrl = firstImage?.image_url || partner.image_url;

        if (refUrl) {
            console.log("📸 Image de référence trouvée, analyse par GPT-4o...");
            // On demande à GPT-4o de créer le prompt parfait pour DALL-E 3
            const visionRes = await fetch("https://api.openai.com/v1/chat/completions", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
                body: JSON.stringify({
                    model: "gpt-4o",
                    messages: [
                        {
                            role: "system",
                            content: "You are an expert prompt engineer for DALL-E 3. Your task is to analyze a face and create a generic, consistent physical description. Focus ONLY on permanent traits: Age, Ethnicity, Skin tone, Face shape, Eye color & shape, Hair color & style & length, Body type. Do NOT describe the clothes or the background. The output must be a concise paragraph describing the person."
                        },
                        {
                            role: "user",
                            content: [{ type: "image_url", image_url: { url: refUrl } }]
                        }
                    ],
                    max_tokens: 200
                })
            });

            const visionData = await visionRes.json();
            visualDescription = visionData.choices?.[0]?.message?.content;
            console.log("✅ Description générée :", visualDescription);

            // On sauvegarde ce "Prompt Maître" pour toujours
            if (visualDescription) {
                await supabase.from("virtual_partners").update({ visual_description: visualDescription }).eq("id", partnerId);
            }
        } else {
            // Fallback si vraiment aucune image n'existe (rare)
            visualDescription = `A beautiful ${partner.age} year old ${partner.ethnicity} woman with ${partner.hair_color} hair.`;
        }
    }

    // =================================================================
    // ÉTAPE 2 : GÉNÉRATION DALL-E 3 (Avec le Prompt Maître)
    // =================================================================
    
    // Construction du Prompt Final
    // On combine : [Description Physique Fixe] + [Contexte Variable] + [Style]
    let fullPrompt = "";
    const style = `wearing ${partner.style}`;
    
    if (scenarioContext) {
        fullPrompt = `Photo of ${visualDescription}. She is ${style}. 
        CONTEXT: ${scenarioContext}. 
        FRAMING: Wide shot or Full body shot to show the environment. 
        STYLE: Realistic lifestyle photography, natural lighting, high quality.`;
    } else {
        fullPrompt = `Photo of ${visualDescription}. She is ${style}. 
        FRAMING: Close-up portrait looking at camera. 
        STYLE: High quality portrait photography.`;
    }

    console.log("🎨 Generating with DALL-E 3:", fullPrompt);

    const dalleRes = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
        body: JSON.stringify({
            model: "dall-e-3",
            prompt: fullPrompt,
            n: 1,
            size: "1024x1792", // Format PORTRAIT (Vertical) idéal pour les photos de plain-pied
            quality: "hd",     // Qualité max
            style: "natural"   // Important pour éviter l'effet "plastique/3D" de DALL-E
        })
    });

    const dalleData = await dalleRes.json();
    
    if (dalleData.error) {
        throw new Error(`DALL-E Error: ${dalleData.error.message}`);
    }

    const tempUrl = dalleData.data[0].url;

    // =================================================================
    // ÉTAPE 3 : SAUVEGARDE
    // =================================================================
    const imageRes = await fetch(tempUrl);
    const imageBlob = await imageRes.blob();
    const fileName = `${partnerId}/${Date.now()}.png`;

    const { error: uploadError } = await supabase.storage
      .from('partner_gallery')
      .upload(fileName, imageBlob, { contentType: 'image/png', upsert: false });

    if (uploadError) throw new Error("Upload Error: " + uploadError.message);

    const { data: { publicUrl } } = supabase.storage.from('partner_gallery').getPublicUrl(fileName);

    await supabase.from('partner_images').insert({
        partner_id: partnerId,
        image_url: publicUrl,
        love_level: partner.love_level || 0,
    });

    return new Response(JSON.stringify({ imageUrl: publicUrl }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (error) {
    console.error("Error:", error);
    // On renvoie l'erreur proprement au frontend
    return new Response(JSON.stringify({ error: error.message }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});