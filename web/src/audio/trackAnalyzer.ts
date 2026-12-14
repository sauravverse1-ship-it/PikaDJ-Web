// Client-side BPM, Key (Camelot), Energy Curve, and Hook/Chorus Detector
// Inspired by PikaMusic BeatTracker.kt, KeyDetector.kt, and EnergyProfile.kt

import type { TrackAnalysis, TrackItem } from "../types";

const PITCH_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function toCamelot(pitchClass: number, isMinor: boolean): { camelot: string; number: number } {
  const relMajor = isMinor ? (pitchClass + 3) % 12 : pitchClass;
  const num = ((relMajor * 7 + 7) % 12) + 1;
  return { camelot: `${num}${isMinor ? "A" : "B"}`, number: num };
}

/** Immediate deterministic fallback analysis before full PCM decode completes. */
export function estimateBaselineAnalysis(track: TrackItem): TrackAnalysis {
  const seed = hashString(`${track.id}:${track.title}`);
  const dur = track.durationSec || 200;
  const bpm = 96 + (seed % 38); // 96..133 BPM
  const pitchClass = seed % 12;
  const isMinor = (seed >> 4) % 2 === 1;
  const { camelot, number } = toCamelot(pitchClass, isMinor);

  const hookStartSec = Math.round(Math.max(18, Math.min(dur * 0.28, 52)));
  const hookEndSec = Math.round(Math.min(dur - 12, hookStartSec + 42));
  const mixOutSec = Math.round(Math.max(hookEndSec, dur - 16));

  const curveLen = Math.max(20, Math.min(300, Math.round(dur)));
  const energyCurve: number[] = [];
  for (let i = 0; i < curveLen; i++) {
    const t = i / curveLen;
    const isHook = i >= hookStartSec && i <= hookEndSec;
    const base = isHook ? 215 : t < 0.12 || t > 0.88 ? 110 : 165;
    const ripple = ((seed + i * 31) % 35) - 17;
    energyCurve.push(Math.max(40, Math.min(255, base + ripple)));
  }

  return {
    bpm,
    bpmConfidence: 0.32,
    musicalKey: `${PITCH_NAMES[pitchClass]}${isMinor ? "m" : ""}`,
    camelot,
    camelotNumber: number,
    isMinor,
    keyConfidence: 0.35,
    hookStartSec,
    hookEndSec,
    mixOutSec,
    energyScore: 6 + (seed % 4),
    energyCurve,
    analyzed: false,
  };
}

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = a.length;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  return den > 0 ? num / den : 0;
}

function detectBpmFromEnergy(samples: Float32Array, sampleRate: number): { bpm: number; confidence: number } {
  // Compute 20ms frame RMS onset flux
  const hop = Math.max(1, Math.floor(sampleRate * 0.02));
  const numFrames = Math.floor(samples.length / hop);
  if (numFrames < 250) return { bpm: 120, confidence: 0.2 };

  const rms = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const offset = f * hop;
    let sum = 0;
    for (let i = 0; i < hop; i++) {
      const s = samples[offset + i];
      sum += s * s;
    }
    rms[f] = Math.sqrt(sum / hop);
  }

  const flux = new Float32Array(numFrames);
  for (let f = 1; f < numFrames; f++) {
    flux[f] = Math.max(0, rms[f] - rms[f - 1]);
  }

  const frameRate = sampleRate / hop; // ~50 Hz
  const minLag = Math.floor((60 / 168) * frameRate);
  const maxLag = Math.ceil((60 / 72) * frameRate);

  let bestLag = minLag;
  let bestCorr = -Infinity;
  let meanCorr = 0;
  let count = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i < numFrames - lag; i++) {
      corr += flux[i] * flux[i + lag];
    }
    corr /= numFrames - lag;
    meanCorr += corr;
    count++;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  meanCorr /= Math.max(1, count);
  let bpm = (60 * frameRate) / bestLag;
  while (bpm < 82) bpm *= 2;
  while (bpm > 165) bpm /= 2;

  const ratio = meanCorr > 0 ? bestCorr / meanCorr : 1;
  const confidence = Math.max(0.25, Math.min(0.95, (ratio - 1) * 0.55));
  return { bpm: Math.round(bpm), confidence };
}

function detectKeyFromSamples(samples: Float32Array, sampleRate: number): {
  pitchClass: number;
  isMinor: boolean;
  confidence: number;
} {
  // Goertzel chroma over up to 24 blocks spread across track
  const blockSize = 2048;
  const decimation = Math.max(1, Math.floor(sampleRate / 11025));
  const workingRate = sampleRate / decimation;
  const chroma = new Array(12).fill(0);

  const numBlocks = 24;
  const step = Math.max(blockSize * decimation, Math.floor((samples.length - blockSize * decimation) / numBlocks));

  for (let b = 0; b < numBlocks; b++) {
    const start = b * step;
    if (start + blockSize * decimation >= samples.length) break;

    for (let pc = 0; pc < 12; pc++) {
      for (let oct = 0; oct < 3; oct++) {
        const freq = 130.81 * Math.pow(2, oct + pc / 12);
        if (freq >= workingRate * 0.45) continue;
        const coeff = 2 * Math.cos((2 * Math.PI * freq) / workingRate);
        let s1 = 0;
        let s2 = 0;
        for (let i = 0; i < blockSize; i++) {
          const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (blockSize - 1));
          const x = samples[start + i * decimation] * w;
          const s = x + coeff * s1 - s2;
          s2 = s1;
          s1 = s;
        }
        const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
        if (power > 0) chroma[pc] += Math.sqrt(power);
      }
    }
  }

  let bestPc = 0;
  let bestMinor = false;
  let bestCorr = -Infinity;
  let secondCorr = -Infinity;

  for (let pc = 0; pc < 12; pc++) {
    const rotated = chroma.map((_, i) => chroma[(i + pc) % 12]);
    const maj = pearsonCorrelation(rotated, MAJOR_PROFILE);
    const min = pearsonCorrelation(rotated, MINOR_PROFILE);
    for (const [isMin, val] of [[false, maj], [true, min]] as [boolean, number][]) {
      if (val > bestCorr) {
        secondCorr = bestCorr;
        bestCorr = val;
        bestPc = pc;
        bestMinor = isMin;
      } else if (val > secondCorr) {
        secondCorr = val;
      }
    }
  }

  const confidence = Math.max(0.25, Math.min(0.95, (bestCorr - secondCorr) * 2.5 + 0.4));
  return { pitchClass: bestPc, isMinor: bestMinor, confidence };
}

export async function analyzeAudioUrl(
  url: string,
  track: TrackItem
): Promise<TrackAnalysis> {
  const baseline = estimateBaselineAnalysis(track);
  try {
    const res = await fetch(url);
    if (!res.ok) return baseline;
    const buf = await res.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(buf);
    ctx.close().catch(() => {});

    const channel = decoded.getChannelData(0);
    const sr = decoded.sampleRate;
    const totalSec = Math.max(1, Math.floor(decoded.duration));

    // Per-second RMS energy curve normalized 0..255 (like EnergyProfile.kt)
    const rawEnergy: number[] = [];
    let maxE = 0.0001;
    for (let s = 0; s < totalSec; s++) {
      const start = s * sr;
      const end = Math.min(channel.length, (s + 1) * sr);
      let sum = 0;
      const stride = Math.max(1, Math.floor((end - start) / 1000));
      let count = 0;
      for (let i = start; i < end; i += stride) {
        const v = channel[i];
        sum += v * v;
        count++;
      }
      const rms = Math.sqrt(sum / Math.max(1, count));
      if (rms > maxE) maxE = rms;
      rawEnergy.push(rms);
    }

    const energyCurve = rawEnergy.map((v) => Math.round((v / maxE) * 255));

    // Hook detection: find highest sustained 35s window in 15%..72% of song
    const windowSec = Math.min(38, Math.max(15, Math.floor(totalSec * 0.25)));
    const searchStart = Math.floor(totalSec * 0.14);
    const searchEnd = Math.max(searchStart + 1, Math.floor(totalSec * 0.72) - windowSec);
    let bestHookStart = baseline.hookStartSec;
    let bestWindowEnergy = -1;

    for (let s = searchStart; s <= searchEnd; s++) {
      let winSum = 0;
      for (let j = 0; j < windowSec; j++) {
        winSum += energyCurve[s + j] || 0;
      }
      if (winSum > bestWindowEnergy) {
        bestWindowEnergy = winSum;
        bestHookStart = s;
      }
    }

    // Outro drop detection (mirroring EnergyProfile.outroDropSecond)
    let mixOutSec = Math.max(bestHookStart + 20, totalSec - 14);
    const sorted = [...energyCurve].sort((a, b) => a - b);
    const refLevel = sorted[Math.floor(sorted.length * 0.75)] || 160;
    const dropThreshold = refLevel * 0.58;
    for (let s = Math.floor(totalSec * 0.68); s < totalSec - 3; s++) {
      const avg =
        ((energyCurve[s] || 0) + (energyCurve[s + 1] || 0) + (energyCurve[s + 2] || 0)) / 3;
      if (avg < dropThreshold) {
        mixOutSec = Math.max(bestHookStart + 18, s - 2);
        break;
      }
    }

    const { bpm, confidence: bpmConfidence } = detectBpmFromEnergy(channel, sr);
    const keyRes = detectKeyFromSamples(channel, sr);
    const { camelot, number } = toCamelot(keyRes.pitchClass, keyRes.isMinor);

    const meanEnergy =
      energyCurve.reduce((acc, v) => acc + v, 0) / Math.max(1, energyCurve.length);
    const energyScore = Math.max(1, Math.min(10, Math.round((meanEnergy / 220) * 10)));

    return {
      bpm,
      bpmConfidence,
      musicalKey: `${PITCH_NAMES[keyRes.pitchClass]}${keyRes.isMinor ? "m" : ""}`,
      camelot,
      camelotNumber: number,
      isMinor: keyRes.isMinor,
      keyConfidence: keyRes.confidence,
      hookStartSec: bestHookStart,
      hookEndSec: Math.min(totalSec - 8, bestHookStart + windowSec),
      mixOutSec,
      energyScore,
      energyCurve,
      analyzed: true,
    };
  } catch {
    return baseline;
  }
}
