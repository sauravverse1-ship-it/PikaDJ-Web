// Ported from PikaMusic DjMixPlanner.kt, MusicalKey.kt, TransitionSelector.kt, and DjSetOrderer.kt

import type { DjMixTier, TrackAnalysis, TrackItem, TransitionStyle } from "../types";

export interface DjMixPlan {
  tier: DjMixTier;
  incomingSpeedAdjustment: number;
  style: TransitionStyle;
  transitionBeats: number;
}

const MIN_CONFIDENCE_FOR_SMART = 0.2;
const MIN_CONFIDENCE_FOR_FULL = 0.45;
const MAX_STRETCH_PERCENT = 0.07;
const OCTAVE_FACTORS = [0.5, 1, 2];

const TRANSITION_SEQUENCE: TransitionStyle[] = [
  "REVERB_BLOOM",
  "DELAY_BLEND",
  "ECHO_FREEZE",
  "REVERB_BLOOM",
  "DELAY_BLEND",
  "TAPE_STOP",
];

export function areKeysCompatible(a?: TrackAnalysis | null, b?: TrackAnalysis | null): boolean {
  if (!a || !b) return true;
  if (a.keyConfidence < 0.45 || b.keyConfidence < 0.45) return true;
  if (a.camelotNumber === b.camelotNumber) return true;
  const dist = ((a.camelotNumber - b.camelotNumber) % 12 + 12) % 12;
  return (dist === 1 || dist === 11) && a.isMinor === b.isMinor;
}

export function planDjMix(
  outgoing: TrackAnalysis | null,
  incoming: TrackAnalysis | null,
  creativeEnabled: boolean,
  preferredStyle: TransitionStyle | "AUTO",
  transitionIndex = 0
): DjMixPlan {
  if (!outgoing || !incoming || outgoing.bpm <= 0 || incoming.bpm <= 0) {
    return {
      tier: "PLAIN_CROSSFADE",
      incomingSpeedAdjustment: 1,
      style: preferredStyle === "AUTO" ? "TRANSPARENT" : preferredStyle,
      transitionBeats: 16,
    };
  }

  const minConf = Math.max(0, Math.min(outgoing.bpmConfidence, incoming.bpmConfidence));
  let bestSpeed = 1;
  let bestStretch = Number.MAX_VALUE;

  for (const factor of OCTAVE_FACTORS) {
    const speed = outgoing.bpm / (incoming.bpm * factor);
    const stretch = Math.abs(speed - 1);
    if (stretch < bestStretch) {
      bestStretch = stretch;
      bestSpeed = speed;
    }
  }

  const harmonic = areKeysCompatible(outgoing, incoming);
  let tier: DjMixTier = "PLAIN_CROSSFADE";
  if (minConf >= MIN_CONFIDENCE_FOR_FULL && bestStretch <= MAX_STRETCH_PERCENT && harmonic) {
    tier = "FULL_DJ";
  } else if (minConf >= MIN_CONFIDENCE_FOR_SMART && bestStretch <= MAX_STRETCH_PERCENT) {
    tier = "SMART_CROSSFADE";
  }

  let style: TransitionStyle = "TRANSPARENT";
  if (preferredStyle !== "AUTO") {
    style = preferredStyle;
  } else if (creativeEnabled) {
    style = TRANSITION_SEQUENCE[transitionIndex % TRANSITION_SEQUENCE.length];
    if (style === "TAPE_STOP" && (tier === "PLAIN_CROSSFADE" || outgoing.bpmConfidence < 0.4)) {
      style = "DELAY_BLEND";
    }
  }

  return {
    tier,
    incomingSpeedAdjustment: tier === "PLAIN_CROSSFADE" ? 1 : bestSpeed,
    style,
    transitionBeats: tier === "FULL_DJ" ? 16 : 8,
  };
}

export function orderTracksForDjSet(
  tracks: TrackItem[],
  analyses: Map<string, TrackAnalysis>,
  energyTarget: "chill" | "groove" | "peak"
): TrackItem[] {
  if (tracks.length <= 2) return tracks;

  const remaining = [...tracks];
  const ordered: TrackItem[] = [];

  // Pick opener closest to target energy
  const targetScore = energyTarget === "chill" ? 4 : energyTarget === "groove" ? 7 : 9;
  remaining.sort((a, b) => {
    const ea = analyses.get(a.id)?.energyScore ?? 6;
    const eb = analyses.get(b.id)?.energyScore ?? 6;
    return Math.abs(ea - targetScore) - Math.abs(eb - targetScore);
  });
  ordered.push(remaining.shift()!);

  while (remaining.length > 0) {
    const last = analyses.get(ordered[ordered.length - 1].id) ?? null;
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = analyses.get(remaining[i].id) ?? null;
      const plan = planDjMix(last, cand, false, "AUTO");
      const tierPenalty =
        plan.tier === "FULL_DJ" ? 0 : plan.tier === "SMART_CROSSFADE" ? 1000 : 2500;
      const bpmDelta = last && cand ? Math.abs(last.bpm - cand.bpm) : 30;
      const energyDelta = cand ? Math.abs(cand.energyScore - targetScore) * 4 : 0;
      const score = -tierPenalty - bpmDelta - energyDelta;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }

  return ordered;
}
