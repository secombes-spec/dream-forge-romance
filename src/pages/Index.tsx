import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Heart, Plus, MessageCircle, LogOut, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';

interface Partner {
  id: string;
  name: string;
  image_url: string;
  love_level: number;
  created_at: string;
}

const Index = () => {
  const navigate = useNavigate();
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);

  // On recharge la liste à chaque fois que la page s'affiche
  useEffect(() => {
    loadPartners();
  }, []);

  const loadPartners = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('virtual_partners')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error("Erreur chargement:", error);
      toast.error("Impossible de charger vos partenaires");
    } else if (data) {
      setPartners(data);
    }
    setLoading(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    // On force le rechargement pour retourner à l'Auth via App.tsx
    window.location.href = "/";
  };

  const handleDeletePartner = async (partnerId: string, partnerName: string) => {
    const { error } = await supabase.from('virtual_partners').delete().eq('id', partnerId);
    if (error) {
      toast.error('Erreur lors de la suppression');
    } else {
      toast.success(`${partnerName} a été supprimée`);
      // Mise à jour locale immédiate sans rechargement
      setPartners(partners.filter(p => p.id !== partnerId));
    }
  };

  if (loading && partners.length === 0) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex items-center justify-center">
        <Sparkles className="w-12 h-12 text-primary animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-subtle">
      <div className="container max-w-6xl mx-auto p-4 py-8">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-4xl font-bold bg-gradient-romantic bg-clip-text text-transparent mb-2">
              Virtual Dating
            </h1>
            <p className="text-muted-foreground">Vos partenaires virtuelles</p>
          </div>
          <Button variant="ghost" onClick={handleLogout} className="hover:text-primary">
            <LogOut className="w-4 h-4 mr-2" /> Déconnexion
          </Button>
        </div>

        {/* Liste des partenaires */}
        {partners.length === 0 ? (
          <Card className="border-dashed border-2 shadow-soft bg-card/50 backdrop-blur-sm py-16">
            <CardContent className="flex flex-col items-center justify-center text-center">
              <div className="w-20 h-20 rounded-full bg-gradient-romantic flex items-center justify-center mb-6 shadow-glow">
                <Heart className="w-10 h-10 text-white" />
              </div>
              <h3 className="text-xl font-semibold mb-2">C'est un peu vide ici...</h3>
              <p className="text-muted-foreground mb-8 max-w-md">
                L'IA est prête à créer la partenaire de vos rêves. Lancez-vous !
              </p>
              <Button onClick={() => navigate('/questionnaire')} className="bg-gradient-romantic text-white shadow-lg hover:opacity-90 transition-transform hover:scale-105">
                <Plus className="w-5 h-5 mr-2" /> Créer ma première partenaire
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
              {partners.map((partner) => (
                <Card key={partner.id} className="overflow-hidden shadow-soft hover:shadow-glow transition-all duration-300 border-border/50 bg-card/95 group flex flex-col">
                  {/* Image cliquable qui mène au chat */}
                  <div className="aspect-square overflow-hidden cursor-pointer relative" onClick={() => navigate(`/chat/${partner.id}`)}>
                    <img
                      src={partner.image_url}
                      alt={partner.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-center p-4">
                      <span className="text-white font-medium flex items-center gap-2">
                        <MessageCircle className="w-4 h-4" /> Discuter
                      </span>
                    </div>
                  </div>

                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center justify-between text-xl">
                      {partner.name}
                      <Heart className={`w-5 h-5 ${partner.love_level > 0 ? 'text-primary fill-primary' : 'text-muted-foreground'}`} />
                    </CardTitle>
                    <CardDescription>Niveau d'amour</CardDescription>
                  </CardHeader>

                  <CardContent className="flex-1 flex flex-col justify-end">
                    <div className="flex items-center gap-3 mb-6">
                      <Progress value={partner.love_level} className="flex-1 h-2" />
                      <span className="text-sm font-bold text-primary w-10 text-right">{partner.love_level}%</span>
                    </div>

                    <div className="flex gap-3">
                      <Button className="flex-1 bg-gradient-romantic text-white hover:opacity-90 shadow-md" onClick={() => navigate(`/chat/${partner.id}`)}>
                        <MessageCircle className="w-4 h-4 mr-2" /> Discuter
                      </Button>
                      
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" size="icon" className="text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive">
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Dire adieu à {partner.name} ?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Toutes vos conversations et photos seront supprimées définitivement.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Annuler</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDeletePartner(partner.id, partner.name)} className="bg-destructive text-white hover:bg-destructive/90">
                              Supprimer
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* Bouton flottant ou en bas pour ajouter */}
            <div className="text-center pb-8">
              <Button onClick={() => navigate('/questionnaire')} size="lg" className="rounded-full px-8 py-6 bg-gradient-romantic text-white shadow-xl hover:scale-105 transition-transform">
                <Plus className="w-6 h-6 mr-2" /> Créer une nouvelle partenaire
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Index;