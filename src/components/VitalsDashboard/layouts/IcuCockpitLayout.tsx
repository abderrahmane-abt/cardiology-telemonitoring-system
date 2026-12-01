import React, { useState } from 'react';
import { 
  HeartPulse, 
  Droplets, 
  ShieldAlert, 
  Bell, 
  Sliders, 
  ChevronDown, 
  ChevronUp, 
  Radio, 
  Activity,
  Flame,
  AlertTriangle,
  Settings
} from 'lucide-react';
import type { VitalSigns, PatientProfile } from '../../../types/medical';
import { Heart3DCanvas } from '../Heart3DCanvas';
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
  openPatientSettings?: () => void;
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
  onTriggerEmergencyAlert,
  openPatientSettings
}) => {
  const bpm = vitals.finger && vitals.bpm > 0 ? vitals.bpm : 0;
  const spo2 = vitals.finger && typeof vitals.spo2 === 'number' && vitals.spo2 > 0 ? vitals.spo2 : 0;
  const motion = vitals.motion;
  const isFall = vitals.fallAlert || vitals.status === 'CHUTE_DETECTEE' || motion >= 2.5 || isAlarmActive;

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
            Télésurveillance ambulatoire haute fidélité via MAX30102 (PPG / SpO2) et MPU6050 (Choc / Chute).
          </p>
        </div>

        {/* Patient Identity Pill (Clickable to edit patient info) */}
        <button
          type="button"
          onClick={() => {
            medicalAudio.playUiClick();
            openPatientSettings?.();
          }}
          title="Modifier les informations du patient"
          className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-indigo-500/60 hover:bg-slate-800/90 text-xs text-slate-300 w-fit transition cursor-pointer group"
        >
          <span className="font-bold text-white">{patient.prenom} {patient.nom}</span>
          <span className="text-slate-500">•</span>
          <span>{patient.age} ans</span>
          {patient.isPregnant && (
            <>
              <span className="text-slate-500">•</span>
              <span className="text-pink-400 font-bold">{patient.semainesAmenorrhee ?? 26} SA</span>
            </>
          )}
          <span className="text-slate-500">•</span>
          <span className="text-rose-400 font-bold">{patient.groupeSanguin}</span>
          <Settings className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-400 ml-1 transition" />
        </button>
      </div>
      
      {/* 4 Core Hero Vitals Cards: Item 1 to Item 4 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        
        {/* Item 1: FRÉQUENCE CARDIAQUE (BPM) */}
        <div 
          onMouseEnter={() => medicalAudio.playUiClick()}
          className="bg-[#070b16]/95 border border-emerald-500/30 hover:border-emerald-500/60 rounded-3xl p-6 shadow-2xl transition-all duration-300 relative overflow-hidden group hover:-translate-y-0.5 flex flex-col justify-between"
        >
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-emerald-500 to-teal-400 opacity-80" />
          
          <div>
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
                  {vitals.finger && bpm > 0 ? bpm : '--'}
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
          </div>

          <div className="text-[11px] text-slate-400 flex justify-between border-t border-slate-800/80 pt-3">
            <span>Cible : 60-100 BPM</span>
            <span className={`font-bold flex items-center gap-1 ${
              !vitals.finger 
                ? 'text-slate-500' 
                : bpm <= 0
                ? 'text-cyan-400 animate-pulse'
                : bpm > 100 
                ? 'text-rose-400' 
                : bpm < 60 
                ? 'text-amber-400' 
                : 'text-emerald-400'
            }`}>
              {bpm > 100 && <Flame className="w-3.5 h-3.5" />}
              {!vitals.finger 
                ? 'En attente doigt' 
                : bpm <= 0
                ? 'Calibration PPG...'
                : bpm > 100 
                ? 'Tachycardie' 
                : bpm < 60 
                ? 'Bradycardie' 
                : 'Rythme Sinusal'}
            </span>
          </div>
        </div>

        {/* Item 2: SATURATION EN OXYGÈNE (SpO2) */}
        <div 
          onMouseEnter={() => medicalAudio.playUiClick()}
          className="bg-[#070b16]/95 border border-sky-500/30 hover:border-sky-500/60 rounded-3xl p-6 shadow-2xl transition-all duration-300 relative overflow-hidden group hover:-translate-y-0.5 flex flex-col justify-between"
        >
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-sky-500 to-blue-400 opacity-80" />
          
          <div>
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
                  {vitals.finger && spo2 > 0 ? spo2 : '--'}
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
          </div>

          <div className="text-[11px] text-slate-400 flex justify-between border-t border-slate-800/80 pt-3">
            <span>Cible : &ge; 95 %</span>
            <span className={`font-bold ${
              !vitals.finger 
                ? 'text-slate-500' 
                : spo2 <= 0
                ? 'text-cyan-400 animate-pulse'
                : spo2 < 90 
                ? 'text-rose-400 font-extrabold animate-pulse' 
                : spo2 < 95 
                ? 'text-amber-400' 
                : 'text-sky-400'
            }`}>
              {!vitals.finger 
                ? 'En attente doigt' 
                : spo2 <= 0
                ? 'Calibration SpO2...'
                : spo2 < 90 
                ? 'Hypoxie Sévère' 
                : spo2 < 95 
                ? 'Hypoxémie Modérée' 
                : 'Saturation Optimale'}
            </span>
          </div>
        </div>

        {/* Item 3: ACCÉLÉROMÈTRE / CHOC */}
        <div 
          onMouseEnter={() => medicalAudio.playUiClick()}
          className={`bg-[#070b16]/95 border rounded-3xl p-6 shadow-2xl transition-all duration-300 relative overflow-hidden group hover:-translate-y-0.5 flex flex-col justify-between ${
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
          
          <div>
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
          </div>

          <div className="text-[11px] text-slate-400 flex justify-between border-t border-slate-800/80 pt-3">
            <span>Seuil Choc : &gt; 2.50 g</span>
            <span className={`font-bold ${isFall ? 'text-rose-400 font-black animate-pulse' : 'text-amber-400'}`}>
              {isFall ? 'ALERTE CHUTE ACTIVE' : 'Posture Stable (1.00g)'}
            </span>
          </div>
        </div>

        {/* Item 4: TEST ALERTE CARD */}
        <div 
          onMouseEnter={() => medicalAudio.playUiClick()}
          className={`bg-[#070b16]/95 border rounded-3xl p-6 shadow-2xl transition-all duration-300 relative overflow-hidden group hover:-translate-y-0.5 flex flex-col justify-between ${
            isAlarmActive || isFall
              ? 'border-rose-500 animate-pulse bg-rose-950/50 shadow-rose-950/80' 
              : 'border-rose-500/30 hover:border-rose-500/60'
          }`}
        >
          <div className={`absolute top-0 left-0 right-0 h-1.5 ${
            isAlarmActive || isFall ? 'bg-rose-500 animate-pulse' : 'bg-gradient-to-r from-rose-500 to-pink-500 opacity-80'
          }`} />
          
          <div>
            <div className="flex items-center justify-between text-xs mb-3">
              <div className="flex items-center space-x-2 text-rose-400 font-bold">
                <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30">
                  <Bell className="w-5 h-5 text-rose-400 animate-bounce" />
                </div>
                <span className="tracking-wider">TEST ALERTE</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded bg-rose-950/80 border border-rose-500/40 text-rose-300 font-bold">
                SAMU 141
              </span>
            </div>

            <div className="my-4">
              <button
                onClick={() => {
                  medicalAudio.playUiClick();
                  onTriggerEmergencyAlert('Déclenchement manuel du Test Alerte');
                }}
                className={`w-full py-3.5 px-4 rounded-2xl text-xs font-black uppercase tracking-wider transition-all duration-200 cursor-pointer shadow-lg flex items-center justify-center space-x-2 active:scale-95 ${
                  isAlarmActive || isFall
                    ? 'bg-rose-600 text-white animate-bounce shadow-rose-600/50' 
                    : 'bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/60 text-rose-300 hover:text-white hover:border-rose-400 shadow-rose-950/50'
                }`}
              >
                <Bell className="w-4 h-4 animate-bounce" />
                <span>{isAlarmActive || isFall ? 'ALARME EN COURS !' : 'TESTER ALERTE'}</span>
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-400 flex justify-between border-t border-slate-800/80 pt-3">
            <span>Délai SAMU : 15s</span>
            <span className={`font-bold flex items-center gap-1 ${
              isAlarmActive || isFall ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
            }`}>
              {isAlarmActive || isFall ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>URGENCE DÉCLENCHÉE</span>
                </>
              ) : (
                <span>Veille Armée</span>
              )}
            </span>
          </div>
        </div>

      </div>

      {/* Item 5: THE HEART (3D Anatomical Heart Canvas) */}
      <div className="bg-[#050811] border border-slate-800/90 rounded-3xl p-6 shadow-2xl relative overflow-hidden">
        
        {/* Card Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 text-xs">
          <div className="flex items-center gap-2.5 text-white font-bold">
            <HeartPulse className="w-4 h-4 text-rose-500 animate-pulse" />
            <span className="tracking-wide">ITEM 5 : ANATOMIE CARDIAQUE 3D &bull; BATTEMENTS SYNCHRONISÉS</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-emerald-400 bg-emerald-950/80 px-2.5 py-0.5 rounded-lg border border-emerald-500/40 font-mono font-bold">
              {vitals.finger ? `${bpm} BPM LIVE` : 'EN ATTENTE CAPTEUR'}
            </span>
          </div>
        </div>

        {/* 3D Heart Canvas Stage */}
        <div className="relative w-full h-[400px] sm:h-[480px] my-3 flex items-center justify-center rounded-2xl overflow-hidden bg-black/40 border border-slate-900/90">
          {/* Subtle Grid overlay */}
          <div className="absolute inset-0 bg-[radial-gradient(#10b981_1px,transparent_1px)] [background-size:24px_24px] opacity-10 pointer-events-none rounded-2xl" />
          
          <div className="w-full h-full relative z-10 select-none">
            <Heart3DCanvas 
              vitals={vitals} 
              isAlarmActive={isAlarmActive} 
              currentStyle="ICU_OBSIDIAN" 
              hideOverlayCards={true}
            />
          </div>

          {/* SVG Clinical Caliper Leader Lines & Arrow Pointers */}
          <svg 
            className="absolute inset-0 w-full h-full pointer-events-none z-20 overflow-visible"
            viewBox="0 0 1000 500"
            preserveAspectRatio="none"
          >
            <defs>
              {/* Glowing Arrowheads */}
              <marker id="arrow-emerald" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#10b981" />
              </marker>
              <marker id="arrow-cyan" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#06b6d4" />
              </marker>
              <marker id="arrow-sky" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#38bdf8" />
              </marker>
              <marker id="arrow-rose" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#f43f5e" />
              </marker>
            </defs>

            {/* 1. Caliper Top-Left: CROSSE AORTIQUE with Arrow */}
            <g>
              <polyline 
                points="25,45 380,45 480,190" 
                fill="none" 
                stroke="#10b981" 
                strokeWidth="2" 
                strokeDasharray="4 3"
              />
              <circle cx="25" cy="45" r="3.5" fill="#10b981" />
              {/* Prominent Glowing Arrowhead */}
              <polygon points="480,190 462,176 474,168" fill="#10b981" />
              <circle cx="480" cy="190" r="10" fill="none" stroke="#10b981" strokeWidth="1.5" opacity="0.6" className="animate-ping" />
              <circle cx="480" cy="190" r="4.5" fill="#050811" stroke="#10b981" strokeWidth="2" />
              <text x="180" y="36" fill="#10b981" fontSize="11" fontFamily="monospace" fontWeight="bold" letterSpacing="0.05em">
                ➔ FLÈCHE : CROSSE AORTIQUE (Éjection Systolique)
              </text>
            </g>

            {/* 2. Caliper Top-Right: TRONC PULMONAIRE with Arrow */}
            <g>
              <polyline 
                points="975,45 620,45 540,210" 
                fill="none" 
                stroke="#06b6d4" 
                strokeWidth="2" 
                strokeDasharray="4 3"
              />
              <circle cx="975" cy="45" r="3.5" fill="#06b6d4" />
              {/* Prominent Glowing Arrowhead */}
              <polygon points="540,210 558,196 546,188" fill="#06b6d4" />
              <circle cx="540" cy="210" r="10" fill="none" stroke="#06b6d4" strokeWidth="1.5" opacity="0.6" className="animate-ping" />
              <circle cx="540" cy="210" r="4.5" fill="#050811" stroke="#06b6d4" strokeWidth="2" />
              <text x="820" y="36" fill="#06b6d4" fontSize="11" fontFamily="monospace" fontWeight="bold" textAnchor="end" letterSpacing="0.05em">
                TRONC PULMONAIRE (Hématose) : FLÈCHE ➔
              </text>
            </g>

            {/* 3. Caliper Bottom-Left: VENTRICULE GAUCHE with Arrow */}
            <g>
              <polyline 
                points="25,450 380,450 465,330" 
                fill="none" 
                stroke="#38bdf8" 
                strokeWidth="2" 
                strokeDasharray="4 3"
              />
              <circle cx="25" cy="450" r="3.5" fill="#38bdf8" />
              {/* Prominent Glowing Arrowhead */}
              <polygon points="465,330 450,344 458,352" fill="#38bdf8" />
              <circle cx="465" cy="330" r="10" fill="none" stroke="#38bdf8" strokeWidth="1.5" opacity="0.6" className="animate-ping" />
              <circle cx="465" cy="330" r="4.5" fill="#050811" stroke="#38bdf8" strokeWidth="2" />
              <text x="180" y="438" fill="#38bdf8" fontSize="11" fontFamily="monospace" fontWeight="bold" letterSpacing="0.05em">
                ➔ FLÈCHE : VENTRICULE GAUCHE (Myocarde Pompe)
              </text>
            </g>

            {/* 4. Caliper Bottom-Right: APEX CARDIAQUE with Arrow */}
            <g>
              <polyline 
                points="975,450 620,450 545,370" 
                fill="none" 
                stroke="#f43f5e" 
                strokeWidth="2" 
                strokeDasharray="4 3"
              />
              <circle cx="975" cy="450" r="3.5" fill="#f43f5e" />
              {/* Prominent Glowing Arrowhead */}
              <polygon points="545,370 560,356 552,348" fill="#f43f5e" />
              <circle cx="545" cy="370" r="10" fill="none" stroke="#f43f5e" strokeWidth="1.5" opacity="0.6" className="animate-ping" />
              <circle cx="545" cy="370" r="4.5" fill="#050811" stroke="#f43f5e" strokeWidth="2" />
              <text x="820" y="438" fill="#f43f5e" fontSize="11" fontFamily="monospace" fontWeight="bold" textAnchor="end" letterSpacing="0.05em">
                APEX CARDIAQUE (Pointe du Cœur) : FLÈCHE ➔
              </text>
            </g>
          </svg>

          {/* Caliper Badge 1: Top-Left */}
          <div className="absolute top-3 left-3 z-30 pointer-events-auto bg-[#070d1e]/95 border border-emerald-500/60 rounded-xl px-3.5 py-2 shadow-2xl font-mono text-left backdrop-blur-md">
            <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-bold tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              <span>➔ CROSSE AORTIQUE</span>
            </div>
            <div className="text-sm font-black text-white">118 / 76 <span className="text-[9px] text-slate-400 font-normal">mmHg</span></div>
            <div className="text-[9px] text-emerald-400/80">Éjection systolique aorte</div>
          </div>

          {/* Caliper Badge 2: Top-Right */}
          <div className="absolute top-3 right-3 z-30 pointer-events-auto bg-[#070d1e]/95 border border-cyan-500/60 rounded-xl px-3.5 py-2 shadow-2xl font-mono text-right backdrop-blur-md">
            <div className="flex items-center justify-end gap-1.5 text-[10px] text-cyan-400 font-bold tracking-wider">
              <span>TRONC PULMONAIRE ➔</span>
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
            </div>
            <div className="text-sm font-black text-white">15 <span className="text-[9px] text-slate-400 font-normal">mmHg (PAP)</span></div>
            <div className="text-[9px] text-cyan-400/80">Circulation hématose poumons</div>
          </div>

          {/* Caliper Badge 3: Bottom-Left */}
          <div className="absolute bottom-3 left-3 z-30 pointer-events-auto bg-[#070d1e]/95 border border-sky-500/60 rounded-xl px-3.5 py-2 shadow-2xl font-mono text-left backdrop-blur-md">
            <div className="flex items-center gap-1.5 text-[10px] text-sky-400 font-bold tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-ping" />
              <span>➔ VENTRICULE GAUCHE</span>
            </div>
            <div className="text-sm font-black text-white">FE: 65% <span className="text-[9px] text-slate-400 font-normal">NORM</span></div>
            <div className="text-[9px] text-sky-400/80">Chambre de pompage principale</div>
          </div>

          {/* Caliper Badge 4: Bottom-Right */}
          <div className="absolute bottom-3 right-3 z-30 pointer-events-auto bg-[#070d1e]/95 border border-rose-500/60 rounded-xl px-3.5 py-2 shadow-2xl font-mono text-right backdrop-blur-md">
            <div className="flex items-center justify-end gap-1.5 text-[10px] text-rose-400 font-bold tracking-wider">
              <span>APEX CARDIAQUE ➔</span>
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping" />
            </div>
            <div className="text-sm font-black text-white">{vitals.finger ? `${bpm} BPM LIVE` : '-- EN ATTENTE'}</div>
            <div className="text-[9px] text-rose-400/80">Pointe du cœur & foyer mitral</div>
          </div>
        </div>

        {/* Footer info */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pt-3 border-t border-slate-800/80 text-[11px] text-slate-400 gap-2">
          <span className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Animation systolique / diastolique asservie en temps réel sur le flux PPG MAX30102</span>
          </span>
          <span className="text-slate-500 font-mono">
            Modèle 3D interactif : pivotez à la souris pour observer la morphologie
          </span>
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
