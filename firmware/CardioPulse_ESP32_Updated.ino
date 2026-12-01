/*
 * =========================================================================================
 *   CardioPulse-ESP32 : Système Embarqué de Télésurveillance Cardiologique & Obstétricale
 * =========================================================================================
 *   Architecture Matérielle (Compatible MAX30105 + Adafruit_MPU6050 + Adafruit_SSD1306) :
 *     - Microcontrôleur : ESP32 DevKit V1 / V4
 *     - Capteur PPG     : MAX30102 (I2C 0x57) - Alimentation STRICTEMENT en 3.3V
 *     - IMU Biologique  : MPU6050 (I2C 0x68) - Accéléromètre & Détection de Chute (> 2.5g)
 *     - Écran Local     : OLED SSD1306 0.96" 128x64 (I2C 0x3C)
 *     - Bus I2C         : GPIO 21 (SDA) • GPIO 22 (SCL)
 *   Optimisations Appliquées :
 *     1. Calcul Maxim HeartRate/SpO2 toutes les 25 nouvelles mesures (~1s) sans bloquer le FIFO
 *     2. Détection doigt instantanée (IR > 50000) avec réinitialisation propre du buffer
 *     3. Conversion m/s² -> g (motionG = |a| / 9.80665) & détection de chute > 2.5g
 *     4. Trame JSON temps réel + bloc lisible Moniteur Série (115200 bauds)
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

// =================================
// ESP32 CONFIGURATION
// =================================
#define SDA_PIN 21
#define SCL_PIN 22

// =================================
// OLED CONFIGURATION
// =================================
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_ADDR 0x3C

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);

// =================================
// SENSORS
// =================================
MAX30105 max30102;
Adafruit_MPU6050 mpu;

bool oledOK = false;
bool maxOK = false;
bool mpuOK = false;

// =================================
// MAX30102 BUFFER
// =================================
#define BUFFER_SIZE 100
#define CALC_EVERY_N_SAMPLES 25  // Recalcule toutes les 25 mesures (~1s à 25Hz effectif)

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

// =================================
// MPU6050 & FALL DETECTION VARIABLES
// =================================
float ax = 0, ay = 0, az = 0;
float gx = 0, gy = 0, gz = 0;

float angleX = 0;
float angleY = 0;
float temperature = 0;
float motionG = 1.0f;

#define FALL_IMPACT_G 2.5f
#define FALL_ALERT_MS 10000
bool fallDetected = false;
unsigned long fallAlertTime = 0;

// =================================
// TIMERS
// =================================
unsigned long lastOLED = 0;
unsigned long lastMPU = 0;
unsigned long lastSerial = 0;

const unsigned long OLED_INTERVAL = 250;
const unsigned long MPU_INTERVAL = 50;
const unsigned long SERIAL_INTERVAL = 250;

// =================================
// SETUP
// =================================
void setup() {
  Serial.begin(115200);
  delay(1000);

  Serial.println();
  Serial.println("================================");
  Serial.println(" ESP32 HEALTH MONITOR");
  Serial.println(" MAX30102 + MPU6050 + OLED");
  Serial.println("================================");

  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(100000);

  // OLED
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

  // MPU6050
  mpuOK = mpu.begin(0x68, &Wire);
  if (mpuOK) {
    mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
    mpu.setGyroRange(MPU6050_RANGE_500_DEG);
    mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);
    Serial.println("MPU6050: OK");
  } else {
    Serial.println("MPU6050: ERROR");
  }

  // MAX30102
  maxOK = max30102.begin(Wire, I2C_SPEED_STANDARD);
  if (maxOK) {
    max30102.setup(
      60,    // LED brightness
      4,     // Sample average (100Hz / 4 = 25Hz FIFO output)
      2,     // Red + IR
      100,   // Sample rate
      411,   // Pulse width
      4096   // ADC range
    );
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

// =================================
// READ MAX30102
// =================================
void readMAX30102() {
  if (!maxOK) return;

  max30102.check();

  while (max30102.available()) {
    uint32_t redVal = max30102.getRed();
    uint32_t irVal = max30102.getIR();
    max30102.nextSample();

    irValue = irVal;
    bool nowFinger = (irValue > 50000);

    // Détection instantanée du retrait du doigt : reset propre du buffer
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

    // Ne lancer l'algorithme lourd qu'une fois le buffer plein et toutes les 25 mesures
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
        orderedIR,
        BUFFER_SIZE,
        orderedRed,
        &spo2,
        &validSPO2,
        &heartRate,
        &validHeartRate
      );

      if (validHeartRate && heartRate >= 40 && heartRate <= 200) {
        bpm = heartRate;
      }

      if (validSPO2 && spo2 >= 70 && spo2 <= 100) {
        oxygen = spo2;
      }
    }
  }
}

// =================================
// READ MPU6050
// =================================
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

  // Magnitude en g (Adafruit_MPU6050 retourne des m/s²)
  motionG = sqrt(ax * ax + ay * ay + az * az) / 9.80665f;

  if (motionG >= FALL_IMPACT_G) {
    fallDetected = true;
    fallAlertTime = millis();
  } else if (fallDetected && (millis() - fallAlertTime >= FALL_ALERT_MS)) {
    fallDetected = false;
  }
}

// =================================
// OLED DISPLAY
// =================================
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
  if (fingerDetected && bpm > 0) display.print(bpm, 0);
  else display.print("--");

  display.print(" SpO2: ");
  if (fingerDetected && oxygen > 0) display.print(oxygen, 0);
  else display.print("--");
  display.println("%");

  display.drawLine(0, 25, 127, 25, SSD1306_WHITE);

  display.setCursor(0, 29);
  display.print("G:");
  display.print(motionG, 2);
  display.print(" T:");
  display.print(temperature, 1);

  display.setCursor(0, 39);
  display.print("AX:");
  display.print(ax, 1);
  display.print(" AY:");
  display.print(ay, 1);

  display.setCursor(0, 50);
  display.print("Angle X:");
  display.print(angleX, 0);
  display.print(" Y:");
  display.print(angleY, 0);

  display.display();
}

// =================================
// SERIAL TELEMETRY (JSON + MONITOR)
// =================================
void printSerial() {
  // 1. Trame JSON directe pour le Dashboard Web Serial
  Serial.print("{\"bpm\":");
  Serial.print(fingerDetected ? (int)bpm : 0);
  Serial.print(",\"spo2\":");
  Serial.print(fingerDetected ? (int)oxygen : 0);
  Serial.print(",\"motion\":");
  Serial.print(motionG, 2);
  Serial.print(",\"finger\":");
  Serial.print(fingerDetected ? "true" : "false");
  Serial.print(",\"fall\":");
  Serial.print(fallDetected ? "true" : "false");
  Serial.print(",\"temp\":");
  Serial.print(temperature, 1);
  Serial.println("}");
}

// =================================
// MAIN LOOP
// =================================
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
}
