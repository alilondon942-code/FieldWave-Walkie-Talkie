import type { AudioQualityPreset, AudioSettings } from '../types/radio';

export const QUALITY_PRESETS: Record<
  AudioQualityPreset,
  { label: string; bitrateKbps: number; ptimeMs: number; detail: string }
> = {
  narrow: {
    label: 'Low Band',
    bitrateKbps: 16,
    ptimeMs: 20,
    detail: '16 kbps · Resilient weak links',
  },
  standard: {
    label: 'Voice',
    bitrateKbps: 24,
    ptimeMs: 10,
    detail: '24 kbps · 10 ms low latency',
  },
  wide: {
    label: 'Wide',
    bitrateKbps: 48,
    ptimeMs: 10,
    detail: '48 kbps · Full clarity audio',
  },
};

class RadioAudioEngine {
  private ctx: AudioContext | null = null;
  private localStream: MediaStream | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private remoteAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private remoteSource: MediaStreamAudioSourceNode | null = null;
  private monitorGain: GainNode | null = null;
  private localData: Uint8Array<ArrayBuffer> | null = null;
  private remoteData: Uint8Array<ArrayBuffer> | null = null;
  private isLoopbackActive = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public playPttPress(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(1240, now + 0.032);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playRogerBeep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const tones = [
      { freq: 1180, start: 0, dur: 0.055 },
      { freq: 880, start: 0.06, dur: 0.07 },
    ];
    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(t.freq, now + t.start);
      gain.gain.setValueAtTime(0.001, now + t.start);
      gain.gain.linearRampToValueAtTime(0.09, now + t.start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t.start + t.dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur + 0.01);
    }
  }

  public playIncomingChirp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.setValueAtTime(1020, now + 0.045);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playMessagePing(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046, now);
    osc.frequency.exponentialRampToValueAtTime(1318, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public vibrate(pattern: number | number[]): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore on unsupported devices
      }
    }
  }

  public async acquireMic(settings: AudioSettings): Promise<MediaStream> {
    if (this.localStream) {
      const track = this.localStream.getAudioTracks()[0];
      if (track && track.readyState === 'live') {
        return this.localStream;
      }
    }

    const constraints: MediaStreamConstraints = {
      audio: {
        channelCount: 1,
        echoCancellation: settings.echoCancellation,
        noiseSuppression: settings.noiseSuppression,
        autoGainControl: settings.autoGainControl,
        sampleRate: { ideal: 48000 },
        sampleSize: { ideal: 16 },
      },
      video: false,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.localStream = stream;
    this.attachLocalAnalyser(stream);
    return stream;
  }

  public getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  private attachLocalAnalyser(stream: MediaStream): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      this.localSource?.disconnect();
      this.localSource = ctx.createMediaStreamSource(stream);
      this.localAnalyser = ctx.createAnalyser();
      this.localAnalyser.fftSize = 256;
      this.localAnalyser.smoothingTimeConstant = 0.65;
      this.localSource.connect(this.localAnalyser);
      this.localData = new Uint8Array(new ArrayBuffer(this.localAnalyser.frequencyBinCount));

      this.monitorGain = ctx.createGain();
      this.monitorGain.gain.value = this.isLoopbackActive ? 0.55 : 0;
      this.localSource.connect(this.monitorGain).connect(ctx.destination);
    } catch {
      // Analyser setup optional
    }
  }

  public setLocalLoopback(enabled: boolean): void {
    this.isLoopbackActive = enabled;
    const ctx = this.ensureContext();
    if (this.monitorGain && ctx) {
      this.monitorGain.gain.setTargetAtTime(enabled ? 0.55 : 0, ctx.currentTime, 0.02);
    }
  }

  public attachRemoteStream(stream: MediaStream): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      this.remoteSource?.disconnect();
      this.remoteSource = ctx.createMediaStreamSource(stream);
      this.remoteAnalyser = ctx.createAnalyser();
      this.remoteAnalyser.fftSize = 256;
      this.remoteAnalyser.smoothingTimeConstant = 0.65;
      this.remoteSource.connect(this.remoteAnalyser);
      this.remoteData = new Uint8Array(new ArrayBuffer(this.remoteAnalyser.frequencyBinCount));
    } catch {
      // Fallback relies on audio element playback
    }
  }

  public setMicTrackEnabled(enabled: boolean): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = enabled;
    }
  }

  public getWaveformAndLevel(source: 'local' | 'remote'): {
    level: number;
    samples: Uint8Array | null;
  } {
    const analyser = source === 'local' ? this.localAnalyser : this.remoteAnalyser;
    const data = source === 'local' ? this.localData : this.remoteData;
    if (!analyser || !data) return { level: 0, samples: null };
    analyser.getByteTimeDomainData(data);
    let sumSq = 0;
    for (let i = 0; i < data.length; i++) {
      const normalized = (data[i] - 128) / 128;
      sumSq += normalized * normalized;
    }
    const rms = Math.sqrt(sumSq / data.length);
    return {
      level: Math.min(1, rms * 3.2),
      samples: data,
    };
  }

  public releaseMic(): void {
    this.isLoopbackActive = false;
    this.monitorGain?.disconnect();
    this.monitorGain = null;
    this.localSource?.disconnect();
    this.localSource = null;
    this.localAnalyser = null;
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
  }
}

export const radioAudio = new RadioAudioEngine();
