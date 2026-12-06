export type BgmKind = 'none' | 'title' | 'stage' | 'jungle' | 'ascent' | 'fortress' | 'boss';

const BGM_URLS: Record<Exclude<BgmKind, 'none'>, string> = {
  title: 'assets/audio/bgm_title.mp3',
  stage: 'assets/audio/bgm_stage.mp3',
  jungle: 'assets/audio/bgm_jungle.mp3',
  ascent: 'assets/audio/bgm_ascent.mp3',
  fortress: 'assets/audio/bgm_fortress.mp3',
  boss: 'assets/audio/bgm_boss.mp3',
};

const BGM_VOLUMES: Record<Exclude<BgmKind, 'none'>, number> = {
  title: 0.34,
  stage: 0.38,
  jungle: 0.38,
  ascent: 0.38,
  fortress: 0.38,
  boss: 0.42,
};

class SoundManager {
  private ctx: AudioContext | null = null;
  private sfxBus: AudioNode | null = null;
  private bgmBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private riflePulseBuffers: AudioBuffer[] = [];
  private rifleRapidBuffers: AudioBuffer[] = [];
  private spreadShotBuffers: AudioBuffer[] = [];
  private muted = false;
  private unlocked = false;
  private currentBgm: BgmKind = 'none';
  private currentBgmRate = 1.0;

  // WebAudio decoded BGM buffers for gapless, non-ducking continuous playback
  private bgmBuffers = new Map<Exclude<BgmKind, 'none'>, AudioBuffer>();
  private bgmLoading = new Set<Exclude<BgmKind, 'none'>>();
  private activeBgmSource: AudioBufferSourceNode | null = null;
  private activeBgmGain: GainNode | null = null;
  private activeBgmKind: BgmKind = 'none';
  private activeBgmRate = 1.0;

  // Fallback HTMLAudioElements (used only while WebAudio buffer decodes or if fetch fails)
  private fallbackAudios = new Map<Exclude<BgmKind, 'none'>, HTMLAudioElement>();
  private lastPlayTimes = new Map<string, number>();

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.bgmBus && this.ctx) {
      this.bgmBus.gain.setTargetAtTime(mute ? 0 : 1, this.ctx.currentTime, 0.04);
    }
    this.syncBgmPlayback();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        // Dedicated SFX bus with its own compressor so loud SFX never clip or duck the BGM
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-12, this.ctx.currentTime);
        comp.knee.setValueAtTime(10, this.ctx.currentTime);
        comp.ratio.setValueAtTime(6, this.ctx.currentTime);
        comp.attack.setValueAtTime(0.002, this.ctx.currentTime);
        comp.release.setValueAtTime(0.09, this.ctx.currentTime);
        comp.connect(this.ctx.destination);
        this.sfxBus = comp;

        // Completely independent parallel BGM bus straight to destination
        this.bgmBus = this.ctx.createGain();
        this.bgmBus.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
        this.bgmBus.connect(this.ctx.destination);

        this.createNoiseBuffer();
        this.createWeaponBuffers();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => this.syncBgmPlayback()).catch(() => {});
    }
    (['title', 'stage', 'jungle', 'ascent', 'fortress', 'boss'] as Array<Exclude<BgmKind, 'none'>>).forEach((k) => {
      if (!this.fallbackAudios.has(k)) {
        const el = new Audio(BGM_URLS[k]);
        el.loop = true;
        el.volume = BGM_VOLUMES[k];
        this.fallbackAudios.set(k, el);
      }
      this.preloadBgmBuffer(k);
    });
    this.unlocked = true;
    this.syncBgmPlayback();
  }

  private preloadBgmBuffer(kind: Exclude<BgmKind, 'none'>): void {
    if (!this.ctx || this.bgmBuffers.has(kind) || this.bgmLoading.has(kind)) return;
    this.bgmLoading.add(kind);
    fetch(BGM_URLS[kind])
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((ab) => {
        if (!this.ctx) return null;
        return this.ctx.decodeAudioData(ab);
      })
      .then((decoded) => {
        this.bgmLoading.delete(kind);
        if (!decoded) return;
        this.bgmBuffers.set(kind, decoded);
        if (this.currentBgm === kind && this.activeBgmKind !== kind) {
          this.syncBgmPlayback();
        }
      })
      .catch(() => {
        this.bgmLoading.delete(kind);
      });
  }

  public playBgm(kind: BgmKind, playbackRate = 1.0): void {
    const rate = Math.max(0.85, Math.min(1.15, playbackRate));
    const changed = this.currentBgm !== kind || Math.abs(this.currentBgmRate - rate) > 0.005;
    this.currentBgm = kind;
    this.currentBgmRate = rate;
    if (!changed) {
      if (this.unlocked && !this.muted && kind !== 'none') {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        if (this.activeBgmKind !== kind) {
          this.syncBgmPlayback();
        }
      }
      return;
    }
    this.syncBgmPlayback();
  }

  private stopWebAudioBgm(fadeSec = 0.18): void {
    if (this.activeBgmSource && this.activeBgmGain && this.ctx) {
      const src = this.activeBgmSource;
      const gain = this.activeBgmGain;
      const now = this.ctx.currentTime;
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
        src.stop(now + fadeSec + 0.02);
      } catch {
        // Ignore already-stopped source
      }
    }
    this.activeBgmSource = null;
    this.activeBgmGain = null;
    this.activeBgmKind = 'none';
  }

  private stopAllFallbackAudios(except?: Exclude<BgmKind, 'none'>): void {
    this.fallbackAudios.forEach((el, k) => {
      if (k !== except && !el.paused) {
        el.pause();
      }
    });
  }

  private syncBgmPlayback(): void {
    if (!this.unlocked) return;
    if (this.muted || this.currentBgm === 'none') {
      this.stopWebAudioBgm(0.12);
      this.stopAllFallbackAudios();
      return;
    }

    const kind = this.currentBgm;
    const rate = this.currentBgmRate;
    const decoded = this.bgmBuffers.get(kind);
    if (decoded && this.ctx && this.bgmBus) {
      this.stopAllFallbackAudios();
      if (this.activeBgmKind === kind && this.activeBgmSource) {
        if (Math.abs(this.activeBgmRate - rate) > 0.005) {
          this.activeBgmRate = rate;
          this.activeBgmSource.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.08);
        }
        return;
      }
      this.stopWebAudioBgm(0.2);
      const src = this.ctx.createBufferSource();
      src.buffer = decoded;
      src.loop = true;
      src.playbackRate.setValueAtTime(rate, this.ctx.currentTime);
      const gain = this.ctx.createGain();
      const now = this.ctx.currentTime;
      const targetVol = BGM_VOLUMES[kind];
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(targetVol, now + 0.25);
      src.connect(gain);
      gain.connect(this.bgmBus);
      src.start(now);
      this.activeBgmSource = src;
      this.activeBgmGain = gain;
      this.activeBgmKind = kind;
      this.activeBgmRate = rate;
      return;
    }

    // Fallback HTMLAudio while WebAudio buffer is decoding
    this.stopWebAudioBgm(0.1);
    this.stopAllFallbackAudios(kind);
    const el = this.fallbackAudios.get(kind);
    if (el) {
      el.volume = BGM_VOLUMES[kind];
      el.playbackRate = rate;
      if (el.paused) {
        el.play().catch(() => {});
      }
    }
  }

  private canTrigger(tag: string, minGapMs: number): boolean {
    if (this.muted || !this.ctx || !this.unlocked) return false;
    const now = performance.now();
    const prev = this.lastPlayTimes.get(tag) ?? 0;
    if (now - prev < minGapMs) return false;
    this.lastPlayTimes.set(tag, now);
    return true;
  }

  private getDest(): AudioNode {
    return this.sfxBus ?? this.ctx!.destination;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const length = Math.floor(this.ctx.sampleRate * 0.6);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private synthesizeAssaultRifleBuffer(
    durationSec: number,
    thumpStartHz: number,
    thumpEndHz: number,
    barkDecaySec: number,
    boltDelaySec: number,
    boltBrightBoost: number,
    seed: number,
  ): AudioBuffer {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const n = Math.floor(sr * durationSec);
    const buf = ctx.createBuffer(1, n, sr);
    const out = buf.getChannelData(0);

    let rng = (seed * 1664525 + 1013904223) >>> 0;
    const nextRand = () => {
      rng = (rng * 1664525 + 1013904223) >>> 0;
      return (rng / 4294967296) * 2 - 1;
    };

    let prevNoise = 0;
    let lpState = 0;
    let phase = 0;

    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const white = nextRand();
      const hp = white - prevNoise * 0.85;
      prevNoise = white;

      const crackEnv = Math.exp(-t / 0.0034);
      const crack = hp * crackEnv * 1.15;

      const freq = thumpEndHz + (thumpStartHz - thumpEndHz) * Math.exp(-t / 0.011);
      phase += (2 * Math.PI * freq) / sr;
      const thumpEnv = Math.exp(-t / 0.023) * (1 - Math.exp(-t / 0.0005));
      const thump = Math.sin(phase) * thumpEnv * 0.74;

      const alpha = 0.06 + 0.36 * Math.exp(-t / 0.032);
      lpState += alpha * (white - lpState);
      const barkEnv = Math.exp(-t / barkDecaySec) * (1 - Math.exp(-t / 0.0007));
      const bark = Math.tanh(lpState * 3.1) * barkEnv * 0.64;

      let bolt = 0;
      if (t >= boltDelaySec) {
        const tb = t - boltDelaySec;
        const boltEnv = Math.exp(-tb / 0.0085);
        const metallic =
          Math.sin(2 * Math.PI * 1980 * tb) * 0.42 +
          Math.sin(2 * Math.PI * 3420 * tb) * 0.34 +
          hp * 0.46;
        bolt = metallic * boltEnv * (0.34 * boltBrightBoost);
      }

      out[i] = Math.tanh((crack + thump + bark + bolt) * 1.25) * 0.86;
    }
    return buf;
  }

  private synthesizeSpreadBlastBuffer(seed: number): AudioBuffer {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const n = Math.floor(sr * 0.19);
    const buf = ctx.createBuffer(1, n, sr);
    const out = buf.getChannelData(0);

    let rng = (seed * 22695477 + 1) >>> 0;
    const nextRand = () => {
      rng = (rng * 22695477 + 1) >>> 0;
      return (rng / 4294967296) * 2 - 1;
    };

    let prevNoise = 0;
    let lpState = 0;
    let phase = 0;

    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const white = nextRand();
      const hp = white - prevNoise * 0.8;
      prevNoise = white;

      const crack = hp * Math.exp(-t / 0.0055) * 1.1;
      const freq = 38 + 130 * Math.exp(-t / 0.016);
      phase += (2 * Math.PI * freq) / sr;
      const thump = Math.sin(phase) * Math.exp(-t / 0.036) * (1 - Math.exp(-t / 0.0007)) * 0.86;

      const alpha = 0.05 + 0.28 * Math.exp(-t / 0.05);
      lpState += alpha * (white - lpState);
      const blast = Math.tanh(lpState * 3.5) * Math.exp(-t / 0.055) * 0.72;

      let clack = 0;
      if (t >= 0.038) {
        const tc = t - 0.038;
        clack = (Math.sin(2 * Math.PI * 1650 * tc) * 0.4 + hp * 0.4) * Math.exp(-tc / 0.01) * 0.28;
      }

      out[i] = Math.tanh((crack + thump + blast + clack) * 1.2) * 0.88;
    }
    return buf;
  }

  private createWeaponBuffers(): void {
    if (!this.ctx) return;
    this.riflePulseBuffers = [
      this.synthesizeAssaultRifleBuffer(0.145, 205, 46, 0.036, 0.02, 1.0, 101),
      this.synthesizeAssaultRifleBuffer(0.145, 212, 48, 0.035, 0.019, 1.05, 202),
      this.synthesizeAssaultRifleBuffer(0.145, 198, 44, 0.037, 0.021, 0.96, 303),
    ];
    this.rifleRapidBuffers = [
      this.synthesizeAssaultRifleBuffer(0.11, 225, 54, 0.027, 0.015, 1.15, 404),
      this.synthesizeAssaultRifleBuffer(0.11, 232, 56, 0.026, 0.014, 1.18, 505),
      this.synthesizeAssaultRifleBuffer(0.11, 218, 52, 0.028, 0.016, 1.12, 606),
    ];
    this.spreadShotBuffers = [
      this.synthesizeSpreadBlastBuffer(707),
      this.synthesizeSpreadBlastBuffer(808),
    ];
  }

  private playBufferVariant(buffers: AudioBuffer[], volume: number, rateMin = 0.96, rateMax = 1.04): void {
    if (!this.ctx || this.muted || buffers.length === 0) return;
    const buf = buffers[Math.floor(Math.random() * buffers.length)];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(rateMin + Math.random() * (rateMax - rateMin), this.ctx.currentTime);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    src.connect(gain);
    gain.connect(this.getDest());
    src.start(this.ctx.currentTime);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + durationSec);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + durationSec);
    osc.connect(gain);
    gain.connect(this.getDest());
    osc.start(t0);
    osc.stop(t0 + durationSec + 0.01);
  }

  private playNoise(durationSec: number, filterFreq: number, volume: number, delaySec = 0): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const t0 = this.ctx.currentTime + delaySec;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.setValueAtTime(1.2, t0);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + durationSec);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getDest());
    src.start(t0);
    src.stop(t0 + durationSec + 0.01);
  }

  public shoot(weapon: string): void {
    if (!this.canTrigger('shoot', 48)) return;
    switch (weapon) {
      case 'rapid':
        this.playBufferVariant(this.rifleRapidBuffers, 0.34, 0.97, 1.05);
        break;
      case 'spread':
        this.playBufferVariant(this.spreadShotBuffers, 0.38, 0.96, 1.03);
        break;
      case 'laser':
        this.playTone(1480, 260, 0.13, 'sawtooth', 0.11);
        this.playTone(1960, 620, 0.1, 'triangle', 0.07);
        this.playNoise(0.035, 3200, 0.11);
        break;
      case 'homing':
        this.playTone(460, 1080, 0.11, 'triangle', 0.11);
        this.playNoise(0.055, 2200, 0.1);
        this.playTone(185, 58, 0.055, 'sine', 0.14);
        break;
      default:
        this.playBufferVariant(this.riflePulseBuffers, 0.38, 0.96, 1.04);
        break;
    }
  }

  public jump(): void {
    if (!this.canTrigger('jump', 60)) return;
    this.playTone(210, 560, 0.11, 'square', 0.11);
  }

  public powerup(): void {
    if (!this.canTrigger('powerup', 60)) return;
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.04, 0.08, 'square', 0.12, idx * 0.055);
    });
  }

  public enemyHit(): void {
    if (!this.canTrigger('enemyHit', 35)) return;
    this.playTone(260, 95, 0.06, 'triangle', 0.11);
    this.playNoise(0.04, 1400, 0.07);
  }

  public explosion(large = false): void {
    if (!this.canTrigger(large ? 'bigBoom' : 'boom', large ? 90 : 45)) return;
    const dur = large ? 0.42 : 0.19;
    this.playNoise(dur, large ? 420 : 750, large ? 0.24 : 0.14);
    this.playTone(large ? 150 : 200, 38, dur * 0.85, 'sawtooth', large ? 0.18 : 0.11);
  }

  public shieldHit(): void {
    if (!this.canTrigger('shield', 80)) return;
    this.playTone(980, 420, 0.14, 'triangle', 0.16);
    this.playTone(1440, 820, 0.12, 'sine', 0.12, 0.03);
  }

  public playerHit(): void {
    if (!this.canTrigger('playerHit', 120)) return;
    this.playNoise(0.22, 540, 0.18);
    this.playTone(300, 68, 0.24, 'sawtooth', 0.16);
  }

  public thrusterDrop(): void {
    if (!this.canTrigger('thrusterDrop', 120)) return;
    this.playNoise(0.32, 1350, 0.09);
    this.playTone(420, 175, 0.28, 'triangle', 0.08);
  }

  public landDrop(): void {
    if (!this.canTrigger('landDrop', 100)) return;
    this.playTone(165, 46, 0.09, 'sine', 0.2);
    this.playNoise(0.08, 920, 0.12);
    this.playTone(540, 260, 0.05, 'triangle', 0.07, 0.01);
  }

  public bossWarning(): void {
    if (!this.canTrigger('warning', 500)) return;
    for (let i = 0; i < 3; i++) {
      const base = i * 0.36;
      this.playTone(440, 880, 0.15, 'sawtooth', 0.15, base);
      this.playTone(880, 440, 0.15, 'sawtooth', 0.13, base + 0.16);
    }
  }

  public bossWarningSiren(): void {
    if (!this.canTrigger('bossSiren', 1800)) return;
    if (!this.ctx || this.muted) return;
    // Dramatic ~2.6s rising/falling klaxon siren (3 full sweeping cycles)
    for (let i = 0; i < 3; i++) {
      const base = i * 0.86;
      // Primary klaxon sweep up then down
      this.playTone(340, 920, 0.4, 'sawtooth', 0.18, base);
      this.playTone(920, 340, 0.4, 'sawtooth', 0.16, base + 0.42);
      // Harmonic layer for metallic industrial alarm resonance
      this.playTone(510, 1380, 0.4, 'triangle', 0.09, base);
      this.playTone(1380, 510, 0.4, 'triangle', 0.08, base + 0.42);
      // Sub-bass warning throb
      this.playTone(115, 78, 0.32, 'sine', 0.16, base + 0.04);
    }
  }

  public sniperLock(): void {
    if (!this.canTrigger('sniperLock', 120)) return;
    this.playTone(1680, 2120, 0.075, 'sine', 0.11);
    this.playTone(2120, 2480, 0.06, 'triangle', 0.08, 0.08);
  }

  public sniperShot(): void {
    if (!this.canTrigger('sniperShot', 100)) return;
    this.playNoise(0.08, 2800, 0.18);
    this.playTone(980, 140, 0.14, 'sawtooth', 0.14);
    this.playTone(260, 52, 0.09, 'sine', 0.18);
  }

  public weakPointHit(): void {
    if (!this.canTrigger('weakPointHit', 45)) return;
    this.playTone(720, 1280, 0.08, 'triangle', 0.15);
    this.playTone(1180, 1720, 0.07, 'sine', 0.12, 0.025);
    this.playNoise(0.045, 2200, 0.09);
  }

  public beamSweep(): void {
    if (!this.canTrigger('beamSweep', 240)) return;
    this.playTone(190, 420, 0.28, 'sawtooth', 0.12);
    this.playTone(620, 310, 0.26, 'triangle', 0.09, 0.02);
    this.playNoise(0.24, 1650, 0.1);
  }

  public miniBossKneel(): void {
    if (!this.canTrigger('miniBossKneel', 250)) return;
    this.playTone(280, 62, 0.55, 'sawtooth', 0.18);
    this.playTone(190, 48, 0.62, 'square', 0.11, 0.06);
    this.playNoise(0.42, 640, 0.15, 0.05);
  }

  public bossSummon(): void {
    if (!this.canTrigger('bossSummon', 300)) return;
    this.playTone(220, 660, 0.18, 'sawtooth', 0.13);
    this.playTone(330, 880, 0.16, 'square', 0.09, 0.08);
  }

  public bossBomb(): void {
    if (!this.canTrigger('bossBomb', 180)) return;
    this.playTone(340, 140, 0.18, 'triangle', 0.15);
    this.playNoise(0.1, 880, 0.11);
  }

  public bossDefeat(): void {
    if (!this.canTrigger('bossDefeat', 500)) return;
    this.explosion(true);
    this.playNoise(0.45, 360, 0.22, 0.18);
    this.playNoise(0.5, 320, 0.2, 0.4);
    const fanfare = [523, 659, 784, 659, 784, 1046];
    const times = [0.65, 0.78, 0.91, 1.06, 1.18, 1.32];
    fanfare.forEach((freq, i) => {
      this.playTone(freq, freq * 1.01, i === fanfare.length - 1 ? 0.4 : 0.12, 'square', 0.14, times[i]);
    });
  }

  public dragonRoar(): void {
    if (!this.canTrigger('dragonRoar', 350)) return;
    this.playTone(185, 58, 0.45, 'sawtooth', 0.18);
    this.playTone(132, 44, 0.48, 'square', 0.11, 0.03);
    this.playNoise(0.42, 340, 0.16);
  }

  public dragonBreath(): void {
    if (!this.canTrigger('dragonBreath', 110)) return;
    this.playNoise(0.16, 980, 0.11);
    this.playTone(210, 95, 0.13, 'sawtooth', 0.07);
  }

  public fireballImpact(): void {
    if (!this.canTrigger('fireballImpact', 90)) return;
    this.playNoise(0.15, 560, 0.12);
    this.playTone(155, 52, 0.14, 'triangle', 0.1);
  }

  public slide(): void {
    if (!this.canTrigger('slide', 140)) return;
    this.playNoise(0.18, 950, 0.14);
    this.playTone(320, 115, 0.15, 'triangle', 0.09);
  }

  public landmineBeep(): void {
    if (!this.canTrigger('landmineBeep', 80)) return;
    this.playTone(1320, 1520, 0.08, 'square', 0.14);
  }

  public bridgeCrackle(): void {
    if (!this.canTrigger('bridgeCrackle', 75)) return;
    this.playNoise(0.11, 680, 0.11);
    this.playTone(175, 90, 0.1, 'sawtooth', 0.08);
  }

  public oneUp(): void {
    if (!this.canTrigger('oneUp', 180)) return;
    const notes = [659, 784, 1319, 1047, 1175, 1568];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, 0.085, 'square', 0.12, idx * 0.06);
    });
  }

  public bombThrow(): void {
    if (!this.canTrigger('bombThrow', 120)) return;
    this.playTone(480, 210, 0.14, 'triangle', 0.14);
    this.playNoise(0.08, 1200, 0.09);
  }

  public bombDetonate(): void {
    if (!this.canTrigger('bombDetonate', 100)) return;
    this.playNoise(0.55, 340, 0.34);
    this.playTone(175, 32, 0.48, 'sawtooth', 0.28);
    this.playTone(95, 28, 0.52, 'sine', 0.3);
    this.playNoise(0.28, 1100, 0.18, 0.04);
  }

  public weaponUpgrade(): void {
    if (!this.canTrigger('weaponUpgrade', 100)) return;
    const notes = [587, 740, 880, 1175, 1480];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.04, 0.09, 'square', 0.13, idx * 0.05);
    });
  }

  public hoverbikeEngage(): void {
    if (!this.canTrigger('hoverbike', 200)) return;
    this.playTone(140, 520, 0.32, 'sawtooth', 0.14);
    this.playNoise(0.28, 1400, 0.13, 0.05);
  }

  public uiClick(): void {
    if (!this.canTrigger('ui', 40)) return;
    this.playTone(660, 990, 0.055, 'square', 0.09);
  }
}

export const soundManager = new SoundManager();
