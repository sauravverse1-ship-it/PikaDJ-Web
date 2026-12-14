export interface TrackItem {
  id: string;
  title: string;
  artists: string[];
  album?: string;
  albumId?: string;
  durationSec: number | null;
  thumbnail: string;
  explicit?: boolean;
  playlistId?: string;
  kind: "song" | "playlist" | "album";
  browseId?: string;
  subtitle?: string;
  localUrl?: string;
}

export interface HomeSection {
  title: string;
  subtitle?: string;
  items: TrackItem[];
}

export interface HomeChip {
  title: string;
  browseId?: string;
  params?: string;
}

export interface MoodGroup {
  title: string;
  items: {
    title: string;
    color?: string;
    browseId: string;
    params: string;
  }[];
}

export interface PlaylistDetails {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  thumbnail: string;
  songs: TrackItem[];
}

export type DjMixTier = "FULL_DJ" | "SMART_CROSSFADE" | "PLAIN_CROSSFADE";

export type TransitionStyle =
  | "TRANSPARENT"
  | "REVERB_BLOOM"
  | "DELAY_BLEND"
  | "ECHO_FREEZE"
  | "TAPE_STOP";

export interface TrackAnalysis {
  bpm: number;
  bpmConfidence: number;
  musicalKey: string;
  camelot: string;
  camelotNumber: number;
  isMinor: boolean;
  keyConfidence: number;
  hookStartSec: number;
  hookEndSec: number;
  mixOutSec: number;
  energyScore: number; // 1..10
  energyCurve: number[]; // 0..255 per-second
  analyzed: boolean;
}

export type DeckId = "A" | "B";

export type DjFxType = "REVERB" | "DELAY" | "ECHO_FREEZE" | "TAPE_STOP";

export interface HotCuePoint {
  slot: number;
  timeSec: number;
  label: string;
  isAutoHook?: boolean;
}

export interface DeckSnapshot {
  id: DeckId;
  track: TrackItem | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  eqLow: number; // -12..+12 dB
  eqMid: number;
  eqHigh: number;
  filter: number; // -1 (LPF) .. 0 (flat) .. +1 (HPF)
  analysis: TrackAnalysis | null;
  bitrateKbps: number | null;
  loading: boolean;
  error: string | null;
  loopActive: boolean;
  loopBeats: number;
  loopStartSec: number;
  loopEndSec: number;
  hotCues: (HotCuePoint | null)[];
  activeFx: DjFxType[];
}

export interface DjSettings {
  autoDjEnabled: boolean;
  hookFirstMode: boolean;
  beatSyncEnabled: boolean;
  creativeFxEnabled: boolean;
  preferredStyle: TransitionStyle | "AUTO";
  crossfadeSec: number;
  energyTarget: "chill" | "groove" | "peak";
  hookPlayDurationSec: number;
}

export interface PartyRoomState {
  code: string;
  name: string;
  vibe: string;
  memberCount: number;
  members: { id: string; name: string; isHost: boolean }[];
  energyVotes: { chill: number; groove: number; peak: number };
  requests: { track: TrackItem; requestedBy: string; votes: number }[];
  nowPlaying: {
    track: TrackItem | null;
    bpm: number;
    musicalKey: string | null;
    isPlaying: boolean;
    transitionStyle: string;
    hookMode: boolean;
  };
}
