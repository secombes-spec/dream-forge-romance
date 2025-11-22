import React, { useState } from 'react';
import { supabase } from '../lib/supabaseClient'; // Ton client Supabase
import { Sparkles, Heart, Loader2 } from 'lucide-react';

export default function CreatePartner({ onPartnerCreated }) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    gender: 'Femme',
    age: '',
    hairColor: '',
    eyeColor: '', // Nouveau champ
    ethnicity: '',
    environment: '',
    style: '',
    other: '' // Nouveau champ Divers
  });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Appel à l'Edge Function pour générer Nom + Image + Sauvegarde
      const { data, error } = await supabase.functions.invoke('create-partner', {
        body: formData
      });

      if (error) throw error;

      // Redirection ou callback vers le chat
      if (onPartnerCreated) onPartnerCreated(data.partnerId);
      
    } catch (error) {
      console.error('Erreur création:', error);
      alert("Une erreur est survenue lors de la création de ta partenaire.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-pink-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-xl p-8 max-w-lg w-full border border-pink-100">
        
        {/* Header */}
        <div className="text-center mb-8">
          <div className="bg-pink-500 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg shadow-pink-200">
            <Sparkles className="text-white w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold text-gray-800 mb-2">
            Crée ton partenaire idéal
          </h1>
          <p className="text-gray-500 text-sm">
            L'IA va générer son visage et sa personnalité unique.
          </p>
        </div>

        {/* Formulaire */}
        <form onSubmit={handleSubmit} className="space-y-5">
          
          {/* Sexe & Age (Côte à côte) */}
          <div className="flex gap-4">
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-700 mb-1">Sexe</label>
              <select
                name="gender"
                value={formData.gender}
                onChange={handleChange}
                className="w-full bg-pink-50 border-transparent focus:border-pink-500 focus:bg-white focus:ring-0 rounded-xl px-4 py-3 text-gray-700 transition-all"
              >
                <option value="Femme">Femme</option>
                <option value="Homme">Homme</option>
              </select>
            </div>
            <div className="w-1/3">
              <label className="block text-sm font-medium text-gray-700 mb-1">Âge</label>
              <input
                type="number"
                name="age"
                placeholder="25"
                value={formData.age}
                onChange={handleChange}
                className="w-full bg-pink-50 border-transparent focus:border-pink-500 focus:bg-white focus:ring-0 rounded-xl px-4 py-3 text-gray-700 transition-all"
              />
            </div>
          </div>

          {/* Physique */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Cheveux</label>
              <input
                type="text"
                name="hairColor"
                placeholder="Ex: Blonds, Carré court..."
                value={formData.hairColor}
                onChange={handleChange}
                className="w-full bg-pink-50 border-transparent focus:border-pink-500 focus:bg-white focus:ring-0 rounded-xl px-4 py-3 text-gray-700"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Yeux</label>
              <input
                type="text"
                name="eyeColor"
                placeholder="Ex: Verts amande..."
                value={formData.eyeColor}
                onChange={handleChange}
                className="w-full bg-pink-50 border-transparent focus:border-pink-500 focus:bg-white focus:ring-0 rounded-xl px-4 py-3 text-gray-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Origine ethnique</label>
            <input
              type="text"
              name="ethnicity"
              placeholder="Ex: Européenne, Latine, Asiatique..."
              value={formData.ethnicity}
              onChange={handleChange}
              className="w-full bg-pink-50 border-transparent focus:border-pink-500 focus:bg-white focus:ring-0 rounded-xl px-4 py-3 text-gray-700"
            />
          </div>

          {/* Style & Environnement */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Environnement / Vibe</label>
            <input
              type="text"
              name="environment"
              placeholder="Ex: Appartement cosy, Urbain chic..."
              value={formData.environment}
              onChange={handleChange}
              className="w-full bg-pink-50 border-transparent focus:border-pink-500 focus:bg-white focus:ring-0 rounded-xl px-4 py-3 text-gray-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Style vestimentaire</label>
            <input
              type="text"
              name="style"
              placeholder="Ex: Élégant, Sportswear, Bohème..."
              value={formData.style}
              onChange={handleChange}
              className="w-full bg-pink-50 border-transparent focus:border-pink-500 focus:bg-white focus:ring-0 rounded-xl px-4 py-3 text-gray-700"
            />
          </div>

          {/* Divers */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Détails / Divers</label>
            <textarea
              name="other"
              rows="2"
              placeholder="Ex: Taches de rousseur, lunettes, aime le jazz..."
              value={formData.other}
              onChange={handleChange}
              className="w-full bg-pink-50 border-transparent focus:border-pink-500 focus:bg-white focus:ring-0 rounded-xl px-4 py-3 text-gray-700 resize-none"
            />
          </div>

          {/* Bouton d'action */}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 text-white font-bold py-4 rounded-xl shadow-lg shadow-pink-200 transform transition-all active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-4"
          >
            {loading ? (
              <>
                <Loader2 className="animate-spin w-5 h-5" />
                Création de l'âme soeur en cours...
              </>
            ) : (
              <>
                <Heart className="w-5 h-5 fill-current" />
                Créer ma partenaire
              </>
            )}
          </button>

        </form>
      </div>
    </div>
  );
}