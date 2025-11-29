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
}

interface ChatProps {
  partnerId?: string;
  onBack?: () => void;
}

const Chat = ({ partnerId: propId, onBack }: ChatProps) => {
  const { partnerId: paramId } = useParams();
  const partnerId = propId || paramId; 
  
  const navigate = useNavigate();
  const [partner, setPartner] = useState<Partner | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [partnerImages, setPartnerImages] = useState<any[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (partnerId) {
        loadPartner();
        loadMessages();
        loadPartnerImages();
        const cleanup = subscribeToMessages();
        return cleanup;
    }
  }, [partnerId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]); // Ajout de loading pour scroller quand "écrit..." apparait

  const loadPartner = async () => {
    if (!partnerId) return;
    const { data, error } = await supabase
      .from('virtual_partners')
      .select('*')
      .eq('id', partnerId)
      .single();

    if (error) {
      console.error("Error loading partner:", error);
      toast.error("Erreur lors du chargement du profil");
      return;
    }
    setPartner(data as Partner);
  };

  const loadMessages = async () => {
    if (!partnerId) return;
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .eq('partner_id', partnerId)
      .order('created_at', { ascending: true });

    if (!error && data) setMessages(data as Message[]);
  };

  const loadPartnerImages = async () => {
    if (!partnerId) return;
    const { data, error } = await supabase
      .from('partner_images')
      .select('*')
      .eq('partner_id', partnerId)
      .order('created_at', { ascending: false });

    if (!error && data) setPartnerImages(data);
  };

  const subscribeToMessages = () => {
    if (!partnerId) return () => {};
    const channel = supabase
      .channel(`messages-${partnerId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversations', filter: `partner_id=eq.${partnerId}` }, (payload) => {
          const newMessage = payload.new as Message;
          setMessages((prev) => {
            if (prev.some((msg) => msg.id === newMessage.id)) return prev;
            if (newMessage.role === 'assistant') {
              const tempIndex = prev.findIndex(msg => msg.isTemp && msg.role === 'assistant' && msg.content === newMessage.content);
              if (tempIndex !== -1) {
                const updated = [...prev];
                updated[tempIndex] = newMessage;
                return updated;
              }
            }
            return [...prev, newMessage];
          });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  };

  const sendMessage = async () => {
    if (!input.trim() || loading || !partner || !partnerId) return;
    const userMessage = input.trim();
    setInput('');
    setLoading(true);

    const tempUserMsgId = `temp-user-${Date.now()}`;
    setMessages((prev) => [...prev, { 
        id: tempUserMsgId, 
        role: 'user', 
        content: userMessage, 
        created_at: new Date().toISOString(), 
        isTemp: true 
    }]);

    try {
      // Sauvegarde User
      const { data: savedMsg, error: saveError } = await supabase
        .from('conversations')
        .insert({ partner_id: partnerId, role: 'user', content: userMessage })
        .select()
        .single();
      
      if (saveError) throw saveError;

      setMessages(prev => prev.map(msg => 
          msg.id === tempUserMsgId ? (savedMsg as Message) : msg
      ));

      // Appel IA
      const { data, error } = await supabase.functions.invoke('chat-with-partner', {
        body: {
          partnerId,
          message: userMessage,
          userName: partner?.user_name,
        },
      });

      if (error) throw error;

      // Réponse IA immédiate (Optimistic)
      if (data?.response) {
         const tempAiMsgId = `temp-ai-${Date.now()}`;
         const aiMsg: Message = {
             id: tempAiMsgId,
             role: 'assistant',
             content: data.response,
             created_at: new Date().toISOString(),
             isTemp: true
         };
         
         setMessages(prev => [...prev, aiMsg]);

         if (data.newLoveLevel !== undefined) {
             setPartner(prev => prev ? { ...prev, love_level: data.newLoveLevel } : null);
             if (data.newLoveLevel > partner.love_level) toast.success("💕 Niveau d'amour en hausse !");
             
             if (data.shouldTriggerImage) {
                 toast.loading("✨ Nouvelle photo en cours...", { duration: 3000 });
                 // On lance la génération en arrière-plan
                 supabase.functions.invoke('generate-partner-image', { body: { partnerId } }).then(() => {
                     loadPartnerImages();
                     // Petite astuce pour rafraîchir l'avatar si besoin
                     supabase.from('virtual_partners').select('image_url').eq('id', partnerId).single().then(({data}) => {
                        if(data) setPartner(prev => prev ? { ...prev, image_url: data.image_url } : null);
                     });
                 });
             }
         }
      }

    } catch (error: any) {
      toast.error("Erreur d'envoi");
      console.error(error);
      setMessages(prev => prev.filter(m => m.id !== tempUserMsgId));
    } finally {
      setLoading(false);
    }
  };

  const handleBackClick = () => {
      if (onBack) {
          onBack();
      } else {
          navigate('/');
      }
  };

  const resetConversation = async () => {
      if(!partnerId) return;
      await supabase.from('conversations').delete().eq('partner_id', partnerId);
      await supabase.from('virtual_partners').update({ love_level: 0 }).eq('id', partnerId);
      setMessages([]);
      if(partner) setPartner({...partner, love_level: 0});
      toast.success("Réinitialisé !");
  };

  if (!partner) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex items-center justify-center">
        <div className="text-center">
          <Sparkles className="w-12 h-12 text-primary mx-auto mb-4 animate-spin" />
          <p className="text-muted-foreground">Connexion...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-subtle flex flex-col">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-card/95 backdrop-blur-sm border-b border-border/50 shadow-soft">
        <div className="max-w-4xl mx-auto p-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={handleBackClick} className="rounded-full">
              <ArrowLeft className="w-5 h-5" />
            </Button>

            <div className="flex-1 flex items-center gap-4">
              <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-primary shadow-glow">
                <img src={partner.image_url} alt={partner.name} className="w-full h-full object-cover" />
              </div>
              <div className="flex-1">
                <h2 className="text-xl font-bold text-foreground">{partner.name}</h2>
                <div className="flex items-center gap-2 mt-1">
                  <Heart className="w-4 h-4 text-primary fill-primary" />
                  <Progress value={partner.love_level} className="h-2 flex-1 max-w-[200px]" />
                  <span className="text-sm font-medium text-primary">{partner.love_level}%</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={() => setShowGallery(!showGallery)} className="rounded-full">
                <ImageIcon className="w-5 h-5" />
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" size="icon" className="rounded-full">
                    <Trash2 className="w-5 h-5" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Réinitialiser ?</AlertDialogTitle>
                    <AlertDialogDescription>Effacer tout l'historique.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annuler</AlertDialogCancel>
                    <AlertDialogAction onClick={resetConversation}>Réinitialiser</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        </div>
      </div>

      {/* Gallery Overlay */}
      {showGallery && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-start justify-center p-4 overflow-y-auto">
            <div className="bg-card rounded-lg shadow-elegant max-w-4xl w-full my-8 p-4 relative">
                <Button variant="ghost" size="icon" onClick={() => setShowGallery(false)} className="absolute top-2 right-2"><X className="w-5 h-5" /></Button>
                <h3 className="text-lg font-bold mb-4">Galerie</h3>
                <div className="grid grid-cols-3 gap-2">
                    {partnerImages.map(img => (
                        <img key={img.id} src={img.image_url} className="w-full rounded-md cursor-pointer aspect-[2/3] object-cover" onClick={() => setFullscreenImage(img.image_url)} />
                    ))}
                </div>
                {partnerImages.length === 0 && <p className="text-center text-muted-foreground">Aucune photo pour l'instant.</p>}
            </div>
        </div>
      )}
      
      {/* Fullscreen Image */}
      {fullscreenImage && (
          <div className="fixed inset-0 bg-black z-[60] flex items-center justify-center" onClick={() => setFullscreenImage(null)}>
              <img src={fullscreenImage} className="max-h-screen max-w-full object-contain" />
          </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="max-w-4xl mx-auto space-y-4">
          {messages.map((message) => (
            <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <Card className={`max-w-[80%] p-4 ${message.role === 'user' ? 'bg-primary text-white' : 'bg-card'}`}>
                <p>{message.content}</p>
              </Card>
            </div>
          ))}
          
          {/* Indicateur de frappe (Réparé) */}
          {loading && (
            <div className="flex justify-start animate-pulse">
              <Card className="p-3 bg-card/95 backdrop-blur-sm border-border/50 rounded-2xl rounded-tl-none shadow-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Sparkles className="w-4 h-4 animate-spin text-pink-500" />
                  <span className="text-xs font-medium">
                    {partner.name} écrit...
                  </span>
                </div>
              </Card>
            </div>
          )}
          
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input */}
      <div className="bg-card border-t p-4">
        <div className="max-w-4xl mx-auto flex gap-2">
          <Input 
            ref={inputRef}
            value={input} 
            onChange={(e) => setInput(e.target.value)} 
            onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
            placeholder="Écrivez votre message..." 
            className="flex-1"
          />
          <Button onClick={sendMessage} disabled={loading} className="bg-primary text-white">
            <Send className="w-5 h-5" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default Chat;