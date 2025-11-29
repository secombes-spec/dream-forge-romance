import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Session } from '@supabase/supabase-js';
import { Loader2 } from 'lucide-react';

// Import des pages
import Index from './pages/Index'; // C'est votre liste de partenaires (image fournie)
import CreatePartner from './pages/Questionnaire';
import Chat from './pages/Chat';
import Auth from './pages/Auth';

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-pink-50">
        <Loader2 className="w-8 h-8 animate-spin text-pink-500" />
      </div>
    );
  }

  return (
    <Routes>
      {/* Si pas connecté, on force vers /auth */}
      {!session ? (
        <>
          <Route path="/auth" element={<Auth />} />
          <Route path="*" element={<Navigate to="/auth" replace />} />
        </>
      ) : (
        /* Si connecté, on a accès à tout */
        <>
          <Route path="/" element={<Index />} /> {/* La liste des partenaires */}
          <Route path="/questionnaire" element={<CreatePartner onPartnerCreated={(id) => window.location.href = `/chat/${id}`} />} />
          <Route path="/chat/:partnerId" element={<Chat />} />
          {/* Redirection par défaut vers l'accueil */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </>
      )}
    </Routes>
  );
}

export default App;