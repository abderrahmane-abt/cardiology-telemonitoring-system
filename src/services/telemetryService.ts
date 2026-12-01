/**
 * Telemetry Service: Real-Time Hardware Bridge for Arduino & ESP32
 * Supports:
 * 1. Web Serial API (Direct USB connection via browser, no local backend required)
 * 2. WebSocket Stream (For ESP32 WiFi or intermediate FastAPI/Node backend)
 * 3. Graceful fallback to simulated telemetry
 */

export interface TelemetryFrame {
  bpm: number;
  resp: number;
  motion: number;
  finger: boolean;
  fallAlert?: boolean;
  spo2?: number;
  ir?: number;
  red?: number;
  temp?: number;
  angleX?: number;
  angleY?: number;
}

export type ConnectionMode = 'SIMULATED' | 'WEB_SERIAL' | 'WEBSOCKET';

export type ConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR';

interface SerialBlockBuffer {
  hasData: boolean;
  ir?: number;
  finger?: boolean;
  bpm?: number;
  spo2?: number;
  resp?: number;
  ax?: number;
  ay?: number;
  az?: number;
  angleX?: number;
  angleY?: number;
  temp?: number;
  fallAlert?: boolean;
}

class TelemetryService {
  private mode: ConnectionMode = 'SIMULATED';
  private status: ConnectionStatus = 'DISCONNECTED';
  private serialPort: any = null;
  private reader: any = null;
  private socket: WebSocket | null = null;
  private listeners: Array<(frame: TelemetryFrame) => void> = [];
  private statusListeners: Array<(status: ConnectionStatus, mode: ConnectionMode, details?: string) => void> = [];
  private packetsReceived = 0;
  private lastPacketTime = 0;
  private lastFrame: TelemetryFrame = {
    bpm: 0,
    resp: 16,
    motion: 1.0,
    finger: false,
    fallAlert: false,
    spo2: 0
  };
  private blockBuf: SerialBlockBuffer = { hasData: false };
  private inBlockMode = false;

  // Check if Web Serial API is supported in the current browser
  public isSerialSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  public getMode(): ConnectionMode {
    return this.mode;
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public getPacketsCount(): number {
    return this.packetsReceived;
  }

  public getLastPacketTime(): number {
    return this.lastPacketTime;
  }

  public subscribe(callback: (frame: TelemetryFrame) => void): () => void {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(cb => cb !== callback);
    };
  }

  public onStatusChange(callback: (status: ConnectionStatus, mode: ConnectionMode, details?: string) => void): () => void {
    this.statusListeners.push(callback);
    return () => {
      this.statusListeners = this.statusListeners.filter(cb => cb !== callback);
    };
  }

  private notifyStatus(status: ConnectionStatus, mode: ConnectionMode, details?: string) {
    this.status = status;
    this.mode = mode;
    this.statusListeners.forEach(cb => cb(status, mode, details));
  }

  private notifyFrame(frame: TelemetryFrame) {
    this.packetsReceived++;
    this.lastPacketTime = Date.now();
    this.listeners.forEach(cb => cb(frame));
  }

  /**
   * Connect directly to ESP32 / Arduino via Web Serial API
   */
  public async connectSerial(baudRate: number = 115200): Promise<boolean> {
    if (!this.isSerialSupported()) {
      this.notifyStatus('ERROR', 'SIMULATED', 'Web Serial API non supporté par ce navigateur (Utilisez Chrome ou Edge)');
      return false;
    }

    try {
      this.blockBuf = { hasData: false };
      this.inBlockMode = false;
      this.notifyStatus('CONNECTING', 'WEB_SERIAL', 'Sélection du port série...');
      const serial = (navigator as any).serial;
      this.serialPort = await serial.requestPort();
      await this.serialPort.open({ baudRate });

      this.notifyStatus('CONNECTED', 'WEB_SERIAL', `Connecté en USB à ${baudRate} bauds`);

      // Start background reading stream
      this.readSerialLoop();
      return true;
    } catch (err: any) {
      console.warn('Erreur connexion port série:', err);
      this.notifyStatus('ERROR', 'SIMULATED', err.message || 'Connexion annulée');
      return false;
    }
  }

  /**
   * Flush accumulated multi-line Serial Monitor block (e.g. ESP32 printSerial()) into a single TelemetryFrame
   */
  private flushBlockBuffer(): void {
    if (!this.blockBuf.hasData) return;

    const finger = typeof this.blockBuf.finger === 'boolean'
      ? this.blockBuf.finger
      : typeof this.blockBuf.ir === 'number'
      ? this.blockBuf.ir > 50000
      : (this.blockBuf.bpm ?? 0) > 0;

    let motion = this.lastFrame.motion || 1.0;
    if (
      typeof this.blockBuf.ax === 'number' &&
      typeof this.blockBuf.ay === 'number' &&
      typeof this.blockBuf.az === 'number'
    ) {
      const mag = Math.sqrt(
        this.blockBuf.ax * this.blockBuf.ax +
        this.blockBuf.ay * this.blockBuf.ay +
        this.blockBuf.az * this.blockBuf.az
      );
      // Adafruit_MPU6050 reports m/s² (~9.81 at 1g)
      motion = Number((mag / 9.80665).toFixed(2));
    }

    const bpm = finger ? (this.blockBuf.bpm ?? this.lastFrame.bpm) : 0;
    const spo2 = finger ? (this.blockBuf.spo2 ?? this.lastFrame.spo2 ?? 0) : 0;
    const resp = this.blockBuf.resp ?? this.lastFrame.resp ?? 16;
    const fallAlert = Boolean(this.blockBuf.fallAlert || motion >= 2.5);

    const frame: TelemetryFrame = {
      bpm,
      resp,
      motion,
      finger,
      fallAlert,
      spo2,
      ir: this.blockBuf.ir,
      temp: this.blockBuf.temp,
      angleX: this.blockBuf.angleX,
      angleY: this.blockBuf.angleY
    };

    this.lastFrame = frame;
    this.blockBuf = { hasData: false };
    this.notifyFrame(frame);
  }

  /**
   * Parse a single serial line (JSON, multi-line ESP32 printSerial() block, or plain-text fallback)
   */
  public processSerialLine(rawLine: string): void {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    // A. Single-line JSON telemetry
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed.bpm === 'number') {
          const motion = typeof parsed.motion === 'number' ? Number(parsed.motion.toFixed(2)) : 1.0;
          const finger = typeof parsed.finger === 'boolean' ? parsed.finger : parsed.bpm > 0;
          const frame: TelemetryFrame = {
            bpm: Math.round(parsed.bpm),
            resp: typeof parsed.resp === 'number' ? Math.round(parsed.resp) : (this.lastFrame.resp || 16),
            motion,
            finger,
            fallAlert: Boolean(parsed.fallAlert ?? parsed.fall ?? (motion >= 2.5)),
            spo2: typeof parsed.spo2 === 'number' ? Math.round(parsed.spo2) : undefined,
            ir: typeof parsed.ir === 'number' ? parsed.ir : undefined,
            red: typeof parsed.red === 'number' ? parsed.red : undefined,
            temp: typeof parsed.temp === 'number' ? parsed.temp : undefined
          };
          this.lastFrame = frame;
          this.blockBuf = { hasData: false };
          this.notifyFrame(frame);
        }
      } catch {
        // Ignore malformed JSON line chunks
      }
      return;
    }

    // B. Multi-line block delimiter (e.g. "---------------------------")
    if (/^-{5,}$/.test(trimmed)) {
      this.inBlockMode = true;
      if (this.blockBuf.hasData) {
        this.flushBlockBuffer();
      }
      this.blockBuf = { hasData: false };
      return;
    }

    // C. Explicit fall alert text (e.g. "ALERTE : chute detectee !")
    if (trimmed.toUpperCase().includes('CHUTE')) {
      const alertFrame: TelemetryFrame = {
        ...this.lastFrame,
        motion: Math.max(this.lastFrame.motion || 1.0, 2.8),
        fallAlert: true
      };
      this.lastFrame = alertFrame;
      this.notifyFrame(alertFrame);
      return;
    }

    // D. Hardware init/error lines
    if (trimmed.toUpperCase().includes('ERREUR') || /^(OLED|MPU6050|MAX30102):\s*ERROR/i.test(trimmed)) {
      console.warn('[ESP32 Hardware Warning]:', trimmed);
      this.notifyStatus('CONNECTED', 'WEB_SERIAL', `Alerte Matérielle: ${trimmed}`);
      return;
    }

    // E. Multi-line key-value fields (matching printSerial() output)
    let m: RegExpMatchArray | null;
    if ((m = trimmed.match(/^IR\s*[:=]\s*([0-9.]+)/i))) {
      this.blockBuf.ir = parseFloat(m[1]);
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^Finger\s*[:=]\s*(YES|NO|TRUE|FALSE|1|0)/i))) {
      this.blockBuf.finger = ['YES', 'TRUE', '1'].includes(m[1].toUpperCase());
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^BPM\s*[:=]\s*([0-9.]+)/i))) {
      this.blockBuf.bpm = Math.round(parseFloat(m[1]));
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^SpO2\s*[:=]\s*([0-9.]+)/i))) {
      this.blockBuf.spo2 = Math.round(parseFloat(m[1]));
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^RESP\s*[:=]\s*([0-9.]+)/i))) {
      this.blockBuf.resp = Math.round(parseFloat(m[1]));
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^ACC\s*X\s*[:=]\s*(-?[0-9.]+)/i))) {
      this.blockBuf.ax = parseFloat(m[1]);
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^ACC\s*Y\s*[:=]\s*(-?[0-9.]+)/i))) {
      this.blockBuf.ay = parseFloat(m[1]);
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^ACC\s*Z\s*[:=]\s*(-?[0-9.]+)/i))) {
      this.blockBuf.az = parseFloat(m[1]);
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^ANGLE\s*X\s*[:=]\s*(-?[0-9.]+)/i))) {
      this.blockBuf.angleX = parseFloat(m[1]);
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^ANGLE\s*Y\s*[:=]\s*(-?[0-9.]+)/i))) {
      this.blockBuf.angleY = parseFloat(m[1]);
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^FALL\s*[:=]\s*(YES|NO|TRUE|FALSE|1|0)/i))) {
      this.blockBuf.fallAlert = ['YES', 'TRUE', '1'].includes(m[1].toUpperCase());
      this.blockBuf.hasData = true;
      return;
    }
    if ((m = trimmed.match(/^TEMP\s*[:=]\s*(-?[0-9.]+)/i))) {
      this.blockBuf.temp = parseFloat(m[1]);
      this.blockBuf.hasData = true;
      this.flushBlockBuffer();
      return;
    }

    // F. Single-line plain-text fallback (only when not inside multi-line block mode)
    if (!this.inBlockMode) {
      const bpmMatch = trimmed.match(/(?:bpm|fc|pouls)\s*[:=]?\s*([0-9]+(?:\.[0-9]+)?)/i);
      const spo2Match = trimmed.match(/(?:spo2|ox|sat)\s*[:=]?\s*([0-9]+(?:\.[0-9]+)?)/i);
      const respMatch = trimmed.match(/(?:resp|fr|cpm)\s*[:=]?\s*([0-9]+(?:\.[0-9]+)?)/i);

      if (bpmMatch || spo2Match || respMatch) {
        const bpmVal = bpmMatch ? Math.round(parseFloat(bpmMatch[1])) : this.lastFrame.bpm;
        const spo2Val = spo2Match ? Math.round(parseFloat(spo2Match[1])) : this.lastFrame.spo2;
        const respVal = respMatch ? Math.round(parseFloat(respMatch[1])) : (this.lastFrame.resp || 16);
        const frame: TelemetryFrame = {
          bpm: bpmVal,
          resp: respVal,
          motion: this.lastFrame.motion || 1.0,
          finger: bpmVal > 0,
          fallAlert: false,
          spo2: spo2Val
        };
        this.lastFrame = frame;
        this.notifyFrame(frame);
      }
    }
  }

  /**
   * Continuous loop reading serial chunks line by line
   */
  private async readSerialLoop() {
    if (!this.serialPort || !this.serialPort.readable) return;

    const textDecoder = new TextDecoderStream();
    this.serialPort.readable.pipeTo(textDecoder.writable);
    const reader = textDecoder.readable.getReader();
    this.reader = reader;

    let buffer = '';

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          buffer += value;
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            this.processSerialLine(line);
          }
        }
      }
    } catch (err: any) {
      console.warn('Erreur lecture flux série:', err);
      this.notifyStatus('DISCONNECTED', 'SIMULATED', 'Port série déconnecté');
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * Connect to an ESP32 or backend WebSocket stream
   */
  public connectWebSocket(url: string = 'ws://192.168.4.1/ws'): void {
    try {
      this.notifyStatus('CONNECTING', 'WEBSOCKET', `Connexion à ${url}...`);
      this.socket = new WebSocket(url);

      this.socket.onopen = () => {
        this.notifyStatus('CONNECTED', 'WEBSOCKET', `WebSocket actif sur ${url}`);
      };

      this.socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (typeof parsed.bpm === 'number') {
            this.notifyFrame(parsed);
          }
        } catch {}
      };

      this.socket.onerror = (err) => {
        console.warn('Erreur WebSocket:', err);
        this.notifyStatus('ERROR', 'SIMULATED', 'Erreur de connexion WebSocket');
      };

      this.socket.onclose = () => {
        this.notifyStatus('DISCONNECTED', 'SIMULATED', 'Liaison WebSocket fermée');
      };
    } catch (err: any) {
      this.notifyStatus('ERROR', 'SIMULATED', err.message);
    }
  }

  /**
   * Disconnect any active hardware or network connection
   */
  public async disconnect(): Promise<void> {
    if (this.reader) {
      try { await this.reader.cancel(); } catch {}
      this.reader = null;
    }
    if (this.serialPort) {
      try { await this.serialPort.close(); } catch {}
      this.serialPort = null;
    }
    if (this.socket) {
      try { this.socket.close(); } catch {}
      this.socket = null;
    }
    this.blockBuf = { hasData: false };
    this.inBlockMode = false;
    this.notifyStatus('DISCONNECTED', 'SIMULATED', 'Simulation locale active');
  }
}

export const telemetryService = new TelemetryService();
