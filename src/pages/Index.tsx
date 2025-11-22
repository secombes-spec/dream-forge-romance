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

  useEffect(() => {
    checkAuth();
    loadPartners();
  }, []);

  const checkAuth = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      navigate('/auth');
    }
  };

  const loadPartners = async () => {
    const { data, error } = await supabase
      .from('virtual_partners')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setPartners(data);
    }
    setLoading(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/auth');
  };

  const handleDeletePartner = async (partnerId: string, partnerName: string) => {
    const { error } = await supabase
      .from('virtual_partners')
      .delete()
      .eq('id', partnerId);

    if (error) {
      toast.error('Erreur lors de la suppression');
      console.error('Delete error:', error);
    } else {
      toast.success(`${partnerName} a été supprimée`);
      loadPartners();
    }
  };

  if (loading) {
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
            <p className="text-muted-foreground">
              Vos partenaires virtuelles
            </p>
          </div>
          <Button
            variant="ghost"
            onClick={handleLogout}
            className="transition-smooth"
          >
            <LogOut className="w-4 h-4 mr-2" />
            Déconnexion
          </Button>
        </div>

        {/* Partners Grid */}
        {partners.length === 0 ? (
          <Card className="border-dashed border-2 shadow-soft bg-card/50 backdrop-blur-sm">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <div className="w-20 h-20 rounded-full bg-gradient-romantic flex items-center justify-center mb-4 shadow-glow">
                <Heart className="w-10 h-10 text-white" />
              </div>
              <h3 className="text-xl font-semibold mb-2">
                Créez votre première partenaire virtuelle
              </h3>
              <p className="text-muted-foreground text-center mb-6 max-w-md">
                Décrivez la femme de vos rêves et l'IA la créera pour vous. Développez ensuite votre relation à travers des conversations.
              </p>
              <Button
                onClick={() => navigate('/questionnaire')}
                className="bg-gradient-romantic text-white hover:opacity-90 transition-smooth shadow-soft"
              >
                <Plus className="w-5 h-5 mr-2" />
                Créer ma partenaire
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
              {partners.map((partner) => (
                <Card 
                  key={partner.id}
                  className="overflow-hidden shadow-soft hover:shadow-glow transition-smooth border-border/50 backdrop-blur-sm bg-card/95 cursor-pointer group"
                  onClick={() => navigate(`/chat/${partner.id}`)}
                >
                  <div className="aspect-square overflow-hidden">
                    <img
                      src={partner.image_url}
                      alt={partner.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-smooth"
                    />
                  </div>
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between">
                      {partner.name}
                      <Heart className="w-5 h-5 text-primary fill-primary animate-pulse" />
                    </CardTitle>
                    <CardDescription>
                      Niveau d'amour
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-2 mb-4">
                      <Progress value={partner.love_level} className="flex-1 h-2" />
                      <span className="text-sm font-medium text-primary">
                        {partner.love_level}%
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <Button 
                        className="flex-1 bg-gradient-romantic text-white hover:opacity-90 transition-smooth"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/chat/${partner.id}`);
                        }}
                      >
                        <MessageCircle className="w-4 h-4 mr-2" />
                        Discuter
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="destructive"
                            size="icon"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Supprimer {partner.name} ?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Cette action est irréversible. Toutes les conversations et photos avec {partner.name} seront définitivement supprimées.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Annuler</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeletePartner(partner.id, partner.name);
                              }}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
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

            <div className="flex justify-center">
              <Button
                onClick={() => navigate('/questionnaire')}
                size="lg"
                className="bg-gradient-romantic text-white hover:opacity-90 transition-smooth shadow-soft"
              >
                <Plus className="w-5 h-5 mr-2" />
                Créer une nouvelle partenaire
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Index;