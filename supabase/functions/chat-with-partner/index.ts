import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { partnerId, message, userName } = await req.json();
    
    // Config
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

    // 1. Récupérer Partner + Historique
    const { data: partner } = await supabase
      .from("virtual_partners")
      .select("*")
      .eq("id", partnerId)
      .single();

    const { data: history } = await supabase
      .from("conversations")
      .select("role, content")
      .eq("partner_id", partnerId)
      .order("created_at", { ascending: false })
      .limit(10);
    
    const conversationHistory = (history || []).reverse();

    // 2. Générer Réponse (Chat)
    let systemPrompt = partner.system_prompt;
    if (userName) systemPrompt += ` L'utilisateur s'appelle ${userName}.`;

    const chatRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "system", content: systemPrompt }, ...conversationHistory, { role: "user", content: message }],
        temperature: 0.7
      }),
    });
    const chatData = await chatRes.json();
    const aiResponse = chatData.choices?.[0]?.message?.content ?? "...";

    // 3. Le Juge (Score)
    const judgePrompt = `Analyse l'échange. User: "${message}". Bot: "${aiResponse}". 
    Si insultant/vulgaire/ennuyeux -> -1. 
    Si drôle/romantique/intéressant -> 1. 
    Sinon -> 0. Réponds juste par le chiffre.`;

    const judgeRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: judgePrompt }],
        temperature: 0
      }),
    });
    const judgeData = await judgeRes.json();
    let scoreChange = parseInt(judgeData.choices?.[0]?.message?.content?.trim()) || 0;
    
    // Limites
    if (scoreChange > 1) scoreChange = 1;
    if (scoreChange < -1) scoreChange = -1;

    // Calcul nouveau niveau
    let newLoveLevel = (partner.love_level || 0) + scoreChange;
    if (newLoveLevel < 0) newLoveLevel = 0;
    if (newLoveLevel > 100) newLoveLevel = 100;

    // 4. Sauvegardes BDD
    await supabase.from("conversations").insert([
      { partner_id: partnerId, role: "user", content: message },
      { partner_id: partnerId, role: "assistant", content: aiResponse }
    ]);

    if (scoreChange !== 0) {
      await supabase.from("virtual_partners").update({ love_level: newLoveLevel }).eq("id", partnerId);
      await supabase.from("love_level_history").insert({
        partner_id: partnerId,
        old_value: partner.love_level,
        new_value: newLoveLevel,
        change_amount: scoreChange,
        reason: scoreChange > 0 ? "Positive" : "Negative",
        message_content: message
      });
    }

    // 5. Trigger Image ? (Si multiple de 5 ET progression positive)
    const shouldTriggerImage = (newLoveLevel % 5 === 0 && newLoveLevel > partner.love_level && scoreChange > 0);

    return new Response(JSON.stringify({
      response: aiResponse,
      newLoveLevel,
      shouldTriggerImage // Le frontend lira ça pour appeler l'autre fonction
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: corsHeaders });
  }
});