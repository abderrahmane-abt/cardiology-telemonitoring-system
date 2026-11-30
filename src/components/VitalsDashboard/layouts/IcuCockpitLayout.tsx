import React, { useState } from 'react';
import { 
  HeartPulse, 
  Wind, 
  Droplets, 
  ShieldAlert, 
  Bell, 
  Sliders, 
  ChevronDown, 
  ChevronUp, 
  Radio, 
  Activity,
  Flame
} from 'lucide-react';
import type { VitalSigns, PatientProfile } from '../../../types/medical';
import { SimulationController } from '../SimulationController';
import { medicalAudio } from '../../../utils/audio';

interface IcuCockpitLayoutProps {
  vitals: VitalSigns;
  patient: PatientProfile;
  soundEnabled: boolean;
  isAlarmActive: boolean;
  onUpdateBpm: (bpm: number) => void;
  onUpdateResp: (resp: number) => void;
  onUpdateMotion: (motion: number) => void;
  onUpdateFinger: (finger: boolean) => void;
  onUpdateSpo2?: (spo2: number) => void;
  onTriggerEmergencyAlert: (reason: string) => void;
}

export const IcuCockpitLayout: React.FC<IcuCockpitLayoutProps> = ({
  vitals,
  patient,
  soundEnabled: _soundEnabled,
  isAlarmActive,
  onUpdateBpm,
  onUpdateResp,
  onUpdateMotion,
  onUpdateFinger,
  onUpdateSpo2,
  onTriggerEmergencyAlert
}) => {
  const bpm = vitals.finger && vitals.bpm > 0 ? vitals.bpm : 0;
  const spo2 = vitals.finger && typeof vitals.spo2 === 'number' && vitals.spo2 > 0 ? vitals.spo2 : 98;
  const resp = vitals.resp;
  const motion = vitals.motion;
  const isFall = vitals.fallAlert || vitals.status === 'CHUTE_DETECTEE' || motion >= 2.5;

  // Simulation Drawer: Closed by default for clean physical hardware demonstrations
  const [showSimDrawer, setShowSimDrawer] = useState(false);

  // Helper for circular gauge SVG stroke
  const getStrokeDash = (pct: number, radius: number = 24) => {
    const circ = 2 * Math.PI * radius;
    const clamped = Math.min(100, Math.max(0, pct));
    return {
      strokeDasharray: circ,
      strokeDashoffset: circ - (clamped / 100) * circ
    };
  };

  // Percentage calculations for gauges
  const bpmPct = Math.min(100, Math.max(0, ((bpm - 40) / (160 - 40)) * 100));
  const respPct = Math.min(100, Math.max(0, ((resp - 8) / (32 - 8)) * 100));
  const spo2Pct = Math.min(100, Math.max(0, ((spo2 - 70) / (100 - 70)) * 100));
  const motionPct = Math.min(100, Math.max(0, ((motion - 0.5) / (3.5 - 0.5)) * 100));

  return (
    <div className="w-full space-y-8 animate-fadeIn font-mono text-slate-100">

      {/* Top Clinical Context Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-slate-800/80 gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Surveillance Biomédicale en Temps Réel • Signes Vitaux
            </h2>
            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-400 border border-emerald-500/40 font-bold">
              ESP32 & Capteurs Actifs
            </span>
          </div>
          <p className="text-xs text-slate-400 font-sans">
            Acquisition continue via MAX30102 (Pouls & SpO2) et MPU6050 (Respiration & Détection de Chute).
          </p>
        </div>

        {/* Patient Pill */}
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 w-fit">
          <span className="font-bold text-white">{patient.prenom} {patient.nom}</span>
          <span className="text-slate-500">•</span>
          <span>{patient.age} ans</span>
          <span className="text-slate-500">•</span>
          <span className="text-pink-400 font-bold">{patient.semainesAmenorrhee ?? 26} SA</span>
          <span className="text-slate-500">•</span>
          <span className="text-rose-400 font-bold">{patient.groupeSanguin}</span>
        </div>
      </div>
      
      {/* 4 Core Hero Vitals Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        
        {/* Card 1: FRÉQUENCE CARDIAQUE (BPM) */}
        <div 
          onMouseEnter={() => medicalAudio.playUiClick()}
          className="bg-[#070b16]/95 border border-emerald-500/30 hover:border-emerald-500/60 rounded-3xl p-6 shadow-2xl transition-all duration-300 relative overflow-hidden group hover:-translate-y-0.5"
        >
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-emerald-500 to-teal-400 opacity-80" />
          
          <div className="flex items-center justify-between text-xs mb-3">
            <div className="flex items-center space-x-2 text-emerald-400 font-bold">
              <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                <HeartPulse className="w-5 h-5 text-emerald-400 animate-pulse" />
              </div>
              <span className="tracking-wider">FRÉQUENCE CARDIAQUE</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-400 font-bold">
              MAX30102
            </span>
          </div>

          <div className="flex items-center justify-between my-4">
            <div className="flex items-baseline gap-2">
              <span className="text-5xl xl:text-6xl font-black text-emerald-400 font-mono tracking-tight">
                {vitals.finger ? bpm : '--'}
              </span>
              <span className="text-xs font-bold text-slate-400">BPM</span>
            </div>

            {/* Circular Gauge */}
            <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
                <circle cx="30" cy="30" r="24" stroke="currentColor" strokeWidth="4.5" className="text-slate-800" fill="transparent" />
                <circle
                  cx="30"
                  cy="30"
                  r="24"
                  stroke="#10b981"
                  strokeWidth="4.5"
                  strokeDasharray={getStrokeDash(bpmPct).strokeDasharray}
                  strokeDashoffset={getStrokeDash(bpmPct).strokeDashoffset}
                  strokeLinecap="round"
                  fill="transparent"
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <Activity className="w-5 h-5 text-emerald-400 absolute animate-pulse" />
            </div>
          </div>

          <div className="text-[11px] text-slate-400 flex justify-between border-t border-slate-800/80 pt-3">
            <span>Cible : 60-100 BPM</span>
            <span className={`font-bold flex items-center gap-1 ${
              !vitals.finger 
                ? 'text-slate-500' 
                : bpm > 100 
                ? 'text-rose-400' 
                : bpm < 60 
                ? 'text-amber-400' 
                : 'text-emerald-400'
            }`}>
              {bpm > 100 && <Flame className="w-3.5 h-3.5" />}
              {!vitals.finger 
                ? 'En attente doigt' 
                : bpm > 100 
                ? 'Tachycardie' 
                : bpm < 60 
                ? 'Bradycardie' 
                : 'Rythme Sinusal'}
            </span>
          </div>
        </div>

        {/* Card 2: SATURATION EN OXYGÈNE (SpO2) */}
        <div 
          onMouseEnter={() => medicalAudio.playUiClick()}
          className="bg-[#070b16]/95 border border-sky-500/30 hover:border-sky-500/60 rounded-3xl p-6 shadow-2xl transition-all duration-300 relative overflow-hidden group hover:-translate-y-0.5"
        >
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-sky-500 to-blue-400 opacity-80" />
          
          <div className="flex items-center justify-between text-xs mb-3">
            <div className="flex items-center space-x-2 text-sky-400 font-bold">
              <div className="p-2 rounded-xl bg-sky-500/10 border border-sky-500/30">
                <Droplets className="w-5 h-5 text-sky-400 animate-pulse" />
              </div>
              <span className="tracking-wider">OXYMÉTRIE (SpO2)</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded bg-sky-950/80 border border-sky-500/40 text-sky-400 font-bold">
              MAX30102 IR
            </span>
          </div>

          <div className="flex items-center justify-between my-4">
            <div className="flex items-baseline gap-2">
              <span className="text-5xl xl:text-6xl font-black text-sky-400 font-mono tracking-tight">
                {vitals.finger ? spo2 : '--'}
              </span>
              <span className="text-xs font-bold text-slate-400">%</span>
            </div>

            {/* Circular Gauge */}
            <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
                <circle cx="30" cy="30" r="24" stroke="currentColor" strokeWidth="4.5" className="text-slate-800" fill="transparent" />
                <circle
                  cx="30"
                  cy="30"
                  r="24"
                  stroke="#0284c7"
                  strokeWidth="4.5"
                  strokeDasharray={getStrokeDash(spo2Pct).strokeDasharray}
                  strokeDashoffset={getStrokeDash(spo2Pct).strokeDashoffset}
                  strokeLinecap="round"
                  fill="transparent"
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <Droplets className="w-5 h-5 text-sky-400 absolute" />
            </div>
          </div>

          <div className="text-[11px] text-slate-400 flex justify-between border-t border-slate-800/80 pt-3">
            <span>Cible : &ge; 95 %</span>
            <span className={`font-bold ${
              !vitals.finger 
                ? 'text-slate-500' 
                : spo2 < 90 
                ? 'text-rose-400 font-extrabold animate-pulse' 
                : spo2 < 95 
                ? 'text-amber-400' 
                : 'text-sky-400'
            }`}>
              {!vitals.finger 
                ? 'En attente doigt' 
                : spo2 < 90 
                ? 'Hypoxie Sévère' 
                : spo2 < 95 
                ? 'Hypoxémie Modérée' 
                : 'Saturation Optimale'}
            </span>
          </div>
        </div>

        {/* Card 3: FRÉQUENCE RESPIRATOIRE (CPM) */}
        <div 
          onMouseEnter={() => medicalAudio.playUiClick()}
          className="bg-[#070b16]/95 border border-cyan-500/30 hover:border-cyan-500/60 rounded-3xl p-6 shadow-2xl transition-all duration-300 relative overflow-hidden group hover:-translate-y-0.5"
        >
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-cyan-500 to-teal-400 opacity-80" />
          
          <div className="flex items-center justify-between text-xs mb-3">
            <div className="flex items-center space-x-2 text-cyan-400 font-bold">
              <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30">
                <Wind className="w-5 h-5 text-cyan-400 animate-pulse" />
              </div>
              <span className="tracking-wider">RESPIRATION (FR)</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-500/40 text-cyan-400 font-bold">
              MPU6050
            </span>
          </div>

          <div className="flex items-center justify-between my-4">
            <div className="flex items-baseline gap-2">
              <span className="text-5xl xl:text-6xl font-black text-cyan-400 font-mono tracking-tight">
                {resp}
              </span>
              <span className="text-xs font-bold text-slate-400">CPM</span>
            </div>

            {/* Circular Gauge */}
            <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
                <circle cx="30" cy="30" r="24" stroke="currentColor" strokeWidth="4.5" className="text-slate-800" fill="transparent" />
                <circle
                  cx="30"
                  cy="30"
                  r="24"
                  stroke="#06b6d4"
                  strokeWidth="4.5"
                  strokeDasharray={getStrokeDash(respPct).strokeDasharray}
                  strokeDashoffset={getStrokeDash(respPct).strokeDashoffset}
                  strokeLinecap="round"
                  fill="transparent"
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <Wind className="w-5 h-5 text-cyan-400 absolute" />
            </div>
          </div>

          <div className="text-[11px] text-slate-400 flex justify-between border-t border-slate-800/80 pt-3">
            <span>Cible : 12-20 CPM</span>
            <span className={`font-bold ${
              resp > 20 
                ? 'text-rose-400' 
                : resp < 12 
                ? 'text-amber-400' 
                : 'text-cyan-400'
            }`}>
              {resp > 20 ? 'Tachypnée' : resp < 12 ? 'Bradypnée' : 'Eupnée Régulière'}
            </span>
          </div>
        </div>

        {/* Card 4: ACCÉLÉROMÈTRE / DÉTECTION DE CHOC */}
        <div 
          onMouseEnter={() => medicalAudio.playUiClick()}
          className={`bg-[#070b16]/95 border rounded-3xl p-6 shadow-2xl transition-all duration-300 relative overflow-hidden group hover:-translate-y-0.5 ${
            isFall
              ? 'border-rose-500 animate-pulse bg-rose-950/40 shadow-rose-900/50' 
              : 'border-amber-500/30 hover:border-amber-500/60'
          }`}
        >
          <div className={`absolute top-0 left-0 right-0 h-1.5 ${
            isFall 
              ? 'bg-rose-500 animate-pulse' 
              : 'bg-gradient-to-r from-amber-500 to-orange-400 opacity-80'
          }`} />
          
          <div className="flex items-center justify-between text-xs mb-3">
            <div className={`flex items-center space-x-2 font-bold ${isFall ? 'text-rose-400' : 'text-amber-400'}`}>
              <div className={`p-2 rounded-xl border ${isFall ? 'bg-rose-500/20 border-rose-500/40' : 'bg-amber-500/10 border-amber-500/30'}`}>
                <ShieldAlert className="w-5 h-5 animate-pulse" />
              </div>
              <span className="tracking-wider">ACCÉLÉROMÈTRE / CHOC</span>
            </div>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
              isFall 
                ? 'bg-rose-600 text-white border-rose-400 animate-bounce' 
                : 'bg-amber-950/80 border-amber-500/40 text-amber-400'
            }`}>
              6-DOF &bull; &gt;2.5g
            </span>
          </div>

          <div className="flex items-center justify-between my-4">
            <div className="flex items-baseline gap-2">
              <span className={`text-5xl xl:text-6xl font-black font-mono tracking-tight ${
                isFall ? 'text-rose-400' : 'text-amber-400'
              }`}>
                {motion.toFixed(2)}
              </span>
              <span className="text-xs font-bold text-slate-400">g</span>
            </div>

            {/* Circular Gauge */}
            <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
                <circle cx="30" cy="30" r="24" stroke="currentColor" strokeWidth="4.5" className="text-slate-800" fill="transparent" />
                <circle
                  cx="30"
                  cy="30"
                  r="24"
                  stroke={isFall ? '#f43f5e' : '#f59e0b'}
                  strokeWidth="4.5"
                  strokeDasharray={getStrokeDash(motionPct).strokeDasharray}
                  strokeDashoffset={getStrokeDash(motionPct).strokeDashoffset}
                  strokeLinecap="round"
                  fill="transparent"
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <ShieldAlert className={`w-5 h-5 absolute ${isFall ? 'text-rose-400 animate-bounce' : 'text-amber-400'}`} />
            </div>
          </div>

          <div className="text-[11px] text-slate-400 flex justify-between border-t border-slate-800/80 pt-3">
            <span>Seuil Choc : &gt; 2.50 g</span>
            <span className={`font-bold ${isFall ? 'text-rose-400 font-black animate-pulse' : 'text-amber-400'}`}>
              {isFall ? 'ALERTE CHUTE ACTIVE' : 'Posture Stable (1.00g)'}
            </span>
          </div>
        </div>

      </div>

      {/* Dedicated Emergency & Fall Control Station (TEST ALERTE) */}
      <div className={`p-6 rounded-3xl border transition-all duration-300 shadow-2xl ${
        isAlarmActive || isFall
          ? 'bg-rose-950/50 border-rose-500 shadow-rose-950/80' 
          : 'bg-[#050811] border-slate-800'
      }`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          
          {/* Left Info: Algorithm & Protocol details */}
          <div className="space-y-2">
            <div className="flex items-center space-x-2 text-xs font-bold font-mono">
              <span className={`w-2.5 h-2.5 rounded-full ${isFall || isAlarmActive ? 'bg-rose-500 animate-ping' : 'bg-emerald-400'}`} />
              <span className={isFall || isAlarmActive ? 'text-rose-400' : 'text-emerald-400'}>
                {isFall || isAlarmActive
                  ? 'PROTOCOLE D\'URGENCE ACTIF • CHUTE OU SYNCOPE DÉTECTÉE' 
                  : 'ALGORITHME DE DÉTECTION DE CHUTE & SYNCOPE ARMÉ'}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-white tracking-wide">
              Centrale d'Alerte Médicale & Protocole de Détection Automatique
            </h3>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              En cas de chute (accélération &gt; 2.5g suivie de 1.5s d'immobilité) ou d'effondrement du pouls, 
              le système déclenche instantanément une alarme sonore de sécurité de 15s et alerte le SAMU (141) ainsi que le cardiologue référent Dr. Radi.
            </p>
          </div>

          {/* Right Action: PROMINENT TEST ALERTE BUTTON */}
          <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0">
            <button
              onClick={() => {
                medicalAudio.playUiClick();
                onTriggerEmergencyAlert('Déclenchement manuel du Test Alerte d\'urgence depuis le panneau principal');
              }}
              className={`w-full sm:w-auto px-6 py-4 rounded-2xl text-xs sm:text-sm font-extrabold uppercase tracking-wider transition-all duration-200 cursor-pointer shadow-xl flex items-center justify-center space-x-3 active:scale-95 ${
                isAlarmActive || isFall
                  ? 'bg-rose-600 text-white animate-bounce shadow-rose-600/50' 
                  : 'bg-gradient-to-r from-rose-600 via-rose-500 to-rose-600 hover:from-rose-500 hover:to-rose-400 text-white shadow-rose-600/30'
              }`}
            >
              <Bell className="w-5 h-5 animate-bounce" />
              <span>TEST ALERTE D'URGENCE</span>
            </button>
          </div>

        </div>
      </div>

      {/* Collapsed Simulation Console Drawer (Optional test bench) */}
      <div className="pt-4 border-t border-slate-800/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            onClick={() => {
              medicalAudio.playUiClick();
              setShowSimDrawer(prev => !prev);
            }}
            className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white text-xs font-mono font-bold transition shadow-md cursor-pointer w-fit"
          >
            <Sliders className="w-4 h-4 text-indigo-400" />
            <span>
              {showSimDrawer
                ? 'Masquer le Banc d\'Essai & Simulateur'
                : 'Ouvrir le Banc d\'Essai & Simulateur Clinique (Optionnel)'}
            </span>
            {showSimDrawer ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>
          
          <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5">
            <Radio className="w-3 h-3 text-emerald-400" />
            <span>Capteurs physiques MAX30102 &bull; MPU6050 reliés en direct via USB UART</span>
          </span>
        </div>

        {showSimDrawer && (
          <div className="animate-fadeIn mt-4">
            <SimulationController
              bpm={vitals.bpm}
              setBpm={onUpdateBpm}
              resp={vitals.resp}
              setResp={onUpdateResp}
              motion={vitals.motion}
              setMotion={onUpdateMotion}
              finger={vitals.finger}
              setFinger={onUpdateFinger}
              status={vitals.status}
              triggerEmergencyAlert={onTriggerEmergencyAlert}
              spo2={vitals.spo2 ?? 98}
              setSpo2={onUpdateSpo2}
            />
          </div>
        )}
      </div>

    </div>
  );
};
