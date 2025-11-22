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
  // marqueur interne pour les messages ajoutés en local avant retour Supabase
  isTemp?: boolean;
}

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
  const [partnerImages, setPartnerImages] = useState<
    Array<{ id: string; image_url: string; love_level: number; created_at: string }>
  >([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadPartner();
    loadMessages();
    loadPartnerImages();

    const cleanup = subscribeToMessages();
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [loading]);

  const loadPartner = async () => {
    const { data, error } = await supabase
      .from('virtual_partners')
      .select('*')
      .eq('id', partnerId)
      .single();

    if (error) {
      toast.error("Erreur lors du chargement du profil");
      navigate('/');
      return;
    }

    setPartner(data as Partner);
  };

  const loadMessages = async () => {
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .eq('partner_id', partnerId)
      .order('created_at', { ascending: true });

    if (!error && data) {
      setMessages(data as Message[]);
    }
  };

  const loadPartnerImages = async () => {
    const { data, error } = await supabase
      .from('partner_images')
      .select('*')
      .eq('partner_id', partnerId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setPartnerImages(data);
    }
  };

  const resetConversation = async () => {
    try {
      // Delete all conversations
      const { error: convError } = await supabase
        .from('conversations')
        .delete()
        .eq('partner_id', partnerId);

      if (convError) throw convError;

      // Reset love level to 0
      const { error: updateError } = await supabase
        .from('virtual_partners')
        .update({ love_level: 0 })
        .eq('id', partnerId);

      if (updateError) throw updateError;

      // Update local state
      setMessages([]);
      if (partner) {
        setPartner({ ...partner, love_level: 0 });
      }

      toast.success("Conversation et niveau d'amour réinitialisés");
    } catch (error) {
      console.error('Error resetting conversation:', error);
      toast.error('Erreur lors de la réinitialisation');
    }
  };

  const subscribeToMessages = () => {
    const channel = supabase
      .channel(`messages-${partnerId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'conversations',
          filter: `partner_id=eq.${partnerId}`,
        },
        (payload) => {
          console.log('Realtime message received:', payload);
          const newMessage = payload.new as Message;

          setMessages((prev) => {
            // déjà reçu via son id → on ne fait rien
            const exists = prev.some((msg) => msg.id === newMessage.id);
            if (exists) {
              console.log('Message already exists, skipping');
              return prev;
            }

            // si c'est un message assistant, on remplace un éventuel message temporaire
            if (newMessage.role === 'assistant') {
              const tempIndex = prev.findIndex(
                (msg) =>
                  msg.isTemp &&
                  msg.role === 'assistant' &&
                  msg.content === newMessage.content,
              );
              if (tempIndex !== -1) {
                console.log('Replacing temp assistant message with realtime one');
                const updated = [...prev];
                updated[tempIndex] = newMessage;
                return updated;
              }
            }

            console.log('Adding new message:', newMessage);
            return [...prev, newMessage];
          });
        },
      )
      .subscribe((status) => {
        console.log('Realtime subscription status:', status);
      });

    return () => {
      console.log('Unsubscribing from realtime');
      supabase.removeChannel(channel);
    };
  };

  const regeneratePartnerImage = async () => {
    if (!partner || isGeneratingImage) return;

    setIsGeneratingImage(true);
    toast.loading("✨ Génération d'une nouvelle photo...", { id: 'image-regen' });

    try {
      const prompt = `Professional photorealistic portrait photography: Generate ONE SINGLE ultra-realistic photograph of a beautiful woman ${
        partner.age ? `${partner.age} years old ` : ''
      }with ${partner.hair_color} hair, ${partner.ethnicity} appearance, ${
        partner.style
      } style, in ${partner.environment} setting. PHOTOGRAPHY STYLE: Shot with professional DSLR camera (Canon EOS R5, 85mm f/1.2 lens), natural skin texture with visible pores and realistic details, authentic lighting with natural shadows and highlights, genuine depth of field, sharp focus on face, professional color grading, high-resolution 8K quality. The image must look like a real professional photograph, NOT illustration, NOT digital painting, NOT 3D render, NOT anime style. Natural and realistic human features, authentic fabric textures, believable environmental details. CHARACTER CONSISTENCY: Same hair color (${
        partner.hair_color
      }), same appearance (${partner.ethnicity}), same age (${partner.age}), same environment (${partner.environment}). Only vary pose, expression, clothing details and camera angle. Create photographic realism with cinematic quality.`;

      const { data, error } = await supabase.functions.invoke('generate-partner-image', {
        body: { prompt },
      });

      if (error) throw error;

      if (data.imageUrl) {
        // Save to partner_images table
        await supabase.from('partner_images').insert({
          partner_id: partnerId,
          image_url: data.imageUrl,
          love_level: partner.love_level,
        });

        // Update current partner image
        await supabase
          .from('virtual_partners')
          .update({ image_url: data.imageUrl })
          .eq('id', partnerId);

        setPartner({ ...partner, image_url: data.imageUrl });
        await loadPartnerImages();
        toast.success('✨ Nouvelle photo générée!', { id: 'image-regen' });
      }
    } catch (error: any) {
      console.error('Error regenerating image:', error);
      toast.error("Erreur lors de la génération de l'image", { id: 'image-regen' });
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const sendMessage = async () => {
    if (!input.trim() || loading || !partner) return;

    // Check if conversation is blocked
    if (partner.love_level <= -5) {
      toast.error(
        'Cette conversation est bloquée en raison de comportements inappropriés répétés.',
      );
      return;
    }

    const userMessage = input.trim();
    setInput('');
    setLoading(true);

    // Add user message to UI immediately
    const tempUserMessage: Message = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: userMessage,
      created_at: new Date().toISOString(),
      isTemp: true,
    };
    setMessages((prev) => [...prev, tempUserMessage]);

    try {
      // Save user message
      const { data: savedUserMessage } = await supabase
        .from('conversations')
        .insert({
          partner_id: partnerId,
          role: 'user',
          content: userMessage,
        })
        .select()
        .single();

      // Replace temp message with real one
      if (savedUserMessage) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === tempUserMessage.id
              ? (savedUserMessage as Message)
              : msg,
          ),
        );
      }

      // Get AI response (Edge Function -> gpt-4o-mini)
      const { data, error } = await supabase.functions.invoke('chat-with-partner', {
        body: {
          partnerId,
          message: userMessage,
          userName: partner?.user_name,
          partnerInfo: {
            name: partner?.name,
            age: partner?.age,
            hairColor: partner?.hair_color,
            ethnicity: partner?.ethnicity,
            environment: partner?.environment,
            style: partner?.style,
          },
        },
      });

      if (error) throw error;

      // Afficher immédiatement la réponse de la partenaire dans l'UI
      if (data?.response) {
        const tempAssistantMessage: Message = {
          id: `temp-assistant-${Date.now()}`,
          role: 'assistant',
          content: data.response,
          created_at: new Date().toISOString(),
          isTemp: true,
        };
        setMessages((prev) => [...prev, tempAssistantMessage]);
      }

      // Check if conversation is now blocked
      if (data.isBlocked) {
        toast.error(
          '⛔ Conversation bloquée en raison de comportements inappropriés répétés.',
        );
        if (partner) {
          setPartner({ ...partner, love_level: data.newLoveLevel });
        }
        return;
      }

      // Update love level if it changed
      if (
        data.loveLevelIncrease !== undefined &&
        data.loveLevelIncrease !== 0 &&
        partner
      ) {
        const oldLoveLevel = partner.love_level;
        const newLoveLevel = Math.max(
          0,
          Math.min(100, partner.love_level + data.loveLevelIncrease),
        );

        // Check if we crossed a 5% threshold
        const oldThreshold = Math.floor(oldLoveLevel / 5);
        const newThreshold = Math.floor(newLoveLevel / 5);

        await supabase
          .from('virtual_partners')
          .update({ love_level: newLoveLevel })
          .eq('id', partnerId);

        setPartner({ ...partner, love_level: newLoveLevel });

        if (data.loveLevelIncrease > 0) {
          toast.success(`💕 Niveau d'amour +${data.loveLevelIncrease}!`);
        } else if (data.loveLevelIncrease < 0) {
          toast.error(`💔 Niveau d'amour ${data.loveLevelIncrease}...`);
        }

        // Regenerate image only if love level increased AND crossed a 5% threshold upward
        if (data.loveLevelIncrease > 0 && newThreshold > oldThreshold) {
          regeneratePartnerImage();
        }
      }
    } catch (error: any) {
      console.error('Error:', error);
      toast.error(error.message || "Erreur lors de l'envoi du message");
      // Remove temp message on error
      setMessages((prev) => prev.filter((msg) => msg.id !== tempUserMessage.id));
    } finally {
      setLoading(false);
    }
  };

  if (!partner) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex items-center justify-center">
        <div className="text-center">
          <Sparkles className="w-12 h-12 text-primary mx-auto mb-4 animate-spin" />
          <p className="text-muted-foreground">Chargement...</p>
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
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate('/')}
              className="rounded-full"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>

            <div className="flex-1 flex items-center gap-4">
              <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-primary shadow-glow">
                <img
                  src={partner.image_url}
                  alt={partner.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1">
                <h2 className="text-xl font-bold text-foreground">
                  {partner.name}
                </h2>
                <div className="flex items-center gap-2 mt-1">
                  <Heart className="w-4 h-4 text-primary fill-primary" />
                  <Progress
                    value={partner.love_level}
                    className="h-2 flex-1 max-w-[200px]"
                  />
                  <span className="text-sm font-medium text-primary">
                    {partner.love_level}%
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowGallery(!showGallery)}
                className="rounded-full"
              >
                <ImageIcon className="w-5 h-5" />
              </Button>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="rounded-full"
                  >
                    <Trash2 className="w-5 h-5" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Réinitialiser la conversation ?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Cette action supprimera définitivement tout l'historique
                      de conversation. Cette action est irréversible.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annuler</AlertDialogCancel>
                    <AlertDialogAction onClick={resetConversation}>
                      Réinitialiser
                    </AlertDialogAction>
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
          <div className="bg-card rounded-lg shadow-elegant max-w-4xl w-full my-8">
            <div className="sticky top-0 bg-card border-b border-border p-4 rounded-t-lg">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-foreground">
                  Galerie de photos
                </h3>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowGallery(false)}
                  className="rounded-full"
                >
                  <X className="w-5 h-5" />
                </Button>
              </div>
            </div>
            <div className="p-4">
              <div className="grid grid-cols-3 md:grid-cols-5 gap-3">
                {partnerImages.map((image) => (
                  <div
                    key={image.id}
                    className="relative group rounded-lg overflow-hidden aspect-square cursor-pointer"
                    onClick={() => setFullscreenImage(image.image_url)}
                  >
                    <img
                      src={image.image_url}
                      alt={`Photo à ${image.love_level}%`}
                      className="w-full h-full object-cover transition-transform group-hover:scale-110"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-between p-2 pointer-events-none">
                      <Button
                        variant="secondary"
                        size="icon"
                        className="rounded-full shadow-lg h-6 w-6 pointer-events-auto"
                        onClick={async (e) => {
                          e.stopPropagation();
                          try {
                            await supabase
                              .from('partner_images')
                              .delete()
                              .eq('id', image.id);
                            await loadPartnerImages();
                            toast.success('Photo supprimée!');
                          } catch (error) {
                            console.error('Error deleting image:', error);
                            toast.error('Erreur lors de la suppression');
                          }
                        }}
                      >
                        <X className="w-3 h-3" />
                      </Button>
                      <span className="text-white text-xs font-medium pointer-events-none">
                        {image.love_level}% ❤️
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {partnerImages.length === 0 && (
                <p className="text-muted-foreground text-center py-8">
                  Aucune photo pour le moment
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Image Viewer */}
      {fullscreenImage && (
        <div
          className="fixed inset-0 bg-black/95 z-50 flex items-center justify-center p-4"
          onClick={() => setFullscreenImage(null)}
        >
          <div className="relative max-w-7xl max-h-full">
            <img
              src={fullscreenImage}
              alt="Photo en plein écran"
              className="max-w-full max-h-[90vh] object-contain rounded-lg"
              onClick={(e) => e.stopPropagation()}
            />
            <div className="absolute top-4 right-4 flex gap-2">
              <Button
                variant="secondary"
                size="icon"
                className="rounded-full shadow-lg"
                onClick={async (e) => {
                  e.stopPropagation();
                  try {
                    const response = await fetch(fullscreenImage);
                    const blob = await response.blob();
                    const url = window.URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = `${partner?.name}-photo.png`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    window.URL.revokeObjectURL(url);
                    toast.success('Photo téléchargée!');
                  } catch (error) {
                    console.error('Error downloading image:', error);
                    toast.error('Erreur lors du téléchargement');
                  }
                }}
              >
                <Download className="w-5 h-5" />
              </Button>
              <Button
                variant="secondary"
                size="icon"
                className="rounded-full shadow-lg"
                onClick={(e) => {
                  e.stopPropagation();
                  setFullscreenImage(null);
                }}
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="max-w-4xl mx-auto space-y-4">
          {partner.love_level <= -5 && (
            <div className="bg-destructive/10 border border-destructive rounded-lg p-4">
              <p className="text-destructive font-semibold text-center">
                ⛔ Cette conversation est bloquée en raison de comportements
                inappropriés répétés.
              </p>
              <p className="text-destructive-foreground text-sm text-center mt-2">
                Réinitialisez la conversation pour recommencer avec un
                comportement respectueux.
              </p>
            </div>
          )}

          {messages.length === 0 && (
            <Card className="p-8 text-center bg-card/50 backdrop-blur-sm border-border/50">
              <Heart className="w-12 h-12 text-primary mx-auto mb-4 animate-pulse" />
              <p className="text-muted-foreground">
                Commencez votre conversation avec {partner.name}
              </p>
            </Card>
          )}

          {messages.map((message) => (
            <div
              key={message.id}
              className={`flex ${
                message.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              <Card
                className={`max-w-[70%] transition-smooth ${
                  message.role === 'user'
                    ? 'bg-gradient-romantic text-white shadow-glow'
                    : 'bg-card/95 backdrop-blur-sm border-border/50 shadow-soft'
                } ${message.image_url ? 'p-0' : 'p-4'}`}
              >
                {message.image_url && (
                  <div className="p-4 pb-3 relative group">
                    <img
                      src={message.image_url}
                      alt="Photo partagée"
                      className="w-full rounded-lg cursor-pointer"
                      onClick={() =>
                        setFullscreenImage(message.image_url as string)
                      }
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      className="absolute bottom-5 right-6 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={async (e) => {
                        e.stopPropagation();
                        try {
                          // Check if image already exists
                          const { data: existing } = await supabase
                            .from('partner_images')
                            .select('id')
                            .eq('partner_id', partnerId)
                            .eq('image_url', message.image_url)
                            .maybeSingle();

                          if (existing) {
                            toast.info(
                              'Cette photo est déjà dans la galerie!',
                            );
                            return;
                          }

                          await supabase.from('partner_images').insert({
                            partner_id: partnerId,
                            image_url: message.image_url,
                            love_level: partner?.love_level || 0,
                          });
                          await loadPartnerImages();
                          toast.success('Photo ajoutée à la galerie!');
                        } catch (error) {
                          console.error(
                            'Error adding to gallery:',
                            error,
                          );
                          toast.error(
                            "Erreur lors de l'ajout à la galerie",
                          );
                        }
                      }}
                    >
                      Ajouter à la galerie
                    </Button>
                  </div>
                )}
                <p
                  className={`text-sm leading-relaxed ${
                    message.image_url ? 'px-4 pb-4' : ''
                  }`}
                >
                  {message.content}
                </p>
              </Card>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <Card className="max-w-[70%] p-4 bg-card/95 backdrop-blur-sm border-border/50">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Sparkles className="w-4 h-4 animate-spin" />
                  <span className="text-sm">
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
      <div className="bg-card/95 backdrop-blur-sm border-t border-border/50 shadow-soft">
        <div className="max-w-4xl mx-auto p-4">
          <div className="flex gap-2">
            <Input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && sendMessage()}
              placeholder={
                partner.love_level <= -5
                  ? 'Conversation bloquée...'
                  : 'Écrivez votre message...'
              }
              disabled={loading || partner.love_level <= -5}
              className="flex-1 transition-smooth focus:shadow-soft"
            />
            <Button
              onClick={sendMessage}
              disabled={loading || !input.trim() || partner.love_level <= -5}
              className="bg-gradient-romantic text-white hover:opacity-90 transition-smooth shadow-soft"
            >
              <Send className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Chat;
