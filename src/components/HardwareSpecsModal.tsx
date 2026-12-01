import React, { useState } from 'react';
import { Cpu, AlertTriangle, Layers, Zap, Code2, Usb, Copy, Check, Radio, Terminal, Info } from 'lucide-react';
import { telemetryService } from '../services/telemetryService';
import { medicalAudio } from '../utils/audio';

interface HardwareSpecsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ARDUINO_SOURCE_CODE = `/*
 * =========================================================================================
 *   CardioPulse-ESP32 : Système Embarqué de Télésurveillance Cardiologique & Obstétricale
 * =========================================================================================
 *   Architecture Matérielle (Compatible MAX30105 + Adafruit_MPU6050 + Adafruit_SSD1306) :
 *     - Microcontrôleur : ESP32 DevKit V1 / V4
 *     - Capteur PPG     : MAX30102 (I2C 0x57) - Alimentation STRICTEMENT en 3.3V
 *     - IMU Biologique  : MPU6050 (I2C 0x68) - Accéléromètre & Détection de Chute (> 2.5g)
 *     - Écran Local     : OLED SSD1306 0.96" 128x64 (I2C 0x3C)
 *     - Bus I2C         : GPIO 21 (SDA) • GPIO 22 (SCL)
 * =========================================================================================
 */

#include <Wire.h>
#include <math.h>

#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>

#include "MAX30105.h"
#include "spo2_algorithm.h"

#define SDA_PIN 21
#define SCL_PIN 22

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_ADDR 0x3C

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);

MAX30105 max30102;
Adafruit_MPU6050 mpu;

bool oledOK = false;
bool maxOK = false;
bool mpuOK = false;

#define BUFFER_SIZE 100
#define CALC_EVERY_N_SAMPLES 25

uint32_t irBuffer[BUFFER_SIZE];
uint32_t redBuffer[BUFFER_SIZE];

int bufferIndex = 0;
int samplesSinceCalc = 0;
bool bufferFull = false;

int32_t spo2 = 0;
int8_t validSPO2 = 0;

int32_t heartRate = 0;
int8_t validHeartRate = 0;

float bpm = 0;
float oxygen = 0;

uint32_t irValue = 0;
bool fingerDetected = false;

float ax = 0, ay = 0, az = 0;
float gx = 0, gy = 0, gz = 0;
float angleX = 0, angleY = 0, temperature = 0;
float motionG = 1.0f;

#define FALL_IMPACT_G 2.5f
#define FALL_ALERT_MS 10000
bool fallDetected = false;
unsigned long fallAlertTime = 0;

unsigned long lastOLED = 0;
unsigned long lastMPU = 0;
unsigned long lastSerial = 0;

const unsigned long OLED_INTERVAL = 250;
const unsigned long MPU_INTERVAL = 50;
const unsigned long SERIAL_INTERVAL = 250;

void setup() {
  Serial.begin(115200);
  delay(1000);

  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(100000);

  oledOK = display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR);
  if (oledOK) {
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(0, 0);
    display.println("HEALTH MONITOR");
    display.println("Initializing...");
    display.display();
    Serial.println("OLED: OK");
  } else {
    Serial.println("OLED: ERROR");
  }

  mpuOK = mpu.begin(0x68, &Wire);
  if (mpuOK) {
    mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
    mpu.setGyroRange(MPU6050_RANGE_500_DEG);
    mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);
    Serial.println("MPU6050: OK");
  } else {
    Serial.println("MPU6050: ERROR");
  }

  maxOK = max30102.begin(Wire, I2C_SPEED_STANDARD);
  if (maxOK) {
    max30102.setup(60, 4, 2, 100, 411, 4096);
    max30102.setPulseAmplitudeRed(0x2A);
    max30102.setPulseAmplitudeIR(0x2A);
    max30102.setPulseAmplitudeGreen(0);
    Serial.println("MAX30102: OK");
  } else {
    Serial.println("MAX30102: ERROR");
  }

  Serial.println("SYSTEM INITIALIZED");
  delay(500);
}

void readMAX30102() {
  if (!maxOK) return;
  max30102.check();

  while (max30102.available()) {
    uint32_t redVal = max30102.getRed();
    uint32_t irVal = max30102.getIR();
    max30102.nextSample();

    irValue = irVal;
    bool nowFinger = (irValue > 50000);

    if (!nowFinger) {
      fingerDetected = false;
      bpm = 0;
      oxygen = 0;
      bufferIndex = 0;
      samplesSinceCalc = 0;
      bufferFull = false;
      continue;
    }

    fingerDetected = true;
    redBuffer[bufferIndex] = redVal;
    irBuffer[bufferIndex] = irVal;
    bufferIndex++;
    samplesSinceCalc++;

    if (bufferIndex >= BUFFER_SIZE) {
      bufferIndex = 0;
      bufferFull = true;
    }

    if (bufferFull && samplesSinceCalc >= CALC_EVERY_N_SAMPLES) {
      samplesSinceCalc = 0;
      uint32_t orderedIR[BUFFER_SIZE];
      uint32_t orderedRed[BUFFER_SIZE];

      for (int i = 0; i < BUFFER_SIZE; i++) {
        int index = (bufferIndex + i) % BUFFER_SIZE;
        orderedIR[i] = irBuffer[index];
        orderedRed[i] = redBuffer[index];
      }

      maxim_heart_rate_and_oxygen_saturation(
        orderedIR, BUFFER_SIZE, orderedRed,
        &spo2, &validSPO2, &heartRate, &validHeartRate
      );

      if (validHeartRate && heartRate >= 40 && heartRate <= 200) bpm = heartRate;
      if (validSPO2 && spo2 >= 70 && spo2 <= 100) oxygen = spo2;
    }
  }
}

void readMPU6050() {
  if (!mpuOK) return;
  sensors_event_t a, g, temp;
  mpu.getEvent(&a, &g, &temp);

  ax = a.acceleration.x;
  ay = a.acceleration.y;
  az = a.acceleration.z;
  gx = g.gyro.x;
  gy = g.gyro.y;
  gz = g.gyro.z;
  temperature = temp.temperature;

  angleX = atan2(ay, az) * 180.0 / PI;
  angleY = atan2(-ax, sqrt(ay * ay + az * az)) * 180.0 / PI;
  motionG = sqrt(ax * ax + ay * ay + az * az) / 9.80665f;

  if (motionG >= FALL_IMPACT_G) {
    fallDetected = true;
    fallAlertTime = millis();
  } else if (fallDetected && (millis() - fallAlertTime >= FALL_ALERT_MS)) {
    fallDetected = false;
  }
}

void updateOLED() {
  if (!oledOK) return;
  display.clearDisplay();

  if (fallDetected) {
    static bool blink = false;
    blink = !blink;
    display.fillRect(0, 0, 128, 64, blink ? SSD1306_WHITE : SSD1306_BLACK);
    display.setTextColor(blink ? SSD1306_BLACK : SSD1306_WHITE);
    display.setTextSize(3);
    display.setCursor(10, 8);
    display.print("CHUTE!");
    display.setTextSize(1);
    display.setCursor(10, 42);
    display.print("Impact: ");
    display.print(motionG, 2);
    display.print(" g");
    display.display();
    display.setTextColor(SSD1306_WHITE);
    return;
  }

  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.println("HEALTH MONITOR");
  display.drawLine(0, 10, 127, 10, SSD1306_WHITE);

  display.setCursor(0, 13);
  display.print("BPM: ");
  if (fingerDetected && bpm > 0) display.print(bpm, 0); else display.print("--");
  display.print(" SpO2: ");
  if (fingerDetected && oxygen > 0) display.print(oxygen, 0); else display.print("--");
  display.println("%");
  display.drawLine(0, 25, 127, 25, SSD1306_WHITE);

  display.setCursor(0, 29);
  display.print("G:"); display.print(motionG, 2);
  display.print(" T:"); display.print(temperature, 1);
  display.setCursor(0, 39);
  display.print("AX:"); display.print(ax, 1);
  display.print(" AY:"); display.print(ay, 1);
  display.setCursor(0, 50);
  display.print("Angle X:"); display.print(angleX, 0);
  display.print(" Y:"); display.print(angleY, 0);
  display.display();
}

void printSerial() {
  Serial.print("{\\"bpm\\":"); Serial.print(fingerDetected ? (int)bpm : 0);
  Serial.print(",\\"spo2\\":"); Serial.print(fingerDetected ? (int)oxygen : 0);
  Serial.print(",\\"motion\\":"); Serial.print(motionG, 2);
  Serial.print(",\\"finger\\":"); Serial.print(fingerDetected ? "true" : "false");
  Serial.print(",\\"fall\\":"); Serial.print(fallDetected ? "true" : "false");
  Serial.print(",\\"temp\\":"); Serial.print(temperature, 1);
  Serial.println("}");
}

void loop() {
  readMAX30102();

  if (millis() - lastMPU >= MPU_INTERVAL) {
    lastMPU = millis();
    readMPU6050();
  }

  if (millis() - lastOLED >= OLED_INTERVAL) {
    lastOLED = millis();
    updateOLED();
  }

  if (millis() - lastSerial >= SERIAL_INTERVAL) {
    lastSerial = millis();
    printSerial();
  }
}`;

const SNIPPET_TELEMETRY = `// --- TÉLÉMÉTRIE WEB SÉRIE (OPTIONNEL : LE SITE LIT AUSSI VOTRE FORMAT ACTUEL) ---
Serial.print("{\\"bpm\\":"); Serial.print(fingerDetected ? (int)bpm : 0);
Serial.print(",\\"spo2\\":"); Serial.print(fingerDetected ? (int)oxygen : 0);
Serial.print(",\\"motion\\":"); Serial.print(sqrt(ax*ax + ay*ay + az*az) / 9.80665f, 2);
Serial.print(",\\"finger\\":"); Serial.print(fingerDetected ? "true" : "false");
Serial.print(",\\"fall\\":"); Serial.print((sqrt(ax*ax + ay*ay + az*az) / 9.80665f) >= 2.5f ? "true" : "false");
Serial.println("}");`;

export const HardwareSpecsModal: React.FC<HardwareSpecsModalProps> = ({ isOpen, onClose }) => {
  const [modalTab, setModalTab] = useState<'SCHEMATIC' | 'ARDUINO_CODE' | 'USB_CONNECT'>('SCHEMATIC');
  const [selectedComp, setSelectedComp] = useState<string>('MAX30102');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connMessage, setConnMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopyCode = () => {
    medicalAudio.playUiClick();
    navigator.clipboard.writeText(ARDUINO_SOURCE_CODE);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleCopySnippet = () => {
    medicalAudio.playUiClick();
    navigator.clipboard.writeText(SNIPPET_TELEMETRY);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 2500);
  };

  const handleConnectUsb = async () => {
    medicalAudio.playUiClick();
    setIsConnecting(true);
    setConnMessage(null);
    const success = await telemetryService.connectSerial(115200);
    setIsConnecting(false);
    if (success) {
      setConnMessage('ESP32 connecté avec succès à 115200 bauds !');
    } else {
      setConnMessage('Connexion non établie (annulée ou port occupé).');
    }
  };

  const isConnected = telemetryService.getMode() === 'WEB_SERIAL' && telemetryService.getStatus() === 'CONNECTED';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
      <div className="bg-slate-950 border border-slate-800 rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 md:p-8 shadow-2xl relative flex flex-col justify-between">
        
        <div>
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-slate-800">
            <div className="flex items-center space-x-3">
              <div className="p-3 rounded-2xl bg-gradient-to-tr from-indigo-500/20 to-purple-500/20 border border-indigo-500/30 text-indigo-400">
                <Cpu className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[10px] font-mono uppercase text-indigo-400 font-bold tracking-widest">
                  Hub Embarqué & Passerelle Télémétrique ESP32
                </span>
                <h2 className="text-xl font-extrabold text-white tracking-tight">
                  Intégration Matérielle & Code Arduino Prêt à Flasher
                </h2>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer text-sm font-bold transition hover:bg-slate-800"
            >
              ✕
            </button>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center space-x-2 mt-5 border-b border-slate-800 pb-3">
            <button
              onClick={() => { medicalAudio.playUiClick(); setModalTab('SCHEMATIC'); }}
              className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                modalTab === 'SCHEMATIC'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-950'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span>Schéma Électronique & BOM</span>
            </button>

            <button
              onClick={() => { medicalAudio.playUiClick(); setModalTab('ARDUINO_CODE'); }}
              className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                modalTab === 'ARDUINO_CODE'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-950'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              <Code2 className="w-4 h-4 text-emerald-400" />
              <span>Code Arduino (.ino) Prêt</span>
            </button>

            <button
              onClick={() => { medicalAudio.playUiClick(); setModalTab('USB_CONNECT'); }}
              className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                modalTab === 'USB_CONNECT'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-950'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              <Usb className="w-4 h-4 text-cyan-400" />
              <span>Connexion Directe Web Serial</span>
            </button>
          </div>

          {/* TAB 1: SCHEMATIC & WARNINGS */}
          {modalTab === 'SCHEMATIC' && (
            <div className="mt-6 space-y-6 text-xs text-slate-300">
              {/* Critical Warnings */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-rose-950/40 to-slate-900 border-2 border-rose-500/50 text-rose-200 space-y-2.5 shadow-xl">
                <div className="flex items-center space-x-2 font-bold text-rose-400 text-sm">
                  <AlertTriangle className="w-5 h-5 shrink-0 animate-bounce" />
                  <span>Consignes Impératives du Guide de Faculté de Médecine</span>
                </div>
                <ul className="space-y-2 list-disc list-inside text-rose-300/90 leading-relaxed text-[11px]">
                  <li>
                    <strong>Alimentation MAX30102 STRICTEMENT en 3.3V :</strong> Ne JAMAIS connecter le module MAX30102 à la broche 5V sous peine de destruction irréversible des LED émettrices.
                  </li>
                  <li>
                    <strong>Calibrage Préalable du MT3608 au Multimètre :</strong> Avant de brancher la sortie du Step-Up MT3608 sur la broche VIN de l'ESP32, visser le potentiomètre en laiton pour régler la tension à <strong>exactement 5.0V</strong>.
                  </li>
                  <li>
                    <strong>Isolation de l'Alimentation USB :</strong> Mettre l'interrupteur batterie physique sur <strong>OFF</strong> lors du téléversement du code Arduino via le câble USB.
                  </li>
                </ul>
              </div>

              {/* Interactive Circuit Nodes */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono flex items-center space-x-2">
                    <Zap className="w-4 h-4 text-amber-400" />
                    <span>Schéma Fonctionnel & Bus I2C Mutualisé</span>
                  </h3>
                  <span className="text-[10px] font-mono text-slate-400">Cliquez sur un module pour inspecter</span>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono">
                  <div 
                    onClick={() => setSelectedComp('ESP32')}
                    className={`p-3 rounded-xl border transition cursor-pointer ${
                      selectedComp === 'ESP32' ? 'bg-indigo-950/60 border-indigo-500 text-indigo-300 shadow-lg' : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-[10px] text-indigo-400 font-bold block">CPU MAÎTRE</span>
                    <strong className="text-white text-xs block mt-1">ESP32 DevKit V4</strong>
                    <span className="text-[10px] text-slate-400 mt-1 block">GPIO 21 (SDA) • GPIO 22 (SCL)</span>
                  </div>

                  <div 
                    onClick={() => setSelectedComp('MAX30102')}
                    className={`p-3 rounded-xl border transition cursor-pointer ${
                      selectedComp === 'MAX30102' ? 'bg-rose-950/60 border-rose-500 text-rose-300 shadow-lg' : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-[10px] text-rose-400 font-bold block">I2C: 0x57 • 3.3V STRICT</span>
                    <strong className="text-white text-xs block mt-1">MAX30102 (PPG)</strong>
                    <span className="text-[10px] text-slate-400 mt-1 block">LED IR 880nm / Rouge 660nm</span>
                  </div>

                  <div 
                    onClick={() => setSelectedComp('MPU6050')}
                    className={`p-3 rounded-xl border transition cursor-pointer ${
                      selectedComp === 'MPU6050' ? 'bg-cyan-950/60 border-cyan-500 text-cyan-300 shadow-lg' : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-[10px] text-cyan-400 font-bold block">I2C: 0x68 • 3.3V/5V</span>
                    <strong className="text-white text-xs block mt-1">MPU6050 (GY-521)</strong>
                    <span className="text-[10px] text-slate-400 mt-1 block">Inclinomètre & Chute &gt; 2.5g</span>
                  </div>

                  <div 
                    onClick={() => setSelectedComp('MT3608')}
                    className={`p-3 rounded-xl border transition cursor-pointer ${
                      selectedComp === 'MT3608' ? 'bg-amber-950/60 border-amber-500 text-amber-300 shadow-lg' : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-[10px] text-amber-400 font-bold block">STEP-UP 3.7V $\rightarrow$ 5.0V</span>
                    <strong className="text-white text-xs block mt-1">MT3608 Boost</strong>
                    <span className="text-[10px] text-slate-400 mt-1 block">Sortie VIN: 5.00V Régulé</span>
                  </div>
                </div>
              </div>

              {/* BOM Table */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono flex items-center space-x-1.5">
                  <Layers className="w-4 h-4 text-indigo-400" />
                  <span>Nomenclature des Composants (BOM)</span>
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="p-3">Composant</th>
                        <th className="p-3">Rôle Médical / Fonction</th>
                        <th className="p-3">Bus / Pinout</th>
                        <th className="p-3">Alimentation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 bg-slate-950/60">
                      <tr className="hover:bg-slate-900/50">
                        <td className="p-3 font-bold text-white">ESP32 DevKit V4</td>
                        <td className="p-3 text-slate-300">Microcontrôleur central, série UART 115200 bauds</td>
                        <td className="p-3 text-indigo-400">GPIO 21 (SDA) • GPIO 22 (SCL)</td>
                        <td className="p-3 text-emerald-400 font-bold">5.0V sur VIN</td>
                      </tr>
                      <tr className="hover:bg-slate-900/50">
                        <td className="p-3 font-bold text-white">MAX30102</td>
                        <td className="p-3 text-slate-300">Oxymétrie de pouls & onde PPG dicrote</td>
                        <td className="p-3 text-indigo-400">I2C (0x57)</td>
                        <td className="p-3 text-rose-400 font-extrabold">3.3V STRICT</td>
                      </tr>
                      <tr className="hover:bg-slate-900/50">
                        <td className="p-3 font-bold text-white">MPU6050 (GY-521)</td>
                        <td className="p-3 text-slate-300">Accéléromètre 6-DOF : Cycles respiratoires & Chute &gt; 2.5g</td>
                        <td className="p-3 text-indigo-400">I2C (0x68)</td>
                        <td className="p-3 text-emerald-400">3.3V / 5V</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ARDUINO CODE */}
          {modalTab === 'ARDUINO_CODE' && (
            <div className="mt-6 space-y-5">
              {/* Highlighted Solution for Existing Code */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-950/40 via-indigo-950/30 to-slate-900 border-2 border-cyan-500/40 text-slate-200 space-y-3 shadow-xl">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center space-x-2 text-cyan-400 font-bold text-xs uppercase tracking-wider font-mono">
                    <Zap className="w-4 h-4 text-cyan-400 animate-pulse" />
                    <span>Vous avez déjà un code fonctionnel sur votre écran OLED ?</span>
                  </div>
                  <button
                    onClick={handleCopySnippet}
                    className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs transition cursor-pointer shadow-md shadow-cyan-950"
                  >
                    {copiedSnippet ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSnippet ? 'Snippet Copié !' : 'Copier les 8 Lignes Telemetry'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  <strong>Pas besoin de modifier vos capteurs ou votre écran !</strong> Votre ESP32 calcule déjà le pouls et la SpO2 mais les écrit uniquement sur l'OLED en I2C. Pour que les constantes s'affichent aussi en direct sur le site web, collez simplement ces 8 lignes à la fin de votre fonction <code className="text-cyan-300 font-mono">void loop()</code> :
                </p>
                <div className="bg-black/80 rounded-xl p-3 border border-cyan-500/30 font-mono text-[11px] text-cyan-300 overflow-x-auto">
                  <pre>{SNIPPET_TELEMETRY}</pre>
                </div>
                <p className="text-[10px] text-slate-400 italic">
                  * Compatible directement avec votre format Série actuel (<code>IR / Finger / BPM / SpO2 / ACC X Y Z</code>) sans modification, ou avec cette trame JSON pour un rafraîchissement instantané.
                </p>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                    <Terminal className="w-4 h-4 text-emerald-400" />
                    <span>Sketch Complet Arduino / ESP32</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Fichier complet disponible dans votre dépôt : <code className="text-indigo-400 font-mono">firmware/CardioPulse_ESP32_Updated.ino</code>
                  </p>
                </div>

                <button
                  onClick={handleCopyCode}
                  className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition cursor-pointer shadow-lg shadow-emerald-950"
                >
                  {copiedCode ? <Check className="w-4 h-4 text-white" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedCode ? 'Code Copié !' : 'Copier le Code C++'}</span>
                </button>
              </div>

              <div className="bg-black/90 border border-slate-800 rounded-2xl p-4 font-mono text-[11px] text-emerald-400 overflow-x-auto max-h-[340px] shadow-inner">
                <pre>{ARDUINO_SOURCE_CODE}</pre>
              </div>

              <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400 space-y-1">
                <strong className="text-slate-200">Bibliothèques Arduino requises :</strong>
                <div>1. <code>SparkFun MAX3010x Pulse and Proximity Sensor Library</code> (<code>MAX30105.h</code> &amp; <code>spo2_algorithm.h</code>)</div>
                <div>2. <code>Adafruit MPU6050</code> + <code>Adafruit Unified Sensor</code></div>
                <div>3. <code>Adafruit SSD1306</code> + <code>Adafruit GFX Library</code></div>
              </div>
            </div>
          )}

          {/* TAB 3: WEB SERIAL USB DIRECT CONNECTION */}
          {modalTab === 'USB_CONNECT' && (
            <div className="mt-6 space-y-6 text-xs text-slate-300">
              <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
                      <Usb className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white">Connexion USB Directe (Sans Backend Local)</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Le navigateur lit directement les trames JSON du port série via l'API Web Serial standard.
                      </p>
                    </div>
                  </div>

                  <span className={`px-3 py-1 rounded-full text-xs font-mono font-bold border ${
                    isConnected
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                      : 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                  }`}>
                    {isConnected ? 'ESP32 EN LIGNE' : 'SIMULATION ACTIVE'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-[11px]">
                  <div className="p-3 rounded-xl bg-black/60 border border-slate-800">
                    <span className="text-slate-500 block">VITESSE UART</span>
                    <strong className="text-white text-xs mt-0.5 block">115200 bauds</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-black/60 border border-slate-800">
                    <span className="text-slate-500 block">TRAMES REÇUES</span>
                    <strong className="text-cyan-400 text-xs mt-0.5 block">{telemetryService.getPacketsCount()} paquets</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-black/60 border border-slate-800">
                    <span className="text-slate-500 block">SUPPORT NAVIGATEUR</span>
                    <strong className="text-emerald-400 text-xs mt-0.5 block">
                      {telemetryService.isSerialSupported() ? 'Compatible (Chrome/Edge)' : 'Non supporté'}
                    </strong>
                  </div>
                </div>

                {connMessage && (
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 font-mono text-[11px]">
                    {connMessage}
                  </div>
                )}

                <div className="flex items-center space-x-3 pt-2">
                  {isConnected ? (
                    <button
                      onClick={async () => {
                        medicalAudio.playUiClick();
                        await telemetryService.disconnect();
                        setConnMessage('ESP32 déconnecté. Retour au simulateur.');
                      }}
                      className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer transition shadow-lg"
                    >
                      Déconnecter le Port Série
                    </button>
                  ) : (
                    <button
                      disabled={isConnecting}
                      onClick={handleConnectUsb}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-bold text-xs cursor-pointer transition shadow-lg shadow-cyan-950 flex items-center space-x-2"
                    >
                      <Radio className="w-4 h-4 animate-pulse" />
                      <span>{isConnecting ? 'Connexion en cours...' : 'Sélectionner le Port COM (ESP32)'}</span>
                    </button>
                  )}
                </div>

                {/* Practical Web Serial Troubleshooting Card */}
                <div className="mt-4 p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-[11px] leading-relaxed">
                  <div className="flex items-center gap-2 text-cyan-400 font-bold">
                    <Info className="w-4 h-4 shrink-0" />
                    <span>Pourquoi le bouton « Se connecter » reste grisé dans la fenêtre du navigateur ?</span>
                  </div>
                  <ul className="list-disc list-inside space-y-1.5 text-slate-300 pl-1">
                    <li>
                      <strong className="text-white">1. Cliquez sur la ligne du port dans la liste :</strong> Dans la fenêtre Chrome/Edge, le bouton « Se connecter » reste désactivé tant que vous n'avez pas cliqué directement sur le nom du port (ex: <em>CP2102</em> ou <em>USB-SERIAL CH340</em>) pour le sélectionner en bleu.
                    </li>
                    <li>
                      <strong className="text-white">2. Vérifiez le câble USB (Données vs Charge-seule) :</strong> Si la liste est complètement vide, votre câble micro-USB est souvent un câble de « charge seule » (2 fils sans broches de données D+/D-). Testez avec un autre câble USB certifié données (vous devez entendre le son de connexion Windows).
                    </li>
                    <li>
                      <strong className="text-white">3. Pilote USB-UART (CH340 ou CP2102) :</strong> Si le Gestionnaire de périphériques affiche <em>USB2.0-Serial</em> avec un triangle jaune ⚠️, installez le pilote officiel <strong>CH341SER</strong> ou <strong>CP210x</strong>.
                    </li>
                    <li>
                      <strong className="text-white">4. Fermez l'IDE Arduino / Moniteur Série :</strong> Sur Windows, un port COM ne peut être ouvert que par une seule application à la fois. Si le moniteur série d'Arduino ou PuTTY est ouvert, fermez-le.
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold uppercase tracking-wider cursor-pointer shadow-lg shadow-indigo-950 transition"
          >
            Fermer le Guide Matériel
          </button>
        </div>
      </div>
    </div>
  );
};
