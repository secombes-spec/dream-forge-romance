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

    // 1. Infos
    const { data: partner } = await supabase
      .from("virtual_partners")
      .select("love_level, image_prompt, environment, user_id")
      .eq("id", partnerId)
      .single();

    if (!partner) throw new Error("Partner not found");

    // 2. DÉTECTION DU TYPE (Humain ou Fantasy ?)
    // On a stocké le tag [FANTASY] ou [HUMAN] au début du prompt dans create-partner
    const isFantasy = partner.image_prompt.includes("[FANTASY]");
    // On nettoie le prompt pour enlever ce tag technique
    const cleanPhysicalDNA = partner.image_prompt.replace("[FANTASY]", "").replace("[HUMAN]", "").trim();

    // 3. Style & Bouche
    let styleKeywords = "";
    let mouthInstruction = "";

    if (isFantasy) {
        styleKeywords = "Cinematic movie still, sci-fi masterpiece, special effects, 8k";
        // Pour les aliens, on force souvent la bouche ouverte pour voir les crocs/dents
        if (cleanPhysicalDNA.includes("teeth") || cleanPhysicalDNA.includes("fangs")) {
            mouthInstruction = ", mouth slightly open showing teeth";
        }
    } else {
        styleKeywords = "Raw photo, film grain, realistic texture, fujifilm, unpolished";
    }

    // 4. Expression
    const lvl = partner.love_level;
    let expression = `Neutral expression${mouthInstruction}`;
    if (lvl >= 20) expression = `Slight smile${mouthInstruction}, looking at viewer`;
    if (lvl >= 50) expression = `Happy warm smile${mouthInstruction}`;
    if (lvl >= 80) expression = "Excited, laughing";
    if (lvl === 100) expression = "Crying of joy, overwhelming emotion";

    // 5. Cadrages (Toujours variés et larges)
    const framings = [
        "Medium shot, waist-up, camera distance 2m",
        "Cowboy shot (from knees up), camera distance 3m", 
        "Full body shot, standing, camera distance 4m",
        "Wide angle candid shot",
        "Sitting pose, full body visible"
    ];
    const randomFraming = framings[Math.floor(Math.random() * framings.length)];
    const poses = ["standing", "leaning", "walking", "posing", "relaxed"];
    const randomPose = poses[Math.floor(Math.random() * poses.length)];

    // 6. Prompt FINAL
    const prompt = `${randomFraming}. ${cleanPhysicalDNA}, ${randomPose}, in ${partner.environment}. ${expression}. ${styleKeywords}.`;

    // 7. Replicate
    const output = await fetch("https://api.replicate.com/v1/models/black-forest-labs/flux-dev/predictions", {
      method: "POST",
      headers: { Authorization: `Bearer ${REPLICATE_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { 
            prompt, 
            aspect_ratio: "2:3", 
            output_format: "webp", 
            output_quality: 100,
            guidance_scale: 3.5
        }
      })
    });
    
    const prediction = await output.json();
    if (!output.ok || !prediction.urls) throw new Error("Replicate Error");
    
    let replicateUrl = null;
    let attempts = 0;
    while (attempts < 60 && !replicateUrl) {
        await new Promise(r => setTimeout(r, 1000));
        const check = await fetch(prediction.urls.get, { headers: { Authorization: `Bearer ${REPLICATE_API_TOKEN}` }});
        const checkData = await check.json();
        if (checkData.status === 'succeeded') replicateUrl = checkData.output[0];
        else if (checkData.status === 'failed') break;
        attempts++;
    }
    if (!replicateUrl) throw new Error("Timeout");

    // 8. Stockage
    const imageResponse = await fetch(replicateUrl);
    const imageBlob = await imageResponse.blob();
    const fileName = `${partner.user_id}/${Date.now()}.webp`;
    const { error: uploadError } = await supabase.storage
        .from('partner-photos')
        .upload(fileName, imageBlob, { contentType: 'image/webp', upsert: false });

    if (uploadError) throw new Error("Upload Error");
    const { data: { publicUrl } } = supabase.storage.from('partner-photos').getPublicUrl(fileName);

    await supabase.from("partner_images").insert({
        partner_id: partnerId,
        image_url: publicUrl,
        love_level: lvl
    });
    
    if (randomFraming.includes("Selfie") || randomFraming.includes("Close-up") || randomFraming.includes("Medium")) {
        await supabase.from("virtual_partners").update({ image_url: publicUrl }).eq("id", partnerId);
    }

    return new Response(JSON.stringify({ imageUrl: publicUrl }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: corsHeaders });
  }
});