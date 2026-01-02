import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    // 1. ON RÉCUPÈRE TOUT LE BODY D'ABORD POUR DEBUGGER
    const body = await req.json();
    console.log("DEBUG - BODY REÇU DU FRONTEND :", JSON.stringify(body));

    // 2. EXTRACTION ROBUSTE (On gère plusieurs orthographes possibles au cas où)
    // Le front envoie peut-être "hairColor" ou "cheveux" au lieu de "hair_color"
    const age = body.age;
    const ethnicity = body.ethnicity || body.origine || "origine inconnue";
    const hair_color = body.hair_color || body.hairColor || body.cheveux || body.hair || "couleur indéfinie";
    const eye_color = body.eye_color || body.eyeColor || body.yeux || body.eyes || "couleur indéfinie";
    const style = body.style || body.style_vestimentaire || "casual";
    const details = body.details || body.divers || ""; // <--- C'est ici pour l'anneau dans le nez !
    const userId = body.userId;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

    let finalUserId = userId;
    if (!finalUserId) {
        const authHeader = req.headers.get('Authorization');
        if (authHeader) {
            const { data: { user } } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
            finalUserId = user?.id;
        }
    }
    if (!finalUserId) throw new Error("User ID manquant.");

    // 3. PROFIL GPT-4o : On injecte les détails (anneau nez) ici
    const systemPrompt = `Tu es un expert en création de personnages réalistes.
    Génère un profil JSON pour une femme de ${age} ans, d'origine ${ethnicity}.
    
    CARACTÉRISTIQUES IMPOSÉES :
    - Cheveux : ${hair_color}
    - Yeux : ${eye_color}
    - Détails particuliers à inclure impérativement : ${details} (ex: tatouage, piercing, accessoire...)
    
    Consigne : Même si les yeux/cheveux sont atypiques (ex: rouge, vert), traite-les comme des choix esthétiques réels (teinture, lentilles) sur une humaine.
    
    JSON : { "name": "Prénom", "system_prompt": "Personnalité incluant les détails physiques", "visual_description": "Description physique précise incluant les détails (nez, accessoires...)", "visual_summary": "Résumé" }`;

    const profileRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o",
        messages: [{ role: "system", content: systemPrompt }],
        response_format: { type: "json_object" }
      }),
    });
    const profileData = await profileRes.json();
    const profile = JSON.parse(profileData.choices[0].message.content);

    // 4. IMAGE (gpt-image-1) : On injecte les détails (anneau nez) ici aussi
    const imagePrompt = `Photorealistic portrait of a real ${age} year old ${ethnicity} human woman. 
    MANDATORY FEATURES: ${hair_color} hair, ${eye_color} eyes.
    DISTINCTIVE DETAILS: ${details}.
    Look details: ${profile.visual_description}. 
    Outfit: ${style}. 
    SKIN TEXTURE: Real human skin, natural pores.
    STYLE: High quality photography, 8k, Fujifilm XT4, natural lighting, sharp focus. 
    REALISM: This is a real person.`;

    console.log("PROMPT GÉNÉRÉ :", imagePrompt);

    const imageRes = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: "gpt-image-1",
        prompt: imagePrompt,
        n: 1,
        size: "1024x1024"
      })
    });

    const imageData = await imageRes.json();

    if (imageData.error) {
        console.error("API ERROR:", JSON.stringify(imageData));
        throw new Error(imageData.error.message);
    }

    // Récupération Base64
    const b64Json = imageData.data?.[0]?.b64_json;
    if (!b64Json) {
        console.error("Réponse sans b64_json:", JSON.stringify(imageData));
        throw new Error("L'API n'a pas renvoyé de champ 'b64_json'.");
    }

    // Conversion Base64 -> Blob
    const binString = atob(b64Json);
    const len = binString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binString.charCodeAt(i);
    }
    const imageBlob = new Blob([bytes], { type: "image/png" });

    // Upload Storage
    const fileName = `profile_${Date.now()}.png`;

    await supabase.storage.createBucket('partner_gallery', { public: true });
    
    const { error: uploadError } = await supabase.storage
      .from('partner_gallery')
      .upload(fileName, imageBlob, { contentType: 'image/png', upsert: false });

    if (uploadError) throw new Error("Erreur Upload: " + uploadError.message);

    const { data: { publicUrl } } = supabase.storage.from('partner_gallery').getPublicUrl(fileName);

    // Insertion BDD
    const { data: partner, error: dbError } = await supabase
      .from("virtual_partners")
      .insert({
        user_id: finalUserId,
        name: profile.name,
        age: parseInt(age),
        ethnicity: ethnicity,
        hair_color: hair_color, // On sauvegarde la valeur reçue correctement
        eye_color: eye_color,   // On sauvegarde la valeur reçue correctement
        style: style,
        system_prompt: profile.system_prompt,
        visual_description: profile.visual_description,
        image_url: publicUrl,
        image_prompt: imagePrompt,
        love_level: 0
      })
      .select()
      .single();

    if (dbError) throw new Error(dbError.message);

    return new Response(JSON.stringify(partner), { 
      headers: { ...corsHeaders, "Content-Type": "application/json" } 
    });

  } catch (error) {
    console.error("CRITICAL ERROR:", error);
    return new Response(JSON.stringify({ error: error.message }), { 
      status: 500, 
      headers: { ...corsHeaders, "Content-Type": "application/json" } 
    });
  }
});