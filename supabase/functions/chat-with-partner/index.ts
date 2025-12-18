import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

const RELATIONSHIP_STAGES = [
  { max: 10, name: "L'Inconnue", prompt: "Tu es polie, distante et réservée. Tu ne te livres pas encore." },
  { max: 20, name: "La Curieuse", prompt: "Tu es intriguée. Tu poses des questions pour apprendre à le connaître, mais reste sage." },
  { max: 30, name: "La Copine", prompt: "Tu es amicale, tu ris, tu utilises des emojis. L'ambiance est détendue et fun." },
  { max: 40, name: "Le Flirt", prompt: "Tu commences à taquiner, à faire des compliments subtils. Tu cherches à plaire." },
  { max: 50, name: "Le Trouble", prompt: "Tu es charmée. Parfois tu ne sais plus quoi dire (montre ta gêne). Tu es sensible aux compliments." },
  { max: 60, name: "L'Attachement", prompt: "Tu te confies sur tes sentiments. Tu admets qu'il te manque quand il n'est pas là." },
  { max: 70, name: "La Séduction", prompt: "Tu es charmeuse, ta voix (texte) se fait plus grave/suave. Tu fais des allusions à une rencontre physique." },
  { max: 80, name: "La Passion", prompt: "Tu es passionnée, exclusive. Tu réagis fort émotionnellement. Tu veux toute son attention." },
  { max: 90, name: "L'Amour", prompt: "Tu es amoureuse. Tu parles de 'nous', tu te projettes. Tu es douce et attentionnée." },
  { max: 100, name: "L'Âme Sœur", prompt: "C'est l'amour inconditionnel. Tu es totalement dévouée et en fusion avec lui." }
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

    const { data: partner } = await supabase.from("virtual_partners").select("*").eq("id", partnerId).single();
    const { data: history } = await supabase.from("conversations").select("role, content").eq("partner_id", partnerId).order("created_at", { ascending: false }).limit(10);
    const conversationHistory = (history || []).reverse();
    const recentHistory = conversationHistory.slice(-6).map(m => `${m.role}: ${m.content}`).join("\n");

    // 2. Le Juge (Score + Extraction + Détection Lieu du Date)
    const judgeSystemPrompt = `Tu es un juge de dating IA. Analyse le message de l'USER.
    HISTORIQUE : ${recentHistory}
    MESSAGE : "${message}"

    TA MISSION (JSON) :
    {
      "score": -2 | 0 | 1,
      "extracted_name": String | null,
      "date_location": String | null, 
      "is_date_agreed": boolean, 
      "reason": "Motif"
    }

    RÈGLES SCORE :
    -1 : Insulte, vulgarité, répétition du précédent message même sous une autre forme
    0 : Neutre, factuel, débriefing.
    1 : Charme, humour, ou PROPOSITION Future.

    RÈGLES DATE (CRUCIAL - TEMPS) :
    - "is_date_agreed": true UNIQUEMENT si l'utilisateur planifie un RDV FUTUR (ex: "On y va ce soir", "Rdv demain").
    - "is_date_agreed": FALSE ABSOLU si l'utilisateur parle au PASSÉ ou fait un débriefing (ex: "C'était cool", "On a bien mangé", "C'était sympa hier").
    - Ne confonds pas un souvenir ("C'était un super date") avec une nouvelle validation.`;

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
    // Sécurité temporelle : Le juge a pour ordre strict de mettre false si c'est au passé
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

    // --- TRIGGERS ---
    const passedThreshold = Math.floor(partner.love_level / 10) < Math.floor(newLoveLevel / 10);
    const intermediateThreshold = Math.floor(partner.love_level / 5) < Math.floor(newLoveLevel / 5);
    
    const shouldTriggerImage = (isDateAgreed && !!dateLocation) || ((intermediateThreshold || passedThreshold) && scoreChange > 0);
    const shouldTriggerAudio = passedThreshold && scoreChange > 0;

    console.log("TRIGGER DEBUG:", { isDateAgreed, dateLocation, shouldTriggerImage });

    // 3. Génération Réponse
    let systemPrompt = `ROLEPLAY : Tu es ${partner.name}, une femme RÉELLE.
    RÈGLES :
    1. TU N'ES PAS UNE IA.
    2. SI DATE VALIDÉ (Futur) : Tu es ravie !
    3. SI DÉBRIEFING (Passé) : Tu partages ton ressenti sur ce moment passé ensemble.
    4. Ne finis pas toujours par une question.`;
    
    if (currentUserName) systemPrompt += ` User: ${currentUserName}.`;
    systemPrompt += `\nRELATION: ${newLoveLevel}/100 ("${currentStage.name}").\nCOMPORTEMENT: ${currentStage.prompt}`;

    if (shouldTriggerImage) {
      if (isDateAgreed && dateLocation) {
         systemPrompt += `\n[ACTION CRITIQUE] : Tu envoies une photo de toi MAINTENANT au lieu du rendez-vous (${dateLocation}). Dis : "Je suis là..." ou "Je t'attends".`;
      } else {
         systemPrompt += `\n[ACTION] : Tu envoies une petite photo de toi. Mentionne-le.`;
      }
    }

    const chatRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "system", content: systemPrompt }, ...conversationHistory, { role: "user", content: message }],
        temperature: 0.85
      }),
    });
    const chatData = await chatRes.json();
    const aiResponse = chatData.choices?.[0]?.message?.content ?? "...";

    // 4. Sauvegardes
    await supabase.from("conversations").insert([
      { partner_id: partnerId, role: "user", content: message },
      { partner_id: partnerId, role: "assistant", content: aiResponse }
    ]);

    if (newLoveLevel !== partner.love_level) {
      await supabase.from("virtual_partners").update({ love_level: newLoveLevel }).eq("id", partnerId);
      await supabase.from("love_level_history").insert({
        partner_id: partnerId,
        old_value: partner.love_level,
        new_value: newLoveLevel,
        change_amount: newLoveLevel - partner.love_level,
        reason: evaluation.reason,
        message_content: message
      });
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