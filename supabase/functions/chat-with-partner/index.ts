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
    
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

    // 1. CONTEXTE
    const { data: partner } = await supabase
      .from("virtual_partners")
      .select("*")
      .eq("id", partnerId)
      .single();

    if (!partner) throw new Error("Partenaire introuvable");

    const { data: history } = await supabase
      .from("conversations")
      .select("role, content")
      .eq("partner_id", partnerId)
      .order("created_at", { ascending: false })
      .limit(10);
    
    // Nettoyage écho
    let rawHistory = history ? [...history] : [];
    if (rawHistory.length > 0 && rawHistory[0].role === 'user' && rawHistory[0].content.trim() === message.trim()) {
        rawHistory.shift();
    }
    let conversationHistory = rawHistory.reverse();

    // --- 2. DÉTECTION SPAM ---
    const lastUserMessages = conversationHistory
        .filter(m => m.role === 'user')
        .slice(-2)
        .map(m => m.content.toLowerCase().trim());
    const currentMessageClean = message.toLowerCase().trim();
    const isExactSpam = (lastUserMessages.length > 0 && lastUserMessages[lastUserMessages.length - 1] === currentMessageClean);

    // --- 3. SCORING (+2 / -1) ---
    let scoreChange = 0;

    if (isExactSpam) {
        scoreChange = -2; 
    } else {
        try {
            const userPattern = conversationHistory
                .filter(m => m.role === 'user')
                .slice(-3)
                .map(m => `User: "${m.content}"`)
                .join("\n");

            const judgePrompt = `
            Juge ce message : "${message}".
            Contexte :
            ${userPattern}
            
            RÈGLES :
            -1 : Méchant, Vulgaire, Lourd.
            +1 : Sympa, Intéressant, Humour.
            0 : Vide.
            Réponds JUSTE par le chiffre (-1, 0, 1).
            `;

            const judgeRes = await fetch("https://api.openai.com/v1/chat/completions", {
              method: "POST",
              headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
              body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: judgePrompt }] }),
            });
            
            if (judgeRes.ok) {
                const judgeData = await judgeRes.json();
                const scoreMatch = judgeData.choices?.[0]?.message?.content?.match(/(-1|0|1)/);
                const rawScore = scoreMatch ? parseInt(scoreMatch[0]) : 0;

                if (rawScore > 0) scoreChange = 2;
                else if (rawScore < 0) scoreChange = -1;
                else scoreChange = 0;
            }
        } catch (e) {
            console.error("Erreur Juge:", e);
        }
    }

    let currentLevel = partner.love_level || 0;
    let newLoveLevel = Math.max(0, Math.min(100, currentLevel + scoreChange));

    // --- 4. INSTRUCTIONS SYSTÈME ---
    let basePrompt = partner.system_prompt || `Tu es ${partner.name}.`;
    const guardianPrompt = `RP: Tu n'es PAS une IA.`;

    let dynamicInstruction = "";
    const isEarlyConversation = (conversationHistory.length < 3);

    if (isExactSpam) {
        dynamicInstruction = `Il radote. Dis STOP.`;
    } else if (scoreChange < 0) {
        dynamicInstruction = `Sois distante.`;
    } else if (newLoveLevel === 100 && currentLevel < 100) {
        dynamicInstruction = "URGENT : Niveau 100% ! Déclaration d'amour !";
    } else if (isEarlyConversation) {
        dynamicInstruction = `Demande prénom/job si pas fait.`;
    } else {
        if (scoreChange >= 0) {
            dynamicInstruction = `Sois charmante.`;
            conversationHistory = conversationHistory.slice(-4); 
        } else {
            dynamicInstruction = `Niveau d'amour: ${newLoveLevel}%.`;
        }
    }

    const finalSystemPrompt = `${basePrompt}\n${guardianPrompt}\nINSTRUCTION : ${dynamicInstruction}`;

    // --- 5. GÉNÉRATION RÉPONSE ---
    let aiResponse = "...";
    try {
        const chatRes = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "gpt-4o-mini", // Ou claude-3-5-haiku-latest si vous avez la clé
            messages: [{ role: "system", content: finalSystemPrompt }, ...conversationHistory, { role: "user", content: message }],
            temperature: 0.9
          }),
        });

        if (!chatRes.ok) {
            aiResponse = "Je suis pensive..."; 
        } else {
            const chatData = await chatRes.json();
            aiResponse = chatData.choices?.[0]?.message?.content ?? "...";
        }
    } catch (error) {
        aiResponse = "Oups..."; 
    }

    // --- 6. SAUVEGARDES ---
    await supabase.from("conversations").insert([
      { partner_id: partnerId, role: "assistant", content: aiResponse }
    ]);

    if (scoreChange !== 0) {
      await supabase.from("virtual_partners").update({ love_level: newLoveLevel }).eq("id", partnerId);
      await supabase.from("love_level_history").insert({
        partner_id: partnerId,
        old_value: currentLevel,
        new_value: newLoveLevel,
        change_amount: scoreChange,
        reason: "Chat interaction",
        message_content: message
      });
    }

    // --- 7. TRIGGER IMAGE (CORRECTION) ---
    // On calcule le "palier" (la tranche de 5%)
    const oldThreshold = Math.floor(currentLevel / 5);
    const newThreshold = Math.floor(newLoveLevel / 5);
    
    // Si on a changé de palier vers le haut (ex: passage de palier 0 à 1, soit de <5 à >=5)
    const shouldTriggerImage = (newThreshold > oldThreshold && scoreChange > 0);

    return new Response(JSON.stringify({ response: aiResponse, newLoveLevel, shouldTriggerImage }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: corsHeaders });
  }
});