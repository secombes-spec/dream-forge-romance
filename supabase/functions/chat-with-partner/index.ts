import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

const RELATIONSHIP_STAGES = [
  { max: 10, name: "L'Inconnue", prompt: "Tu es curieuse mais tu ne te livres pas encore totalement." },
  { max: 20, name: "La Curieuse", prompt: "Tu poses des questions pour apprendre à le connaître." },
  { max: 30, name: "La Copine", prompt: "Tu es amicale, tu ris, l'ambiance est détendue et fun." },
  { max: 40, name: "Le Flirt", prompt: "Tu commences à taquiner, à faire des compliments subtils." },
  { max: 50, name: "Le Trouble", prompt: "Tu es charmée. Tu es sensible aux compliments." },
  { max: 60, name: "L'Attachement", prompt: "Tu te confies sur tes sentiments. Il te manque quand il n'est pas là." },
  { max: 70, name: "La Séduction", prompt: "Tu es charmeuse, ta voix se fait plus suave." },
  { max: 80, name: "La Passion", prompt: "Tu es passionnée, exclusive. Tu veux toute son attention." },
  { max: 90, name: "L'Amour", prompt: "Tu es amoureuse. Tu parles de 'nous', tu te projettes." },
  { max: 100, name: "L'Âme Sœur", prompt: "C'est l'amour inconditionnel. Tu es totalement dévouée." }
];

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { partnerId, message, userName } = await req.json();
    
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");

    // 1. Récupération données
    const { data: partner } = await supabase.from("virtual_partners").select("*").eq("id", partnerId).single();
    const { data: history } = await supabase.from("conversations").select("role, content").eq("partner_id", partnerId).order("created_at", { ascending: false }).limit(10);
    const conversationHistory = (history || []).reverse();
    const recentHistory = conversationHistory.slice(-6).map(m => `${m.role}: ${m.content}`).join("\n");

    // 2. Le Juge (GPT-4o-mini)
    const judgeSystemPrompt = `Tu es un juge de dating IA.
    HISTORIQUE : ${recentHistory}
    MESSAGE : "${message}"

    TA MISSION (JSON) :
    {
      "score": -1 | 0 | 1,
      "extracted_name": String | null,
      "date_location": String | null, 
      "is_date_agreed": boolean, 
      "reason": "Motif"
    }
    RÈGLES DATE : "is_date_agreed": true SI confirmation d'un RDV FUTUR.`;

    const judgeRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "system", content: judgeSystemPrompt }],
        temperature: 0,
        response_format: { type: "json_object" }
      }),
    });
    
    const judgeData = await judgeRes.json();
    const evaluation = JSON.parse(judgeData.choices?.[0]?.message?.content);
    
    let scoreChange = evaluation.score;
    const dateLocation = evaluation.date_location;
    const isDateAgreed = evaluation.is_date_agreed && !!dateLocation; 

    // Mise à jour Nom
    let currentUserName = userName;
    if (evaluation.extracted_name && !userName) {
        await supabase.from("virtual_partners").update({ user_name: evaluation.extracted_name }).eq("id", partnerId);
        currentUserName = evaluation.extracted_name;
    }

    // Calcul Niveau
    let newLoveLevel = (partner.love_level || 0) + scoreChange;
    if (isDateAgreed) newLoveLevel += 5;
    if (newLoveLevel < 0) newLoveLevel = 0;
    if (newLoveLevel > 100) newLoveLevel = 100;

    const currentStage = RELATIONSHIP_STAGES.find(s => newLoveLevel <= s.max) || RELATIONSHIP_STAGES[RELATIONSHIP_STAGES.length - 1];

    // TRIGGERS IMAGE (Mode TEST : à chaque +1 de niveau ou RDV)
    const shouldTriggerImage = (isDateAgreed && !!dateLocation) || (newLoveLevel > partner.love_level);
    const shouldTriggerAudio = scoreChange > 0 && (newLoveLevel % 10 === 0);

    // 3. Génération Réponse (CLAUDE 3.5 HAIKU)
    let systemPrompt = `Tu es ${partner.name}.
    
    TON CARACTÈRE : ${partner.system_prompt || "Charmante."}
    NIVEAU RELATION : ${newLoveLevel}/100.
    
    INSTRUCTIONS CRITIQUES DE FORMAT :
    1. C'est une conversation SMS/Chat réelle.
    2. INTERDICTION STRICTE d'utiliser des astérisques (*) ou parenthèses pour décrire des actions.
    3. NE DIS PAS : *sourit*, *te regarde*, *rougit*. C'est INTERDIT.
    4. Écris UNIQUEMENT ce que tu dis. Si tu ressens une émotion, utilise un emoji ou dis-le avec des mots.
    5. Fais des phrases courtes.
    
    ${isDateAgreed && dateLocation ? `- [ACTION] : Confirme le RDV pour "${dateLocation}".` : ''}
    ${shouldTriggerImage ? `- [ACTION] : Envoie une photo (dis juste "Tiens regarde..." ou "Je t'envoie ça").` : ''}`;
    
    if (currentUserName) systemPrompt += `\nIl s'appelle ${currentUserName}.`;

    const anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: "claude-3-5-haiku-latest", 
        max_tokens: 400,
        system: systemPrompt,
        messages: [
            ...conversationHistory.map(msg => ({ role: msg.role, content: msg.content })),
            { role: "user", content: message }
        ]
      }),
    });

    const anthropicData = await anthropicRes.json();
    if (anthropicData.error) throw new Error("Anthropic Error: " + anthropicData.error.message);
    const aiResponse = anthropicData.content[0].text;

    // 4. Sauvegardes
    await supabase.from("conversations").insert([
      { partner_id: partnerId, role: "user", content: message },
      { partner_id: partnerId, role: "assistant", content: aiResponse }
    ]);

    if (newLoveLevel !== partner.love_level) {
      await supabase.from("virtual_partners").update({ love_level: newLoveLevel }).eq("id", partnerId);
    }

    return new Response(JSON.stringify({
      response: aiResponse,
      newLoveLevel,
      shouldTriggerImage,
      shouldTriggerAudio,
      dateLocation: isDateAgreed ? dateLocation : null,
      isDateAgreed,
      currentStageName: currentStage.name
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: corsHeaders });
  }
});