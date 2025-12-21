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

    // Initialisation du Bucket (au cas où)
    const { data: buckets } = await supabase.storage.listBuckets();
    if (!buckets?.find(b => b.name === 'partner_gallery')) {
        await supabase.storage.createBucket('partner_gallery', { public: true });
    }

    const { data: partner } = await supabase.from("virtual_partners").select("*").eq("id", partnerId).single();
    if (!partner) throw new Error("Partner not found");

    // =================================================================
    // PHASE 1 : RECUPERATION DE L'IDENTITÉ VISUELLE (Le "Scan")
    // =================================================================
    let visualDescription = partner.visual_description;

    // Si on n'a pas encore scanné le visage, on le fait maintenant
    if (!visualDescription) {
        console.log("🔍 Scan de l'identité visuelle en cours...");

        // On cherche la photo la plus ancienne (L'Originale qui sert de modèle)
        const { data: firstImage } = await supabase
            .from("partner_images")
            .select("image_url")
            .eq("partner_id", partnerId)
            .order("created_at", { ascending: true })
            .limit(1)
            .single();

        // Fallback : Si pas d'image historique, on utilise l'image de profil actuelle
        const refUrl = firstImage?.image_url || partner.image_url;

        if (refUrl) {
            console.log("📸 Analyse de l'image de référence avec GPT-4o...");
            
            // On demande à GPT-4o de décrire physiquement la personne pour DALL-E
            const visionRes = await fetch("https://api.openai.com/v1/chat/completions", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
                body: JSON.stringify({
                    model: "gpt-4o",
                    messages: [
                        {
                            role: "system",
                            content: "You are an expert prompt engineer for DALL-E 3. Analyze the face in the image and write a precise physical description to recreate this exact person. Focus on: Ethnicity, Age, Face shape, Eye color & shape, Nose, Lips, Skin tone, Hair color/style/length. Do NOT describe the clothing or background. Output a single paragraph."
                        },
                        {
                            role: "user",
                            content: [{ type: "image_url", image_url: { url: refUrl } }]
                        }
                    ],
                    max_tokens: 300
                })
            });

            const visionData = await visionRes.json();
            visualDescription = visionData.choices?.[0]?.message?.content;
            
            // On sauvegarde cette description "ADN" pour toujours
            if (visualDescription) {
                console.log("✅ Identité fixée :", visualDescription);
                await supabase.from("virtual_partners").update({ visual_description: visualDescription }).eq("id", partnerId);
            }
        } else {
            // Sécurité si vraiment aucune image n'existe
            visualDescription = `A beautiful ${partner.age} year old ${partner.ethnicity} woman with ${partner.hair_color} hair.`;
        }
    }

    // =================================================================
    // PHASE 2 : GÉNÉRATION DALL-E 3 (Consistance Maximale)
    // =================================================================
    
    // On construit le prompt : [Description Fixe] + [Contexte Variable] + [Style]
    let fullPrompt = "";
    // On force un style vestimentaire cohérent si le scénario ne précise rien
    const style = `wearing ${partner.style || "elegant clothes"}`;
    
    if (scenarioContext) {
        // Scène de vie (Date)
        fullPrompt = `A photo of ${visualDescription}. She is ${style}. 
        CONTEXT: ${scenarioContext}. 
        FRAMING: Medium shot or Wide shot showing the environment. 
        AESTHETIC: Realistic lifestyle photography, natural lighting, high quality 8k.`;
    } else {
        // Selfie / Portrait simple
        fullPrompt = `A selfie of ${visualDescription}. She is ${style}. Looking at camera, smiling. High quality.`;
    }

    console.log("🎨 Génération DALL-E 3 :", fullPrompt);

    const dalleRes = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
        body: JSON.stringify({
            model: "dall-e-3",
            prompt: fullPrompt,
            n: 1,
            size: "1024x1792", // Format PORTRAIT (Vertical) idéal pour les dates (corps entier)
            quality: "hd",
            style: "natural"   // Rendu plus réaliste, moins "plastique"
        })
    });

    const dalleData = await dalleRes.json();
    
    if (dalleData.error) {
        console.error("DALL-E Error:", dalleData.error);
        throw new Error(`DALL-E Error: ${dalleData.error.message}`);
    }

    const tempUrl = dalleData.data[0].url;

    // =================================================================
    // PHASE 3 : SAUVEGARDE STORAGE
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
    console.error("Critical Error:", error);
    return new Response(JSON.stringify({ error: error.message }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});