import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';
import {
  Heart,
  Send,
  ArrowLeft,
  Sparkles,
  Image as ImageIcon,
  Download,
  X,
  Trash2,
  Skull,
  CalendarCheck,
  Trophy,
  Loader2
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

interface Partner {
  id: string;
  name: string;
  image_url: string;
  love_level: number;
  age: number;
  hair_color: string;
  ethnicity: string;
  environment: string;
  style: string;
  user_name?: string;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  image_url?: string;
  created_at: string;
  isTemp?: boolean;
  scoreChange?: number;
  isLoadingImage?: boolean; // Pour afficher le loader
}

const getRelationshipStage = (level: number) => {
  if (level >= 100) return "L'Âme Sœur";
  if (level >= 90) return "L'Amour";
  if (level >= 80) return "La Passion";
  if (level >= 70) return "La Séduction";
  if (level >= 60) return "L'Attachement";
  if (level >= 50) return "Le Trouble";
  if (level >= 40) return "Le Flirt";
  if (level >= 30) return "La Copine";
  if (level >= 20) return "La Curieuse";
  if (level >= 10) return "La Connaissance";
  return "L'Inconnue";
};

const FullScreenHeart = ({ style }: { style: React.CSSProperties }) => (
  <div className="absolute pointer-events-none animate-float-up z-50" style={style}>
    <Heart className="w-8 h-8 text-pink-500 fill-pink-500 drop-shadow-lg" />
  </div>
);

const ScorePopup = ({ change, visible }: { change: number, visible: boolean }) => {
  if (!visible) return null;
  const isPositive = change > 0;
  const Icon = isPositive ? Heart : Skull;
  const colorClass = isPositive ? "text-pink-600" : "text-red-600";
  const bgClass = isPositive ? "bg-pink-100 border-pink-200" : "bg-red-100 border-red-200";
  const text = isPositive ? "+1 Love Level" : "-1 Love Level";

  return (
    <div className={`fixed bottom-24 left-4 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border-2 shadow-lg transform transition-all duration-500 ease-out ${bgClass} ${visible ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-10 opacity-0 scale-90'}`}>
      <div className={`p-2 rounded-full ${isPositive ? 'bg-pink-200' : 'bg-red-200'}`}>
        <Icon className={`w-6 h-6 ${colorClass} ${isPositive ? 'fill-current animate-pulse' : ''}`} />
      </div>
      <div>
        <p className={`font-bold text-lg ${colorClass}`}>{text}</p>
        <p className="text-xs text-muted-foreground font-medium">
            {isPositive ? "Bien joué ! 🔥" : "Oups... maladroit"}
        </p>
      </div>
    </div>
  );
};

const DateOverlay = ({ partnerName, onClose, currentLevel }: { partnerName: string; onClose: () => void; currentLevel: number }) => {
  const isMaxLevel = currentLevel >= 100;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in duration-500">
      <div className="text-center space-y-6 p-8 animate-in zoom-in-50 duration-500 slide-in-from-bottom-10 relative">
        <div className={`mx-auto w-24 h-24 rounded-full flex items-center justify-center shadow-[0_0_50px_rgba(236,72,153,0.5)] animate-bounce ${isMaxLevel ? 'bg-gradient-to-br from-yellow-400 to-orange-500' : 'bg-gradient-to-br from-pink-500 to-rose-600'}`}>
          {isMaxLevel ? <Trophy className="w-12 h-12 text-white" /> : <CalendarCheck className="w-12 h-12 text-white" />}
        </div>
        <div>
          <h2 className="text-4xl font-black text-white mb-2 tracking-tight">IT'S A DATE !</h2>
          <p className="text-xl text-pink-100">Rendez-vous confirmé avec {partnerName}</p>
        </div>
        <p className="text-white/90 max-w-xs mx-auto text-base font-medium">
          {isMaxLevel ? "C'est l'apogée de votre relation ! Profitez de ce moment parfait." : "Votre relation passe au niveau supérieur. Préparez-vous !"}
        </p>
        <Button onClick={onClose} className="bg-white text-pink-600 hover:bg-pink-50 font-bold text-lg px-8 py-6 rounded-full shadow-xl hover:scale-105 transition-transform">Continuer</Button>
      </div>
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {[...Array(30)].map((_, i) => (
          <div key={i} className="absolute w-2 h-2 bg-pink-500 rounded-full animate-float-up" style={{ left: `${Math.random() * 100}%`, top: '100%', animationDelay: `${Math.random() * 2}s`, animationDuration: `${2 + Math.random() * 3}s`, backgroundColor: ['#ec4899', '#f43f5e', '#fb7185', '#fff', '#fbbf24'][Math.floor(Math.random() * 5)] }} />
        ))}
      </div>
    </div>
  );
};

const Chat = () => {
  const { partnerId } = useParams();
  const navigate = useNavigate();
  const [partner, setPartner] = useState<Partner | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [partnerImages, setPartnerImages] = useState<any[]>([]);
  const [hearts, setHearts] = useState<{ id: number; style: React.CSSProperties }[]>([]);
  const [scoreNotification, setScoreNotification] = useState<{ change: number, show: boolean }>({ change: 0, show: false });
  const [showDateOverlay, setShowDateOverlay] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { loadPartner(); loadMessages(); loadPartnerImages(); const cleanup = subscribeToMessages(); return cleanup; }, [partnerId]);
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, loading]);
  useEffect(() => { inputRef.current?.focus(); }, [loading]);
  useEffect(() => { if (scoreNotification.show) { const timer = setTimeout(() => { setScoreNotification(prev => ({ ...prev, show: false })); }, 3000); return () => clearTimeout(timer); } }, [scoreNotification.show]);

  const loadPartner = async () => { const { data, error } = await supabase.from('virtual_partners').select('*').eq('id', partnerId).single(); if (error) { toast.error("Erreur chargement"); navigate('/'); return; } setPartner(data as Partner); };
  const loadMessages = async () => { const { data } = await supabase.from('conversations').select('*').eq('partner_id', partnerId).order('created_at', { ascending: true }); if (data) setMessages(data as Message[]); };
  const loadPartnerImages = async () => { const { data } = await supabase.from('partner_images').select('*').eq('partner_id', partnerId).order('created_at', { ascending: false }); if (data) setPartnerImages(data); };
  const resetConversation = async () => { await supabase.from('conversations').delete().eq('partner_id', partnerId); await supabase.from('virtual_partners').update({ love_level: 0 }).eq('id', partnerId); setMessages([]); setPartner(prev => prev ? { ...prev, love_level: 0 } : null); toast.success("Conversation réinitialisée"); };
  const handleDeleteImage = async (imageId: string) => { try { await supabase.from('partner_images').delete().eq('id', imageId); setPartnerImages(prev => prev.filter(img => img.id !== imageId)); toast.success("Image supprimée"); } catch (error) { toast.error("Erreur suppression"); } };

  const subscribeToMessages = () => {
    const channel = supabase.channel(`messages-${partnerId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversations', filter: `partner_id=eq.${partnerId}` }, (payload) => {
          const newMessage = payload.new as Message;
          setMessages((prev) => {
            // Evite les doublons si on a déjà inséré le message en optimiste (via isTemp ou isLoadingImage)
            const exists = prev.some((msg) => (msg.id === newMessage.id) || (msg.isTemp && msg.content === newMessage.content && msg.role === newMessage.role));
            if (exists) return prev;
            return [...prev, newMessage];
          });
        }
      ).subscribe();
    return () => { supabase.removeChannel(channel); };
  };

  const triggerPhotoUnlockEffect = () => {
    const newHearts = [];
    for (let i = 0; i < 30; i++) { newHearts.push({ id: Date.now() + i, style: { left: `${Math.random() * 100}%`, bottom: '-50px', animationDelay: `${Math.random() * 2}s`, transform: `scale(${0.5 + Math.random()})`, }, }); }
    setHearts((prev) => [...prev, ...newHearts]);
    setTimeout(() => setHearts((prev) => prev.filter((h) => !newHearts.find((nh) => nh.id === h.id))), 4000);
  };

  const regeneratePartnerImage = async (currentPartner: Partner, locationContext?: string | null) => {
    if (isGeneratingImage) return;
    setIsGeneratingImage(true);
    triggerPhotoUnlockEffect();
    
    // 1. AJOUT DU MESSAGE "PLACEHOLDER" DANS L'UI
    const tempImageId = `img-${Date.now()}`;
    setMessages(prev => [...prev, {
        id: tempImageId,
        role: 'assistant',
        content: `📸 Développement de la photo (${locationContext || 'Portrait'})...`,
        created_at: new Date().toISOString(),
        isTemp: true,
        isLoadingImage: true // Flag spécial
    }]);

    try {
      const { data: genData, error: genError } = await supabase.functions.invoke('generate-partner-image', { 
          body: { partnerId: currentPartner.id, scenarioContext: locationContext } 
      });

      if (genError) throw new Error(genError.message || "Erreur Edge Function");
      if (genData?.error) throw new Error(genData.error);

      if (genData?.imageUrl) {
        // 2. SUCCÈS : Sauvegarde du vrai message en BDD
        const { data: newMessage, error: msgError } = await supabase.from('conversations').insert({
            partner_id: currentPartner.id,
            role: 'assistant',
            content: "📸",
            image_url: genData.imageUrl
        }).select().single();

        if (msgError) throw msgError;

        // 3. REMPLACEMENT du placeholder par la vraie image
        setMessages(prev => prev.map(msg => 
            msg.id === tempImageId ? (newMessage as Message) : msg
        ));

        // Mise à jour avatar + galerie
        await supabase.from('virtual_partners').update({ image_url: genData.imageUrl }).eq('id', currentPartner.id);
        setPartner(prev => prev ? { ...prev, image_url: genData.imageUrl } : null);
        await loadPartnerImages();
        toast.success("Photo reçue !");
      }
    } catch (error: any) { 
        console.error("ERREUR PHOTO:", error); 
        // 4. ÉCHEC : On informe l'utilisateur dans le chat
        setMessages(prev => prev.map(msg => 
            msg.id === tempImageId ? { ...msg, content: `❌ Échec photo: ${error.message || "Erreur inconnue"}`, isLoadingImage: false } : msg
        ));
        toast.error("Échec de la photo"); 
    } finally { 
        setIsGeneratingImage(false); 
    }
  };

  const sendMessage = async () => {
    if (!input.trim() || loading || !partner) return;
    if (partner.love_level <= -5) { toast.error('Conversation bloquée.'); return; }

    const userMessage = input.trim();
    setInput('');
    setLoading(true);

    const tempId = `temp-${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, role: 'user', content: userMessage, created_at: new Date().toISOString(), isTemp: true }]);

    try {
      const { data: savedUserMessage } = await supabase.from('conversations').insert({ partner_id: partnerId, role: 'user', content: userMessage }).select().single();
      if (savedUserMessage) {
        setMessages((prev) => prev.map((msg) => msg.id === tempId ? (savedUserMessage as Message) : msg));
      }

      const minDelay = new Promise(resolve => setTimeout(resolve, 1500));
      const aiRequest = supabase.functions.invoke('chat-with-partner', {
        body: { partnerId, message: userMessage, userName: partner?.user_name },
      });

      const [aiResponse] = await Promise.all([aiRequest, minDelay]);
      const { data, error } = aiResponse;

      if (error) throw error;

      let scoreChange = 0;
      if (data.newLoveLevel !== undefined && partner) {
        scoreChange = data.newLoveLevel - partner.love_level;
      }
      if (scoreChange !== 0) setScoreNotification({ change: scoreChange, show: true });

      if (data.isDateAgreed) setShowDateOverlay(true);

      if (data?.response) {
        const cleanContent = data.response.replace(/\[.*?\]/g, "").trim();
        if (cleanContent) {
            setMessages((prev) => [...prev, {
              id: `temp-assistant-${Date.now()}`,
              role: 'assistant',
              content: cleanContent,
              created_at: new Date().toISOString(),
              isTemp: true,
              scoreChange
            }]);
        }
      }

      if (data.newLoveLevel !== undefined) {
        setPartner(prev => prev ? { ...prev, love_level: data.newLoveLevel } : null);
      }

      // Important : On passe le partner À JOUR (avec le nouveau niveau potentiellement)
      if (data.shouldTriggerImage) {
        const updatedPartner = { ...partner, love_level: data.newLoveLevel ?? partner.love_level };
        regeneratePartnerImage(updatedPartner, data.dateLocation);
      }

    } catch (error) {
      toast.error("Erreur envoi");
      setMessages((prev) => prev.filter((msg) => msg.id !== tempId));
    } finally {
      setLoading(false);
    }
  };

  if (!partner) return <div className="min-h-screen flex items-center justify-center"><Sparkles className="animate-spin" /></div>;

  return (
    <div className="h-[100dvh] bg-gradient-subtle flex flex-col relative overflow-hidden">
      {showDateOverlay && <DateOverlay partnerName={partner.name} currentLevel={partner.love_level} onClose={() => setShowDateOverlay(false)} />}
      <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden">{hearts.map((heart) => <FullScreenHeart key={heart.id} style={heart.style} />)}</div>
      <ScorePopup change={scoreNotification.change} visible={scoreNotification.show} />

      {/* HEADER */}
      <div className="bg-card/95 backdrop-blur-sm border-b border-border/50 shadow-soft shrink-0 z-10">
        <div className="max-w-4xl mx-auto p-4 flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => navigate('/')} className="rounded-full"><ArrowLeft className="w-5 h-5" /></Button>
            <div className="flex-1 flex items-center gap-4">
              <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-primary shadow-glow relative group cursor-pointer hover:scale-105 transition-transform">
                <img src={partner.image_url} alt={partner.name} className="w-full h-full object-cover" />
              </div>
              <div className="flex-1">
                <h2 className="text-xl font-bold flex items-center gap-2">{partner.name}</h2>
                <div className="flex flex-col gap-1 mt-1">
                  <div className="flex items-center gap-2">
                    <Heart className={`w-4 h-4 text-primary fill-primary ${partner.love_level > 50 ? 'animate-pulse' : ''}`} />
                    <Progress value={partner.love_level} className="h-2 flex-1 max-w-[200px]" />
                    <span className="text-sm font-medium text-primary">{partner.love_level}%</span>
                  </div>
                  <p className="text-xs text-muted-foreground">Statut : <span className="font-medium text-primary">{getRelationshipStage(partner.love_level)}</span></p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={() => setShowGallery(!showGallery)} className="rounded-full"><ImageIcon className="w-5 h-5" /></Button>
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="ghost" size="icon" className="rounded-full"><Trash2 className="w-5 h-5" /></Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader><AlertDialogTitle>Réinitialiser ?</AlertDialogTitle><AlertDialogDescription>Tout sera effacé.</AlertDialogDescription></AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel>Non</AlertDialogCancel><AlertDialogAction onClick={resetConversation}>Oui</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
        </div>
      </div>

      {/* GALERIE */}
      {showGallery && (
        <div className="fixed inset-0 bg-black/80 z-50 flex justify-center p-8 overflow-y-auto">
          <div className="bg-card rounded-lg p-4 max-w-4xl w-full">
            <div className="flex justify-between mb-4"><h3 className="font-bold">Galerie</h3><Button variant="ghost" onClick={() => setShowGallery(false)}><X /></Button></div>
            <div className="grid grid-cols-3 md:grid-cols-5 gap-3">
                {partnerImages.map(img => (
                    <div key={img.id} className="relative group aspect-square rounded-lg overflow-hidden cursor-pointer">
                        <img src={img.image_url} className="w-full h-full object-cover transition-transform group-hover:scale-110" onClick={() => setFullscreenImage(img.image_url)} />
                        <Button variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity z-10" onClick={(e) => { e.stopPropagation(); handleDeleteImage(img.id); }}><X className="h-3 w-3" /></Button>
                    </div>
                ))}
            </div>
            {partnerImages.length === 0 && <p className="text-muted-foreground text-center py-8">Aucune photo.</p>}
          </div>
        </div>
      )}
      
      {fullscreenImage && (
        <div className="fixed inset-0 bg-black/95 z-50 flex items-center justify-center p-4" onClick={() => setFullscreenImage(null)}>
            <img src={fullscreenImage} className="max-h-[90vh] rounded" onClick={e => e.stopPropagation()} />
            <Button className="absolute top-4 right-4 rounded-full" onClick={() => setFullscreenImage(null)}><X /></Button>
        </div>
      )}

      {/* MESSAGES */}
      <div className="flex-1 overflow-y-auto p-4 scroll-smooth">
        <div className="max-w-4xl mx-auto space-y-4 pb-2">
          {messages.map((message) => (
            <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <Card className={`max-w-[70%] ${message.role === 'user' ? 'bg-gradient-romantic text-white' : 'bg-card/95'} ${message.image_url ? 'p-0' : 'p-4'}`}>
                {message.image_url && (
                    <div className="cursor-pointer" onClick={() => setFullscreenImage(message.image_url!)}>
                        <img src={message.image_url} className="w-full rounded-t-lg" alt="Photo" />
                    </div>
                )}
                {/* Loader d'image */}
                {message.isLoadingImage && (
                    <div className="flex items-center gap-2 p-4 text-muted-foreground animate-pulse">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span className="text-xs">{message.content}</span>
                    </div>
                )}
                {!message.isLoadingImage && message.content && <p className={`text-sm leading-relaxed ${message.image_url ? 'p-4' : ''}`}>{message.content}</p>}
              </Card>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <Card className="max-w-[70%] p-4 bg-card/95 backdrop-blur-sm border-border/50">
                <div className="flex items-center gap-2 text-muted-foreground"><Sparkles className="w-4 h-4 text-pink-500 animate-spin" /><span className="text-sm italic">{partner.name} écrit...</span></div>
              </Card>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="bg-card/95 border-t p-4 shrink-0">
        <div className="max-w-4xl mx-auto flex gap-2">
            <Input ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onKeyPress={e => e.key === 'Enter' && sendMessage()} placeholder="Message..." disabled={loading} className="flex-1 text-base" />
            <Button onClick={sendMessage} disabled={loading || !input.trim()} className="bg-gradient-romantic text-white"><Send className="w-5 h-5" /></Button>
        </div>
      </div>
    </div>
  );
};

export default Chat;