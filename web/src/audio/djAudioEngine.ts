// Dual-Deck Web Audio API DJ Mixing Engine
// Supports 3-band EQ, sweep filters, reverb/delay FX send, tape-stop, equal-power crossfader,
// beat-synced playbackRate matching, Hook-First cueing, and real-time FFT spectrum output.

import type {
  DeckId,
  DeckSnapshot,
  DjFxType,
  DjSettings,
  HotCuePoint,
  TrackAnalysis,
  TrackItem,
  TransitionStyle,
} from "../types";
import { analyzeAudioUrl, estimateBaselineAnalysis } from "./trackAnalyzer";
import { planDjMix } from "./djMixPlanner";

const SILENT_WAV =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

interface DeckNodes {
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  sweepFilter: BiquadFilterNode;
  deckGain: GainNode;
  fxSend: GainNode;
}

export class DjAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private eqBands: BiquadFilterNode[] = [];
  private eqGains: number[] = new Array(10).fill(0);
  private sleepEndTime: number | null = null;
  private delayNode: DelayNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private delayReturn: GainNode | null = null;

  private decks: Record<DeckId, DeckNodes | null> = { A: null, B: null };
  private snapshots: Record<DeckId, DeckSnapshot>;
  private activeDeck: DeckId = "A";
  private crossfader = 0; // 0 = Deck A, 1 = Deck B
  private masterVolume = 0.9;
  private queue: TrackItem[] = [];
  private analyses = new Map<string, TrackAnalysis>();
  private settings: DjSettings = {
    autoDjEnabled: true,
    hookFirstMode: true,
    beatSyncEnabled: true,
    creativeFxEnabled: true,
    preferredStyle: "AUTO",
    crossfadeSec: 8,
    energyTarget: "peak",
    hookPlayDurationSec: 45,
  };

  private transitionInFlight = false;
  private transitionCounter = 0;
  private activeTransitionLabel = "Ready";
  private listeners = new Set<() => void>();
  private tickTimer: number | null = null;
  private freqBuffer = new Uint8Array(64);
  private preloadedNextId: string | null = null;
  private hotCueStore = new Map<string, (HotCuePoint | null)[]>();
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private isRecording = false;
  private recordStartAt = 0;
  private lastMixUrl: string | null = null;

  constructor() {
    this.snapshots = {
      A: this.emptyDeck("A"),
      B: this.emptyDeck("B"),
    };
  }

  private emptyDeck(id: DeckId): DeckSnapshot {
    return {
      id,
      track: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      playbackRate: 1,
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      filter: 0,
      analysis: null,
      bitrateKbps: null,
      loading: false,
      error: null,
      loopActive: false,
      loopBeats: 4,
      loopStartSec: 0,
      loopEndSec: 0,
      hotCues: [null, null, null, null],
      activeFx: [],
    };
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }

  private unlockDecks() {
    for (const id of ["A", "B"] as DeckId[]) {
      const deck = this.decks[id];
      if (!deck) continue;
      if (!deck.audio.src) {
        deck.audio.src = SILENT_WAV;
        deck.audio.play().catch(() => {});
      }
    }
  }

  private ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.masterVolume;

    // 10-Band Master Parametric Equalizer
    const freqs = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
    this.eqBands = freqs.map((f, idx) => {
      const filter = ctx.createBiquadFilter();
      filter.type = idx === 0 ? "lowshelf" : idx === freqs.length - 1 ? "highshelf" : "peaking";
      filter.frequency.value = f;
      filter.Q.value = 1.2;
      filter.gain.value = this.eqGains[idx] || 0;
      return filter;
    });

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -8;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.78;
    this.freqBuffer = new Uint8Array(analyser.frequencyBinCount);

    let prevNode: AudioNode = masterGain;
    for (const band of this.eqBands) {
      prevNode.connect(band);
      prevNode = band;
    }
    prevNode.connect(compressor);
    compressor.connect(analyser);
    analyser.connect(ctx.destination);
    const recordDest = ctx.createMediaStreamDestination();
    analyser.connect(recordDest);
    this.recordDest = recordDest;

    // FX Delay Bus
    const delayNode = ctx.createDelay(2.0);
    delayNode.delayTime.value = 0.375;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.42;
    const delayReturn = ctx.createGain();
    delayReturn.gain.value = 0.0;
    delayNode.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayNode.connect(delayReturn);
    delayReturn.connect(masterGain);

    // FX Synthesized Reverb Bus
    const reverbNode = ctx.createConvolver();
    reverbNode.buffer = this.createImpulseResponse(ctx, 2.2, 2.6);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.0;
    reverbNode.connect(reverbReturn);
    reverbReturn.connect(masterGain);

    this.masterGain = masterGain;
    this.analyser = analyser;
    this.delayNode = delayNode;
    this.delayReturn = delayReturn;
    this.reverbNode = reverbNode;
    this.reverbReturn = reverbReturn;

    this.decks.A = this.createDeckNodes("A", ctx);
    this.decks.B = this.createDeckNodes("B", ctx);
    this.applyCrossfader();
    this.unlockDecks();

    if (this.tickTimer === null) {
      this.tickTimer = window.setInterval(() => this.onTick(), 60);
    }
  }

  private createImpulseResponse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  private createDeckNodes(id: DeckId, ctx: AudioContext): DeckNodes {
    const audio = new Audio();
    audio.crossOrigin = "anonymous";
    audio.preload = "auto";

    audio.addEventListener("timeupdate", () => {
      this.snapshots[id].currentTime = audio.currentTime || 0;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        this.snapshots[id].duration = audio.duration;
      }
    });
    audio.addEventListener("play", () => {
      this.snapshots[id].isPlaying = true;
      this.notify();
    });
    audio.addEventListener("pause", () => {
      this.snapshots[id].isPlaying = false;
      this.notify();
    });
    audio.addEventListener("ended", () => {
      this.snapshots[id].isPlaying = false;
      if (id === this.activeDeck && this.queue.length > 0 && !this.transitionInFlight) {
        this.triggerAutoTransition();
      }
      this.notify();
    });
    audio.addEventListener("error", () => {
      if (audio.src === SILENT_WAV || !this.snapshots[id].track) return;
      this.snapshots[id].loading = false;
      this.snapshots[id].isPlaying = false;
      const code = audio.error?.code;
      this.snapshots[id].error =
        code === 4
          ? "Format/stream unavailable — skipping or try next"
          : "Audio buffering interrupted — tap Play to retry";
      this.notify();
    });

    const source = ctx.createMediaElementSource(audio);

    const eqLow = ctx.createBiquadFilter();
    eqLow.type = "lowshelf";
    eqLow.frequency.value = 250;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = "peaking";
    eqMid.frequency.value = 1000;
    eqMid.Q.value = 0.9;

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = "highshelf";
    eqHigh.frequency.value = 4000;

    const sweepFilter = ctx.createBiquadFilter();
    sweepFilter.type = "allpass";
    sweepFilter.frequency.value = 1000;

    const deckGain = ctx.createGain();
    deckGain.gain.value = id === "A" ? 1 : 0;

    const fxSend = ctx.createGain();
    fxSend.gain.value = 0;

    source.connect(eqLow);
    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(sweepFilter);
    sweepFilter.connect(deckGain);
    deckGain.connect(this.masterGain!);

    sweepFilter.connect(fxSend);
    fxSend.connect(this.delayNode!);
    fxSend.connect(this.reverbNode!);

    return { audio, source, eqLow, eqMid, eqHigh, sweepFilter, deckGain, fxSend };
  }

  private applyCrossfader() {
    if (!this.ctx || !this.decks.A || !this.decks.B) return;
    const x = Math.max(0, Math.min(1, this.crossfader));
    // Equal-power crossfade curve
    const gainA = Math.cos(x * Math.PI * 0.5);
    const gainB = Math.sin(x * Math.PI * 0.5);
    const now = this.ctx.currentTime;
    this.decks.A.deckGain.gain.setTargetAtTime(gainA, now, 0.02);
    this.decks.B.deckGain.gain.setTargetAtTime(gainB, now, 0.02);
  }

  getState() {
    return {
      deckA: { ...this.snapshots.A },
      deckB: { ...this.snapshots.B },
      activeDeck: this.activeDeck,
      crossfader: this.crossfader,
      masterVolume: this.masterVolume,
      queue: [...this.queue],
      settings: { ...this.settings },
      transitionInFlight: this.transitionInFlight,
      activeTransitionLabel: this.activeTransitionLabel,
      eqGains: [...this.eqGains],
      sleepRemainingSec: this.sleepEndTime
        ? Math.max(0, Math.ceil((this.sleepEndTime - Date.now()) / 1000))
        : null,
      isRecording: this.isRecording,
      recordedSec: this.isRecording ? Math.floor((Date.now() - this.recordStartAt) / 1000) : 0,
      lastMixUrl: this.lastMixUrl,
    };
  }

  setMasterEqBand(index: number, db: number) {
    this.ensureContext();
    const clamped = Math.max(-12, Math.min(12, db));
    this.eqGains[index] = clamped;
    const node = this.eqBands[index];
    if (node && this.ctx) {
      node.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
    this.notify();
  }

  applyEqPreset(gains: number[]) {
    this.ensureContext();
    gains.slice(0, 10).forEach((g, idx) => {
      this.eqGains[idx] = g;
      const node = this.eqBands[idx];
      if (node && this.ctx) {
        node.gain.setTargetAtTime(g, this.ctx.currentTime, 0.02);
      }
    });
    this.notify();
  }

  setSleepTimer(minutes: number | null) {
    this.sleepEndTime = minutes && minutes > 0 ? Date.now() + minutes * 60_000 : null;
    this.notify();
  }

  getAnalysis(trackId: string): TrackAnalysis | null {
    return this.analyses.get(trackId) ?? null;
  }

  getSpectrum(): Uint8Array {
    if (!this.analyser) return this.freqBuffer;
    this.analyser.getByteFrequencyData(this.freqBuffer);
    return this.freqBuffer;
  }

  updateSettings(partial: Partial<DjSettings>) {
    this.settings = { ...this.settings, ...partial };
    this.notify();
  }

  setCrossfader(val: number) {
    this.ensureContext();
    this.crossfader = Math.max(0, Math.min(1, val));
    this.applyCrossfader();
    this.notify();
  }

  setMasterVolume(val: number) {
    this.ensureContext();
    this.masterVolume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
    this.notify();
  }

  setEq(id: DeckId, band: "low" | "mid" | "high", db: number) {
    this.ensureContext();
    const deck = this.decks[id];
    const snap = this.snapshots[id];
    const clamped = Math.max(-24, Math.min(12, db));
    if (band === "low") {
      snap.eqLow = clamped;
      if (deck && this.ctx) deck.eqLow.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    } else if (band === "mid") {
      snap.eqMid = clamped;
      if (deck && this.ctx) deck.eqMid.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    } else {
      snap.eqHigh = clamped;
      if (deck && this.ctx) deck.eqHigh.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
    this.notify();
  }

  setFilter(id: DeckId, val: number) {
    this.ensureContext();
    const deck = this.decks[id];
    const snap = this.snapshots[id];
    const v = Math.max(-1, Math.min(1, val));
    snap.filter = v;
    if (deck && this.ctx) {
      const now = this.ctx.currentTime;
      if (Math.abs(v) < 0.04) {
        deck.sweepFilter.type = "allpass";
      } else if (v < 0) {
        deck.sweepFilter.type = "lowpass";
        const freq = 220 * Math.pow(80, 1 + v); // ~220Hz .. 17.6kHz
        deck.sweepFilter.frequency.setTargetAtTime(freq, now, 0.03);
        deck.sweepFilter.Q.value = 1.4;
      } else {
        deck.sweepFilter.type = "highpass";
        const freq = 60 * Math.pow(80, v); // ~60Hz .. 4.8kHz
        deck.sweepFilter.frequency.setTargetAtTime(freq, now, 0.03);
        deck.sweepFilter.Q.value = 1.4;
      }
    }
    this.notify();
  }

  setPlaybackRate(id: DeckId, rate: number) {
    this.ensureContext();
    const clamped = Math.max(0.5, Math.min(1.5, rate));
    this.snapshots[id].playbackRate = clamped;
    const deck = this.decks[id];
    if (deck) deck.audio.playbackRate = clamped;
    this.notify();
  }

  setQueue(tracks: TrackItem[]) {
    this.queue = [...tracks];
    this.preloadedNextId = null;
    this.notify();
  }

  addToQueue(track: TrackItem, playNext = false) {
    if (playNext) {
      this.queue = [track, ...this.queue.filter((t) => t.id !== track.id)];
    } else if (!this.queue.some((t) => t.id === track.id)) {
      this.queue = [...this.queue, track];
    }
    this.preloadedNextId = null;
    this.notify();
  }

  removeFromQueue(trackId: string) {
    this.queue = this.queue.filter((t) => t.id !== trackId);
    this.notify();
  }

  async playTrackNow(track: TrackItem, queueAfter: TrackItem[] = []) {
    this.ensureContext();
    if (queueAfter.length > 0) {
      this.queue = queueAfter.filter((t) => t.id !== track.id);
    }

    const currentSnap = this.snapshots[this.activeDeck];
    if (currentSnap.track && currentSnap.isPlaying && this.settings.autoDjEnabled) {
      // Seamless transition onto the opposite deck!
      const targetDeck: DeckId = this.activeDeck === "A" ? "B" : "A";
      await this.loadTrackToDeck(targetDeck, track, { autoplay: false, seekToHook: this.settings.hookFirstMode });
      await this.performCrossfadeTransition(this.activeDeck, targetDeck);
      return;
    }

    this.crossfader = this.activeDeck === "A" ? 0 : 1;
    this.applyCrossfader();
    await this.loadTrackToDeck(this.activeDeck, track, {
      autoplay: true,
      seekToHook: this.settings.hookFirstMode,
    });
  }

  async loadTrackToDeck(
    id: DeckId,
    track: TrackItem,
    opts: { autoplay?: boolean; seekToHook?: boolean } = {}
  ) {
    this.ensureContext();
    const deck = this.decks[id];
    if (!deck) return;

    const snap = this.snapshots[id];
    snap.track = track;
    snap.loading = true;
    snap.error = null;
    snap.currentTime = 0;
    snap.duration = track.durationSec || 0;
    snap.playbackRate = 1;
    deck.audio.playbackRate = 1;
    this.setEq(id, "low", 0);
    this.setEq(id, "mid", 0);
    this.setEq(id, "high", 0);
    this.setFilter(id, 0);

    const baseline = this.analyses.get(track.id) ?? estimateBaselineAnalysis(track);
    this.analyses.set(track.id, baseline);
    snap.analysis = baseline;
    snap.loopActive = false;
    snap.activeFx = [];
    let cues = this.hotCueStore.get(track.id);
    if (!cues) {
      cues = [
        baseline.hookStartSec > 1
          ? { slot: 0, timeSec: baseline.hookStartSec, label: "HOOK", isAutoHook: true }
          : null,
        null,
        null,
        null,
      ];
      this.hotCueStore.set(track.id, cues);
    }
    snap.hotCues = [...cues];
    this.notify();

    try {
      let streamUrl = track.localUrl;
      if (!streamUrl) {
        const res = await fetch(`/api/resolve/${encodeURIComponent(track.id)}`);
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || "Failed to resolve track stream");
        }
        const meta = await res.json();
        streamUrl = meta.streamUrl;
        snap.bitrateKbps = meta.bitrate ? Math.round(meta.bitrate / 1000) : 128;
        if (meta.durationSec && !snap.duration) snap.duration = meta.durationSec;
      } else {
        snap.bitrateKbps = 320;
      }

      if (!streamUrl) throw new Error("Missing audio URL");
      deck.audio.src = streamUrl;
      deck.audio.load();

      let seekApplied = false;
      const applyHookCue = () => {
        if (seekApplied) return;
        seekApplied = true;
        if (Number.isFinite(deck.audio.duration) && deck.audio.duration > 0) {
          snap.duration = deck.audio.duration;
        }
        if (opts.seekToHook && snap.analysis) {
          const cue = Math.max(0, snap.analysis.hookStartSec - 4);
          if (cue < (snap.duration || 180) - 15) {
            deck.audio.currentTime = cue;
            snap.currentTime = cue;
          }
        }
      };

      deck.audio.addEventListener("loadedmetadata", applyHookCue, { once: true });

      // Only run full PCM decode on local files so remote streams never compete for bandwidth
      if (track.localUrl) {
        analyzeAudioUrl(streamUrl, {
          ...track,
          durationSec: snap.duration || track.durationSec,
        }).then((analyzed) => {
          this.analyses.set(track.id, analyzed);
          if (this.snapshots[id].track?.id === track.id) {
            this.snapshots[id].analysis = analyzed;
            this.notify();
          }
        });
      }

      if (opts.autoplay) {
        try {
          await deck.audio.play();
        } catch (playErr: any) {
          // Wait briefly for canplay if immediate play raced with metadata
          await new Promise<void>((resolve) => {
            const done = () => resolve();
            deck.audio.addEventListener("canplay", done, { once: true });
            setTimeout(done, 2500);
          });
          await deck.audio.play().catch((err2: any) => {
            snap.error = err2?.message || playErr?.message || "Tap Play to start audio";
          });
        }
      }

      snap.loading = false;
      this.notify();
    } catch (err: any) {
      snap.loading = false;
      snap.error = err?.message || "Playback unavailable";
      this.notify();
    }
  }

  togglePlay(id: DeckId = this.activeDeck) {
    this.ensureContext();
    const deck = this.decks[id];
    if (!deck || !this.snapshots[id].track) return;
    if (deck.audio.paused) {
      deck.audio.play().catch(() => {});
    } else {
      deck.audio.pause();
    }
  }

  seek(id: DeckId, sec: number) {
    const deck = this.decks[id];
    if (!deck) return;
    const dur = this.snapshots[id].duration || deck.audio.duration || 0;
    const target = Math.max(0, Math.min(dur || sec, sec));
    deck.audio.currentTime = target;
    this.snapshots[id].currentTime = target;
    this.notify();
  }

  jumpToHook(id: DeckId = this.activeDeck) {
    const snap = this.snapshots[id];
    if (!snap.analysis) return;
    this.seek(id, Math.max(0, snap.analysis.hookStartSec));
  }

  syncBpm(id: DeckId) {
    const other: DeckId = id === "A" ? "B" : "A";
    const mine = this.snapshots[id];
    const target = this.snapshots[other];
    const myBpm = mine.analysis?.bpm || 0;
    const targetBpm = (target.analysis?.bpm || 0) * target.playbackRate;
    if (myBpm <= 0 || targetBpm <= 0) return;
    const ratio = Math.max(0.85, Math.min(1.15, targetBpm / myBpm));
    this.setPlaybackRate(id, ratio);
  }

  toggleLoop(id: DeckId, beats: number) {
    const snap = this.snapshots[id];
    if (snap.loopActive && Math.abs(snap.loopBeats - beats) < 0.01) {
      this.exitLoop(id);
      return;
    }
    const bpm = (snap.analysis?.bpm || 120) * snap.playbackRate;
    const loopSec = Math.max(0.22, Math.min(16, (60 / bpm) * beats));
    const start = Math.max(0, snap.currentTime);
    const dur = snap.duration || start + loopSec + 1;
    snap.loopActive = true;
    snap.loopBeats = beats;
    snap.loopStartSec = start;
    snap.loopEndSec = Math.min(dur - 0.05, start + loopSec);
    this.notify();
  }

  exitLoop(id: DeckId) {
    this.snapshots[id].loopActive = false;
    this.notify();
  }

  triggerOrSetHotCue(id: DeckId, slot: number) {
    if (slot < 0 || slot > 3) return;
    const snap = this.snapshots[id];
    const track = snap.track;
    if (!track) return;
    const list = this.hotCueStore.get(track.id) ?? [null, null, null, null];
    const existing = list[slot];
    if (existing) {
      this.seek(id, existing.timeSec);
      const deck = this.decks[id];
      if (deck && deck.audio.paused) {
        deck.audio.play().catch(() => {});
      }
    } else {
      list[slot] = { slot, timeSec: Math.max(0, snap.currentTime), label: `CUE ${slot + 1}` };
      this.hotCueStore.set(track.id, list);
      snap.hotCues = [...list];
      this.notify();
    }
  }

  clearHotCue(id: DeckId, slot: number) {
    if (slot < 0 || slot > 3) return;
    const snap = this.snapshots[id];
    const track = snap.track;
    if (!track) return;
    const list = this.hotCueStore.get(track.id) ?? [null, null, null, null];
    list[slot] = null;
    this.hotCueStore.set(track.id, list);
    snap.hotCues = [...list];
    this.notify();
  }

  toggleFx(id: DeckId, fx: DjFxType) {
    this.ensureContext();
    const deck = this.decks[id];
    const snap = this.snapshots[id];
    if (!deck || !this.ctx) return;

    const active = snap.activeFx.includes(fx);
    const next = active ? snap.activeFx.filter((f) => f !== fx) : [...snap.activeFx, fx];
    snap.activeFx = next;
    const now = this.ctx.currentTime;

    if (fx === "REVERB" && this.reverbReturn) {
      const enabled = next.includes("REVERB");
      this.reverbReturn.gain.setTargetAtTime(enabled ? 0.55 : 0, now, 0.08);
      deck.fxSend.gain.setTargetAtTime(enabled || next.includes("DELAY") || next.includes("ECHO_FREEZE") ? 0.55 : 0, now, 0.06);
    } else if ((fx === "DELAY" || fx === "ECHO_FREEZE") && this.delayReturn) {
      const enabled = next.includes("DELAY") || next.includes("ECHO_FREEZE");
      this.delayReturn.gain.setTargetAtTime(enabled ? 0.65 : 0, now, 0.06);
      deck.fxSend.gain.setTargetAtTime(enabled || next.includes("REVERB") ? 0.6 : 0, now, 0.06);
      if (next.includes("ECHO_FREEZE")) {
        deck.deckGain.gain.setTargetAtTime(0.08, now, 0.04);
      } else {
        this.applyCrossfader();
      }
    } else if (fx === "TAPE_STOP") {
      if (!active) {
        const base = snap.playbackRate;
        let step = 0;
        const spinDown = window.setInterval(() => {
          step += 1;
          const rate = Math.max(0.25, base * (1 - step * 0.09));
          deck.audio.playbackRate = rate;
          if (step >= 8) {
            window.clearInterval(spinDown);
            deck.audio.pause();
            deck.audio.playbackRate = base;
            snap.activeFx = snap.activeFx.filter((f) => f !== "TAPE_STOP");
            this.notify();
          }
        }, 55);
      }
    }
    this.notify();
  }

  toggleRecording(): boolean {
    this.ensureContext();
    if (this.isRecording && this.mediaRecorder) {
      this.mediaRecorder.stop();
      this.isRecording = false;
      this.notify();
      return false;
    }
    if (!this.recordDest || typeof MediaRecorder === "undefined") return false;
    try {
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      this.recordedChunks = [];
      const rec = new MediaRecorder(this.recordDest.stream, { mimeType: mime });
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.recordedChunks.push(e.data);
      };
      rec.onstop = () => {
        if (this.lastMixUrl) URL.revokeObjectURL(this.lastMixUrl);
        const blob = new Blob(this.recordedChunks, { type: mime });
        this.lastMixUrl = blob.size > 0 ? URL.createObjectURL(blob) : null;
        this.isRecording = false;
        this.notify();
      };
      rec.start(500);
      this.mediaRecorder = rec;
      this.isRecording = true;
      this.recordStartAt = Date.now();
      this.notify();
      return true;
    } catch {
      return false;
    }
  }

  async skipNext() {
    if (this.queue.length === 0) return;
    if (this.settings.autoDjEnabled && !this.transitionInFlight) {
      await this.triggerAutoTransition();
    } else {
      const next = this.queue.shift()!;
      this.notify();
      await this.playTrackNow(next);
    }
  }

  private onTick() {
    if (this.sleepEndTime && Date.now() >= this.sleepEndTime) {
      this.sleepEndTime = null;
      this.decks.A?.audio.pause();
      this.decks.B?.audio.pause();
      this.notify();
      return;
    }
    for (const id of ["A", "B"] as DeckId[]) {
      const dSnap = this.snapshots[id];
      const dNode = this.decks[id];
      if (dSnap.loopActive && dNode && !dNode.audio.paused && dSnap.currentTime >= dSnap.loopEndSec) {
        dNode.audio.currentTime = dSnap.loopStartSec;
        dSnap.currentTime = dSnap.loopStartSec;
      }
    }

    const active = this.snapshots[this.activeDeck];
    if (!active.isPlaying || !active.track) {
      if (this.isRecording) this.notify();
      return;
    }

    // Preload next track onto standby deck 20s before transition
    const standbyId: DeckId = this.activeDeck === "A" ? "B" : "A";
    const triggerSec = this.getTransitionTriggerSec(active);

    if (
      this.settings.autoDjEnabled &&
      this.queue.length > 0 &&
      !this.transitionInFlight &&
      triggerSec > 0
    ) {
      const remainingToMix = triggerSec - active.currentTime;
      const nextTrack = this.queue[0];

      if (remainingToMix <= 18 && remainingToMix > 0 && this.preloadedNextId !== nextTrack.id) {
        this.preloadedNextId = nextTrack.id;
        this.loadTrackToDeck(standbyId, nextTrack, {
          autoplay: false,
          seekToHook: this.settings.hookFirstMode,
        });
      }

      if (remainingToMix <= 0) {
        this.triggerAutoTransition();
      }
    }

    this.notify();
  }

  private getTransitionTriggerSec(snap: DeckSnapshot): number {
    if (!snap.duration || snap.duration <= 15) return 0;
    if (this.settings.hookFirstMode && snap.analysis) {
      // Play ~hookPlayDurationSec starting near hook, then transition
      const hookExit = Math.min(
        snap.duration - this.settings.crossfadeSec - 2,
        snap.analysis.hookStartSec + this.settings.hookPlayDurationSec
      );
      return Math.max(20, hookExit);
    }
    const mixOut = snap.analysis?.mixOutSec ?? snap.duration - this.settings.crossfadeSec - 2;
    return Math.min(snap.duration - 4, Math.max(15, mixOut));
  }

  async triggerAutoTransition() {
    if (this.transitionInFlight || this.queue.length === 0) return;
    this.transitionInFlight = true;
    const fromId = this.activeDeck;
    const toId: DeckId = fromId === "A" ? "B" : "A";
    const nextTrack = this.queue.shift()!;
    this.notify();

    try {
      if (this.snapshots[toId].track?.id !== nextTrack.id) {
        await this.loadTrackToDeck(toId, nextTrack, {
          autoplay: false,
          seekToHook: this.settings.hookFirstMode,
        });
      }
      await this.performCrossfadeTransition(fromId, toId);
    } finally {
      this.transitionInFlight = false;
      this.preloadedNextId = null;
      this.notify();
    }
  }

  async performCrossfadeTransition(fromId: DeckId, toId: DeckId) {
    this.ensureContext();
    const fromDeck = this.decks[fromId];
    const toDeck = this.decks[toId];
    const fromSnap = this.snapshots[fromId];
    const toSnap = this.snapshots[toId];
    if (!fromDeck || !toDeck || !this.ctx) return;

    const plan = planDjMix(
      fromSnap.analysis,
      toSnap.analysis,
      this.settings.creativeFxEnabled,
      this.settings.preferredStyle,
      this.transitionCounter++
    );

    const style: TransitionStyle = plan.style;
    this.activeTransitionLabel = `${plan.tier.replace("_", " ")} · ${style.replace("_", " ")}`;

    // Match incoming tempo to outgoing BPM if Beat Sync enabled
    if (this.settings.beatSyncEnabled && plan.incomingSpeedAdjustment !== 1) {
      toSnap.playbackRate = plan.incomingSpeedAdjustment;
      toDeck.audio.playbackRate = plan.incomingSpeedAdjustment;
    }

    // Prepare incoming bass cut for clean bass-swap
    this.setEq(toId, "low", -16);
    await toDeck.audio.play().catch(() => {});

    // Activate creative transition FX
    const now = this.ctx.currentTime;
    if (style === "REVERB_BLOOM" && this.reverbReturn) {
      fromDeck.fxSend.gain.setTargetAtTime(0.65, now, 0.25);
      this.reverbReturn.gain.setTargetAtTime(0.75, now, 0.25);
    } else if ((style === "DELAY_BLEND" || style === "ECHO_FREEZE") && this.delayReturn) {
      fromDeck.fxSend.gain.setTargetAtTime(0.7, now, 0.15);
      this.delayReturn.gain.setTargetAtTime(0.7, now, 0.15);
    }

    const fadeDurationMs = Math.max(2000, this.settings.crossfadeSec * 1000);
    const steps = Math.max(20, Math.floor(fadeDurationMs / 80));
    const startXf = fromId === "A" ? 0 : 1;
    const endXf = toId === "A" ? 0 : 1;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const eased = 0.5 - 0.5 * Math.cos(t * Math.PI);
      this.crossfader = startXf + (endXf - startXf) * eased;
      this.applyCrossfader();

      // Bass swap at midpoint
      if (t >= 0.45) {
        const swapT = Math.min(1, (t - 0.45) / 0.35);
        this.setEq(fromId, "low", -18 * swapT);
        this.setEq(toId, "low", -16 * (1 - swapT));
      }

      // Tape-stop slowdown at end of outgoing track
      if (style === "TAPE_STOP" && t > 0.65) {
        const rate = Math.max(0.35, 1 - (t - 0.65) * 1.8);
        fromDeck.audio.playbackRate = rate;
      }

      this.notify();
      await new Promise((r) => setTimeout(r, fadeDurationMs / steps));
    }

    // Reset FX & pause outgoing deck
    const endNow = this.ctx.currentTime;
    fromDeck.fxSend.gain.setTargetAtTime(0, endNow, 0.15);
    if (this.reverbReturn) this.reverbReturn.gain.setTargetAtTime(0, endNow, 0.4);
    if (this.delayReturn) this.delayReturn.gain.setTargetAtTime(0, endNow, 0.4);

    fromDeck.audio.pause();
    fromDeck.audio.playbackRate = 1;
    fromSnap.playbackRate = 1;
    this.setEq(fromId, "low", 0);
    this.setEq(toId, "low", 0);

    // Smoothly return incoming playbackRate back to 1.0 over 4s
    if (Math.abs(toSnap.playbackRate - 1) > 0.005) {
      toSnap.playbackRate = 1;
      toDeck.audio.playbackRate = 1;
    }

    this.activeDeck = toId;
    this.activeTransitionLabel = "Auto-DJ Live";
    this.notify();
  }
}

export const djEngine = new DjAudioEngine();
