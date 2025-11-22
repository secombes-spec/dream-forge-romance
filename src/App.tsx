import React, { useState } from 'react';
// Attention aux chemins d'import, vérifie qu'ils correspondent à tes dossiers
import CreatePartner from './pages/Questionnaire'; 
import ChatPage from './pages/Chat'; 

function App() {
  // Si on a un ID, on affiche le Chat, sinon le Questionnaire
  const [currentPartnerId, setCurrentPartnerId] = useState<string | null>(null);

  // Fonction appelée quand la création est finie
  const handlePartnerCreated = (id: string) => {
    console.log("Partenaire créé avec ID:", id);
    setCurrentPartnerId(id);
  };

  // Fonction pour revenir à l'accueil (optionnel)
  const handleBack = () => {
    setCurrentPartnerId(null);
  };

  return (
    <div>
      {currentPartnerId ? (
        <ChatPage partnerId={currentPartnerId} onBack={handleBack} />
      ) : (
        <CreatePartner onPartnerCreated={handlePartnerCreated} />
      )}
    </div>
  );
}

export default App;