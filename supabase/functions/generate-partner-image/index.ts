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

    // Initialisation Bucket si besoin
    const { data: buckets } = await supabase.storage.listBuckets();
    if (!buckets?.find(b => b.name === 'partner_gallery')) {
        await supabase.storage.createBucket('partner_gallery', { public: true });
    }

    const { data: partner } = await supabase.from("virtual_partners").select("*").eq("id", partnerId).single();
    if (!partner) throw new Error("Partner not found");

    // =================================================================
    // PHASE 1 : SCAN / IDENTITÉ
    // =================================================================
    let visualDescription = partner.visual_description;

    // Si pas de description ou si elle est "sale", on utilise les données brutes
    if (!visualDescription || /3d|cartoon|sorry|assist|character/i.test(visualDescription)) {
         // Fallback simple pour ne pas bloquer
         visualDescription = `${partner.hair_color} hair, ${partner.eye_color} eyes, ${partner.ethnicity} features`;
    }

    // =================================================================
    // PHASE 2 : PROMPT (Adapté pour gpt-image-1)
    // =================================================================
    
    // Nettoyage mots interdits
    let safeFeatures = visualDescription
        .replace(/3d|render|cgi|character|model|doll|chest|body/gi, "") 
        .replace(/\d+\s*(years?|yrs?)\s*old/gi, "")
        .replace(/woman|lady|girl|female/gi, "");

    const subjectIdentity = `a ${partner.age} year old ${partner.ethnicity} woman`;
    const style = `wearing ${partner.style || "casual stylish clothes"}`;

    let finalPrompt = "";

    if (scenarioContext) {
        finalPrompt = `A cinematic shot of ${subjectIdentity}.
        VISUAL DETAILS: ${safeFeatures}.
        OUTFIT: ${style}.
        ACTIVITY: ${scenarioContext}.
        FRAMING: Medium shot.
        AESTHETIC: High resolution, photorealistic, 35mm film grain, soft natural lighting, Fujifilm XT4 style.`; 
    } else {
        finalPrompt = `A close-up portrait of ${subjectIdentity}.
        VISUAL DETAILS: ${safeFeatures}.
        OUTFIT: ${style}.
        Looking at camera, slight smile. 
        AESTHETIC: Professional photography, sharp focus, 8k, studio lighting, highly detailed skin.`;
    }

    console.log("🎨 PROMPT GPT-IMAGE-1:", finalPrompt);

    // =================================================================
    // PHASE 3 : GÉNÉRATION (Base64 + gpt-image-1)
    // =================================================================
    const imageRes = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
        body: JSON.stringify({
            model: "gpt-image-1", // Ton modèle spécifique
            prompt: finalPrompt,
            n: 1,
            size: "1024x1024" // On reste sur du carré ou 1024x1792 si supporté par ce modèle
            // PAS de 'style', PAS de 'quality', PAS de 'response_format' explicite
        })
    });

    const imageData = await imageRes.json();
    
    if (imageData.error) {
        console.error("API Error:", imageData.error);
        throw new Error(`GPT-Image Error: ${imageData.error.message}`);
    }

    // RÉCUPÉRATION DU BASE64
    const b64Json = imageData.data?.[0]?.b64_json;

    if (!b64Json) {
        console.error("Réponse reçue (sans b64_json):", JSON.stringify(imageData));
        throw new Error("L'API n'a pas renvoyé de champ 'b64_json'.");
    }

    // CONVERSION BASE64 -> BLOB
    const binString = atob(b64Json);
    const len = binString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binString.charCodeAt(i);
    }
    const imageBlob = new Blob([bytes], { type: "image/png" });

    // SAUVEGARDE STORAGE
    const fileName = `${partnerId}/${Date.now()}.png`;

    const { error: uploadError } = await supabase.storage
      .from('partner_gallery')
      .upload(fileName, imageBlob, { contentType: 'image/png', upsert: false });

    if (uploadError) throw new Error("Upload Error: " + uploadError.message);

    const { data: { publicUrl } } = supabase.storage.from('partner_gallery').getPublicUrl(fileName);

    // LOG EN BASE
    await supabase.from('partner_images').insert({
        partner_id: partnerId,
        image_url: publicUrl,
        love_level: partner.love_level || 0,
        used_prompt: finalPrompt 
    });

    return new Response(JSON.stringify({ imageUrl: publicUrl }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (error) {
    console.error("Critical Error:", error);
    return new Response(JSON.stringify({ error: error.message }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});