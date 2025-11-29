import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

function cleanJson(text: string) {
  try {
    let clean = text.replace(/```json/g, "").replace(/```/g, "").trim();
    const firstOpen = clean.indexOf("{");
    const lastClose = clean.lastIndexOf("}");
    if (firstOpen !== -1 && lastClose !== -1) {
      clean = clean.substring(firstOpen, lastClose + 1);
    }
    return JSON.parse(clean);
  } catch (e) {
    console.error("JSON Parse Error on:", text);
    throw new Error("OpenAI a renvoyé un format illisible.");
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    // 0. SÉCURITÉ
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error("Token manquant");
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);
    if (userError || !user) throw new Error("Utilisateur invalide");
    const userId = user.id; 

    const { gender, age, hairColor, eyeColor, ethnicity, environment, style, other } = await req.json();
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    const REPLICATE_API_TOKEN = Deno.env.get("REPLICATE_API_TOKEN");

    // 1. CRÉATION DU PERSONNAGE (OpenAI)
    // Prompt renforcé pour le prénom
    const analysisPrompt = `
    Crée un personnage de dating UNIQUE basé sur :
    Sexe: ${gender}, Age: ${age}, Origine: ${ethnicity}, Divers: "${other}".
    
    TES TÂCHES :
    1. Détermine le TYPE : "HUMAN" (réaliste) ou "FANTASY" (alien, monstre, elfe...).
    2. INVENTE un Prénom ("name") : Il doit être beau, original et correspondre à l'origine/espèce. Pas de "Inconnu".
    3. Rédige le Prompt Système ("system_prompt") : Personnalité riche, consciente de son physique.
    
    Réponds UNIQUEMENT avec le JSON suivant :
    { 
      "type": "HUMAN ou FANTASY", 
      "name": "Prénom Inventé Ici", 
      "system_prompt": "Tu es [Prénom]..." 
    }
    `;

    const analysisRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini", 
        messages: [{ role: "system", content: "Tu es un créateur de personnages. Tu réponds uniquement en JSON." }, { role: "user", content: analysisPrompt }],
        temperature: 0.8 // Un peu de créativité pour le nom
      }),
    });

    if (!analysisRes.ok) throw new Error(`OpenAI Error: ${analysisRes.statusText}`);
    const analysisData = await analysisRes.json();
    const profileData = cleanJson(analysisData.choices[0].message.content);

    // Sécurité Nom
    const partnerName = profileData.name && profileData.name.length > 1 ? profileData.name : "Partenaire Mystère";

    // 2. ADN PHYSIQUE
    let directorSystemPrompt = "You are a Visual Director.";
    let styleInstruction = "";

    if (profileData.type === "FANTASY") {
        styleInstruction = `
        SUBJECT IS NON-HUMAN / FANTASY.
        1. Use terms like "Alien entity", "Humanoid creature", "CGI Masterpiece", "Cinematic".
        2. If teeth/fangs mentioned -> FORCE "mouth slightly open showing fangs".
        `;
    } else {
        styleInstruction = `
        SUBJECT IS HUMAN.
        1. STYLE: Raw photo, film grain, realistic texture, unpolished, fujifilm.
        `;
    }

    const visualDirectorPrompt = `
    Write a PHYSICAL DESCRIPTION for FLUX.
    Subject: ${gender}, ${age} years old.
    FEATURES: "${other}".
    Appearance: ${hairColor} hair, ${eyeColor} eyes, ${ethnicity}.
    
    INSTRUCTIONS:
    ${styleInstruction}
    
    Output ONLY the prompt string in English.
    `;

    const promptRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "system", content: directorSystemPrompt }, { role: "user", content: visualDirectorPrompt }],
        temperature: 0.7
      }),
    });
    const promptData = await promptRes.json();
    const physicalDNA = promptData.choices[0].message.content.trim();

    // 3. GÉNÉRATION IMAGE (Replicate)
    const finalPrompt = `Full body shot, camera distance 3 meters. ${physicalDNA}, wearing ${style}, standing in ${environment}. Looking at camera. Highly detailed, 8k.`;

    const repRes = await fetch("https://api.replicate.com/v1/models/black-forest-labs/flux-dev/predictions", {
      method: "POST",
      headers: { Authorization: `Bearer ${REPLICATE_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { 
            prompt: finalPrompt,
            aspect_ratio: "2:3",
            output_format: "webp",
            output_quality: 90,
            guidance_scale: 3.5,
            safety_tolerance: 5
        }
      })
    });
    
    const repData = await repRes.json();
    if (!repRes.ok) throw new Error("Replicate API Error: " + JSON.stringify(repData));
    if (repData.error) throw new Error("Replicate Refusal: " + repData.error);

    let replicateUrl = null;
    let attempts = 0;
    const getUrl = repData.urls.get;
    
    while (attempts < 60 && !replicateUrl) {
        await new Promise(r => setTimeout(r, 1000));
        const check = await fetch(getUrl, { headers: { Authorization: `Bearer ${REPLICATE_API_TOKEN}` }});
        const checkData = await check.json();
        
        if (checkData.status === 'succeeded') {
            replicateUrl = checkData.output[0];
        } else if (checkData.status === 'failed') {
            throw new Error("Génération échouée : " + JSON.stringify(checkData.error));
        }
        attempts++;
    }

    if (!replicateUrl) throw new Error("Image timeout");

    // 4. STOCKAGE
    const imageResponse = await fetch(replicateUrl);
    const imageBlob = await imageResponse.blob();
    const fileName = `${userId}/${Date.now()}.webp`;
    const { error: uploadError } = await supabase.storage
        .from('partner-photos')
        .upload(fileName, imageBlob, { contentType: 'image/webp', upsert: false });

    if (uploadError) throw new Error("Upload Error: " + uploadError.message);

    const { data: { publicUrl } } = supabase.storage.from('partner-photos').getPublicUrl(fileName);

    // 5. SAUVEGARDE BDD
    const storedPrompt = `[${profileData.type}] ${physicalDNA}`;
    
    const { data: partner, error } = await supabase.from("virtual_partners").insert({
        user_id: userId,
        name: partnerName, // Utilisation du nom généré vérifié
        age: parseInt(age),
        hair_color: hairColor,
        eye_color: eyeColor,
        ethnicity: ethnicity,
        environment: environment,
        style: style,
        other: other,
        system_prompt: profileData.system_prompt,
        image_url: publicUrl,
        image_prompt: storedPrompt,
        love_level: 0
    }).select().single();

    if (error) throw new Error("Erreur DB Insert: " + error.message);

    return new Response(JSON.stringify({ partnerId: partner.id }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (e) {
    console.error("Critical Error:", e);
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: corsHeaders });
  }
});