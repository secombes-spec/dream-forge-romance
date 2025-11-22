import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { partnerId } = await req.json();

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    const REPLICATE_API_TOKEN = Deno.env.get("REPLICATE_API_TOKEN");

    // 1. Récup infos physiques + niveau actuel
    const { data: partner } = await supabase
      .from("virtual_partners")
      .select("gender, ethnicity, hair_color, eye_color, style, environment, love_level")
      .eq("id", partnerId)
      .single();

    if (!partner) throw new Error("Partner not found");

    // 2. Déterminer l'expression selon le Love Level
    const lvl = partner.love_level;
    let expression = "neutral expression, looking at camera";
    if (lvl >= 20) expression = "slight smile, friendly look";
    if (lvl >= 50) expression = "happy, warm smile, blushing";
    if (lvl >= 80) expression = "excited, very happy, love in eyes, romantic gaze";
    if (lvl === 100) expression = "crying of joy, overwhelming happiness, deep love";

    // 3. Prompt Replicate
    const prompt = `A realistic photo of a ${partner.gender === 'Homme' ? 'man' : 'woman'}, ${partner.ethnicity}, ${partner.hair_color} hair, ${partner.eye_color} eyes, wearing ${partner.style}, in a ${partner.environment}. ${expression}. High quality, photorealistic, 8k.`;

    // 4. Appel Replicate (Flux-Schnell)
    const output = await fetch("https://api.replicate.com/v1/predictions", {
      method: "POST",
      headers: { Authorization: `Token ${REPLICATE_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        version: "f410b1c6b5a26b5d02258564045d674916a33618541280994167e01f36826161",
        input: { prompt, aspect_ratio: "1:1" }
      })
    });
    
    const prediction = await output.json();
    
    // Polling simple (attendre l'image)
    let resultUrl = null;
    let attempts = 0;
    while (attempts < 10 && !resultUrl) {
        await new Promise(r => setTimeout(r, 1000));
        const check = await fetch(prediction.urls.get, { 
            headers: { Authorization: `Token ${REPLICATE_API_TOKEN}` }
        });
        const checkData = await check.json();
        if (checkData.status === 'succeeded') resultUrl = checkData.output[0];
        else if (checkData.status === 'failed') break;
        attempts++;
    }

    // 5. Sauvegarde Image
    if (resultUrl) {
        await supabase.from("partner_images").insert({
            partner_id: partnerId,
            image_url: resultUrl,
            love_level: lvl
        });
    }

    return new Response(JSON.stringify({ imageUrl: resultUrl }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: corsHeaders });
  }
});