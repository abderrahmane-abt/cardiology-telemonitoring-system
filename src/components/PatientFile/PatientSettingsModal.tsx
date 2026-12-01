import React, { useState, useEffect } from 'react';
import { UserCog, X, Save, RotateCcw, Baby, Stethoscope, Ruler, Scale, Phone, MapPin, FileText } from 'lucide-react';
import type { BloodGroup, Gender, PatientProfile } from '../../types/medical';
import { medicalAudio } from '../../utils/audio';

interface PatientSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient: PatientProfile;
  onSave: (updated: PatientProfile) => void;
  onReset: () => void;
}

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const PatientSettingsModal: React.FC<PatientSettingsModalProps> = ({
  isOpen,
  onClose,
  patient,
  onSave,
  onReset
}) => {
  const [form, setForm] = useState<PatientProfile>({ ...patient });

  useEffect(() => {
    if (isOpen) {
      setForm({ ...patient });
    }
  }, [isOpen, patient]);

  if (!isOpen) return null;

  const inputClass =
    'w-full rounded-xl bg-slate-900 border border-slate-700/90 focus:border-indigo-500 focus:outline-none px-3 py-2 text-xs text-white font-mono transition';
  const labelClass = 'block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    medicalAudio.playUiClick();
    onSave({
      ...form,
      prenom: form.prenom.trim() || 'Patient',
      nom: form.nom.trim() || '',
      age: Number(form.age) || 0,
      taille: Number(form.taille) || 170,
      poids: Number(form.poids) || 70,
      isPregnant: form.genre === 'F' ? form.isPregnant : false,
      semainesAmenorrhee: form.genre === 'F' && form.isPregnant ? (Number(form.semainesAmenorrhee) || 26) : undefined
    });
    onClose();
  };

  const handleReset = () => {
    medicalAudio.playUiClick();
    onReset();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
      <div className="bg-slate-950 border border-slate-800 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl relative text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400">
              <UserCog className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-indigo-400 font-bold block">
                Paramètres du Profil Patient
              </span>
              <h2 className="text-lg font-extrabold text-white tracking-tight">
                Modifier les Informations du Patient
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              medicalAudio.playUiClick();
              onClose();
            }}
            className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition hover:bg-slate-800"
            title="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Section 1: Identité */}
          <div className="p-4 rounded-2xl bg-[#070b16] border border-slate-800/90 space-y-3.5">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
              Identité & État Civil
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>Prénom</label>
                <input
                  type="text"
                  required
                  value={form.prenom}
                  onChange={(e) => setForm({ ...form, prenom: e.target.value })}
                  className={inputClass}
                  placeholder="Prénom"
                />
              </div>
              <div>
                <label className={labelClass}>Nom</label>
                <input
                  type="text"
                  value={form.nom}
                  onChange={(e) => setForm({ ...form, nom: e.target.value })}
                  className={inputClass}
                  placeholder="Nom"
                />
              </div>
              <div>
                <label className={labelClass}>ID Dossier</label>
                <input
                  type="text"
                  value={form.id}
                  onChange={(e) => setForm({ ...form, id: e.target.value })}
                  className={inputClass}
                  placeholder="PAT-2026-089"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className={labelClass}>Âge (ans)</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={form.age}
                  onChange={(e) => setForm({ ...form, age: Number(e.target.value) })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Date de naissance</label>
                <input
                  type="date"
                  value={form.dateNaissance}
                  onChange={(e) => setForm({ ...form, dateNaissance: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Genre</label>
                <select
                  value={form.genre}
                  onChange={(e) => {
                    const nextGenre = e.target.value as Gender;
                    setForm({
                      ...form,
                      genre: nextGenre,
                      isPregnant: nextGenre === 'M' ? false : form.isPregnant
                    });
                  }}
                  className={inputClass}
                >
                  <option value="F">Femme</option>
                  <option value="M">Homme</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Groupe Sanguin</label>
                <select
                  value={form.groupeSanguin}
                  onChange={(e) => setForm({ ...form, groupeSanguin: e.target.value as BloodGroup })}
                  className={inputClass}
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>{bg}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Section 2: Biométrie & Suivi Obstétrical */}
          <div className="p-4 rounded-2xl bg-[#070b16] border border-slate-800/90 space-y-3.5">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-sky-400">
              Biométrie & Suivi Obstétrical
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={`${labelClass} flex items-center gap-1`}>
                  <Ruler className="w-3 h-3 text-sky-400" />
                  <span>Taille (cm)</span>
                </label>
                <input
                  type="number"
                  min={50}
                  max={250}
                  value={form.taille}
                  onChange={(e) => setForm({ ...form, taille: Number(e.target.value) })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={`${labelClass} flex items-center gap-1`}>
                  <Scale className="w-3 h-3 text-sky-400" />
                  <span>Poids (kg)</span>
                </label>
                <input
                  type="number"
                  min={10}
                  max={300}
                  value={form.poids}
                  onChange={(e) => setForm({ ...form, poids: Number(e.target.value) })}
                  className={inputClass}
                />
              </div>
            </div>

            {form.genre === 'F' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
                <div>
                  <label className={`${labelClass} flex items-center gap-1`}>
                    <Baby className="w-3 h-3 text-pink-400" />
                    <span>Grossesse en cours</span>
                  </label>
                  <select
                    value={form.isPregnant ? 'YES' : 'NO'}
                    onChange={(e) => setForm({
                      ...form,
                      isPregnant: e.target.value === 'YES',
                      semainesAmenorrhee: e.target.value === 'YES' ? (form.semainesAmenorrhee || 26) : form.semainesAmenorrhee
                    })}
                    className={inputClass}
                  >
                    <option value="YES">Oui (Suivi Obstétrical Actif)</option>
                    <option value="NO">Non</option>
                  </select>
                </div>

                {form.isPregnant && (
                  <div>
                    <label className={labelClass}>Semaines d'Aménorrhée (SA)</label>
                    <input
                      type="number"
                      min={1}
                      max={42}
                      value={form.semainesAmenorrhee ?? 26}
                      onChange={(e) => setForm({ ...form, semainesAmenorrhee: Number(e.target.value) })}
                      className={inputClass}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 3: Coordination Médicale */}
          <div className="p-4 rounded-2xl bg-[#070b16] border border-slate-800/90 space-y-3.5">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-indigo-400">
              Coordination Médicale & Urgence
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={`${labelClass} flex items-center gap-1`}>
                  <Stethoscope className="w-3 h-3 text-indigo-400" />
                  <span>Médecin Référent</span>
                </label>
                <input
                  type="text"
                  value={form.medecinRef}
                  onChange={(e) => setForm({ ...form, medecinRef: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={`${labelClass} flex items-center gap-1`}>
                  <Phone className="w-3 h-3 text-indigo-400" />
                  <span>Téléphone</span>
                </label>
                <input
                  type="text"
                  value={form.telephone}
                  onChange={(e) => setForm({ ...form, telephone: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className={`${labelClass} flex items-center gap-1`}>
                <MapPin className="w-3 h-3 text-rose-400" />
                <span>Adresse (Intervention Secours)</span>
              </label>
              <input
                type="text"
                value={form.adresse}
                onChange={(e) => setForm({ ...form, adresse: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label className={`${labelClass} flex items-center gap-1`}>
                <FileText className="w-3 h-3 text-slate-400" />
                <span>Notes Cliniques</span>
              </label>
              <textarea
                rows={2}
                value={form.notesCliniques}
                onChange={(e) => setForm({ ...form, notesCliniques: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={handleReset}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-amber-400 text-xs font-mono font-bold transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser</span>
            </button>

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  medicalAudio.playUiClick();
                  onClose();
                }}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-bold transition cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold uppercase tracking-wider shadow-lg shadow-indigo-950 transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Enregistrer les Paramètres</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
