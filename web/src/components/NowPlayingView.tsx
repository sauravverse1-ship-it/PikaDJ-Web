import React, { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Rewind,
  FastForward,
  Sparkles,
  Volume2,
  VolumeX,
  ListMusic,
  MessageSquareQuote,
  Settings,
  Star,
  MoreHorizontal,
  ChevronDown,
  Zap,
  Trash2,
  Disc3,
  ArrowLeftRight,
  Radio,
  X,
  Moon,
  Sliders,
} from "lucide-react";
import type {
  DeckId,
  DeckSnapshot,
  DjFxType,
  DjSettings,
  TrackItem,
  TransitionStyle,
} from "../types";
import { djEngine } from "../audio/djAudioEngine";

interface NowPlayingViewProps {
  deckA: DeckSnapshot;
  deckB: DeckSnapshot;
  activeDeck: DeckId;
  crossfader: number;
  masterVolume: number;
  queue: TrackItem[];
  settings: DjSettings;
  eqGains: number[];
  sleepRemainingSec: number | null;
  activeTransitionLabel: string;
  transitionInFlight: boolean;
  isRecording?: boolean;
  recordedSec?: number;
  lastMixUrl?: string | null;
  glowColor: string;
  pageBg: string;
  isStarred: boolean;
  roomCode: string | null;
  glassOpacity: number;
  glassBlur: number;
  onChangeGlass: (opacity: number, blur: number) => void;
  onToggleStar: (track: TrackItem) => void;
  onCollapse: () => void;
  onOpenPartyRoom: () => void;
  initialMode?: TopMode;
  onOpenFullSettings?: () => void;
}

type TopMode = "song" | "video" | "decks" | "tv";

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const STYLES: { id: TransitionStyle | "AUTO"; label: string }[] = [
  { id: "AUTO", label: "Auto (PikaDJ)" },
  { id: "REVERB_BLOOM", label: "Reverb Bloom" },
  { id: "DELAY_BLEND", label: "Delay Blend" },
  { id: "ECHO_FREEZE", label: "Echo Freeze" },
  { id: "TAPE_STOP", label: "Tape Stop" },
  { id: "TRANSPARENT", label: "Transparent" },
];

const EQ_LABELS = ["32", "64", "125", "250", "500", "1K", "2K", "4K", "8K", "16K"];
const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Club DJ": [5, 4, 2, 0, -1, 0, 2, 3, 4, 4],
  "Bass Boost": [7, 6, 4, 2, 0, 0, 0, 0, 1, 1],
  Vocal: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1],
  Electronic: [4, 3, 1, -1, -2, 1, 2, 4, 5, 5],
};

export const NowPlayingView: React.FC<NowPlayingViewProps> = ({
  deckA,
  deckB,
  activeDeck,
  crossfader,
  masterVolume,
  queue,
  settings,
  eqGains,
  sleepRemainingSec,
  activeTransitionLabel,
  transitionInFlight,
  isRecording = false,
  recordedSec = 0,
  lastMixUrl = null,
  glowColor,
  pageBg,
  isStarred,
  roomCode,
  glassOpacity,
  glassBlur,
  onChangeGlass,
  onToggleStar,
  onCollapse,
  onOpenPartyRoom,
  initialMode = "song",
  onOpenFullSettings,
}) => {
  const [topMode, setTopMode] = useState<TopMode>(initialMode);
  useEffect(() => {
    setTopMode(initialMode);
  }, [initialMode]);
  const [showLyrics, setShowLyrics] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"dj" | "eq" | "glass">("dj");
  const [showQualityPopover, setShowQualityPopover] = useState(false);
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const current = activeDeck === "A" ? deckA : deckB;
  const standby = activeDeck === "A" ? deckB : deckA;
  const track = current.track;

  useEffect(() => {
    if (!showLyrics || !track?.id || track.localUrl) return;
    let cancelled = false;
    setLyricsLoading(true);
    fetch(`/api/lyrics/${encodeURIComponent(track.id)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setLyrics(d.lyrics || null);
      })
      .catch(() => {
        if (!cancelled) setLyrics(null);
      })
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showLyrics, track?.id, track?.localUrl]);

  useEffect(() => {
    if (topMode !== "tv") return;
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);
          const spec = djEngine.getSpectrum();
          const bars = 40;
          const barW = w / bars;
          for (let i = 0; i < bars; i++) {
            const v = current.isPlaying ? spec[i % spec.length] : 20;
            const bh = Math.max(6, (v / 255) * (h * 0.85));
            const x = i * barW;
            const grad = ctx.createLinearGradient(0, h - bh, 0, h);
            grad.addColorStop(0, "#FA2D48");
            grad.addColorStop(1, "rgba(255, 255, 255, 0.2)");
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(x + 2, h - bh, Math.max(3, barW - 4), bh, 4);
            ctx.fill();
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [topMode, current.isPlaying]);

  if (!track && topMode !== "decks") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center animate-apple-sheet">
        <button
          onClick={onCollapse}
          className="fixed top-4 left-4 w-10 h-10 rounded-full liquid-glass flex items-center justify-center"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
        <div className="w-20 h-20 rounded-full liquid-glass flex items-center justify-center mb-4">
          <Disc3 className="w-9 h-9 text-[#FA2D48]" />
        </div>
        <h2 className="text-xl font-bold">Decks Standby</h2>
        <p className="text-sm text-white/60 max-w-sm mt-1.5">
          Pick any song or open the Dual Deck Remix Console to load and mix tracks.
        </p>
        <button
          onClick={() => setTopMode("decks")}
          className="mt-4 liquid-pill-active px-5 py-2.5 rounded-full text-xs font-bold"
        >
          Open Dual Deck Mixer
        </button>
      </div>
    );
  }

  const dur = current.duration || track?.durationSec || 200;
  const progressPct = Math.min(100, Math.max(0, (current.currentTime / Math.max(1, dur)) * 100));
  const hookStartPct = current.analysis
    ? Math.min(95, (current.analysis.hookStartSec / Math.max(1, dur)) * 100)
    : 25;
  const hookWidthPct = current.analysis
    ? Math.min(
        100 - hookStartPct,
        ((current.analysis.hookEndSec - current.analysis.hookStartSec) / Math.max(1, dur)) * 100
      )
    : 20;

  return (
    <div
      className="min-h-screen relative overflow-hidden pb-12 animate-apple-sheet"
      style={{
        background: `linear-gradient(180deg, ${pageBg} 0%, #121212 64%, #09090b 100%)`,
      }}
    >
      {/* Top Bar matching PlayingUI.png: Pill Toggle + Gear */}
      <div className="relative z-20 pt-4 px-4 flex items-center justify-between max-w-2xl mx-auto">
        <button
          onClick={onCollapse}
          className="ios-press w-9 h-9 rounded-full liquid-glass flex items-center justify-center"
          aria-label="Collapse"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        <div className="liquid-glass rounded-full p-1 flex items-center gap-0.5">
          {(
            [
              { id: "song", label: "Song" },
              { id: "video", label: "Video" },
              { id: "decks", label: "DJ Decks" },
              { id: "tv", label: "TV" },
            ] as { id: TopMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => setTopMode(m.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                topMode === m.id ? "bg-white/25 text-white shadow" : "text-white/65 hover:text-white"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => (onOpenFullSettings ? onOpenFullSettings() : setShowSettings(true))}
          className="ios-press w-9 h-9 rounded-full liquid-glass flex items-center justify-center"
          aria-label="Settings"
          title="PikaDJ Settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* MODE 1: PikaMusic PlayingUI.png */}
      {topMode === "song" && track && (
        <div className="max-w-md mx-auto">
          <div className="relative -mt-14 h-[46vh] sm:h-[420px] w-full overflow-hidden">
            <img
              src={track.thumbnail}
              alt={track.title}
              className="w-full h-full object-cover"
            />
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(180deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0) 35%, ${pageBg}99 78%, ${pageBg} 100%)`,
              }}
            />
          </div>

          <div className="relative z-10 px-6 -mt-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[20px] font-bold text-white truncate leading-snug">
                  {track.title}
                </h2>
                <p className="text-[14px] text-white/75 truncate">
                  {track.artists.join(", ")}
                </p>
                <p className="text-[11px] text-white/55 mt-0.5">
                  {current.loading
                    ? "Auto-DJ · analysing..."
                    : current.analysis
                      ? `Auto-DJ · ${current.analysis.bpm} BPM · ${current.analysis.camelot} · ${activeTransitionLabel}`
                      : "Auto-DJ · analysing..."}
                </p>
                {current.error && (
                  <p className="text-xs text-rose-400 mt-1">{current.error}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0 pt-1">
                <button
                  onClick={() => onToggleStar(track)}
                  className="w-9 h-9 rounded-full liquid-glass flex items-center justify-center"
                >
                  <Star
                    className={`w-4 h-4 ${
                      isStarred ? "fill-[#FA2D48] text-[#FA2D48]" : "text-white"
                    }`}
                  />
                </button>
                <button
                  onClick={() => {
                    setSettingsTab("eq");
                    setShowSettings(true);
                  }}
                  className="w-9 h-9 rounded-full liquid-glass flex items-center justify-center"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrubber + AudioQualityBadge */}
            <div className="mt-5 relative">
              <div
                className="relative h-[5px] rounded-full bg-white/20 cursor-pointer overflow-hidden"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = (e.clientX - rect.left) / rect.width;
                  djEngine.seek(activeDeck, ratio * dur);
                }}
              >
                <div
                  className="absolute top-0 bottom-0 bg-amber-300/40"
                  style={{ left: `${hookStartPct}%`, width: `${hookWidthPct}%` }}
                />
                <div
                  className="absolute top-0 bottom-0 left-0 bg-white rounded-full"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-white/55">
                <span>{formatTime(current.currentTime)}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setShowQualityPopover(!showQualityPopover)}
                    className="liquid-pill px-2.5 py-0.5 rounded-full text-[10px] font-semibold text-white/85 flex items-center gap-1"
                  >
                    {current.bitrateKbps ? `AAC · ${current.bitrateKbps} kbps` : "Auto-DJ"}
                  </button>
                  <button
                    onClick={() => setTopMode("decks")}
                    className="liquid-pill-active px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white flex items-center gap-1"
                  >
                    <Disc3 className="w-3 h-3" />
                    DJ Decks
                  </button>
                </div>
                <span>-{formatTime(Math.max(0, dur - current.currentTime))}</span>
              </div>

              {showQualityPopover && (
                <div className="mt-2 liquid-glass-dark rounded-2xl p-3 text-xs space-y-1.5">
                  <div className="font-bold flex items-center justify-between">
                    <span>Audio Quality &amp; Hook Cue</span>
                    <button
                      onClick={() => {
                        djEngine.jumpToHook(activeDeck);
                        setShowQualityPopover(false);
                      }}
                      className="text-amber-300 font-bold flex items-center gap-1"
                    >
                      <Zap className="w-3 h-3" /> Jump Hook
                    </button>
                  </div>
                  <div className="text-white/65">
                    Stream: {current.bitrateKbps || 128} kbps AAC · 44.1 kHz · 256 KiB Chunked Proxy
                  </div>
                </div>
              )}
            </div>

            {/* Cupertino Transport + Golden Sparkle */}
            <div className="mt-6 flex items-center justify-center gap-9">
              <button
                onClick={() => djEngine.seek(activeDeck, Math.max(0, current.currentTime - 15))}
                className="w-12 h-12 rounded-full flex items-center justify-center text-white active:scale-90 transition"
              >
                <Rewind className="w-8 h-8 fill-white" />
              </button>

              <button
                onClick={() => djEngine.togglePlay(activeDeck)}
                className="relative w-16 h-16 rounded-full flex items-center justify-center text-white active:scale-90 transition"
              >
                {current.isPlaying ? (
                  <Pause className="w-11 h-11 fill-white" />
                ) : (
                  <Play className="w-11 h-11 fill-white ml-1" />
                )}
                {settings.autoDjEnabled && (
                  <Sparkles className="w-4 h-4 text-amber-400 fill-amber-400 absolute top-1 right-1" />
                )}
              </button>

              <button
                onClick={() => djEngine.skipNext()}
                className="w-12 h-12 rounded-full flex items-center justify-center text-white active:scale-90 transition"
              >
                <FastForward className="w-8 h-8 fill-white" />
              </button>
            </div>

            {/* Speaker Volume */}
            <div className="mt-6 flex items-center gap-3">
              <VolumeX className="w-4 h-4 text-white/55 shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={masterVolume}
                onChange={(e) => djEngine.setMasterVolume(Number(e.target.value))}
                className="apple-slider flex-1"
              />
              <Volume2 className="w-4 h-4 text-white/55 shrink-0" />
            </div>

            {/* Bottom Utility Icons (PlayingUI.png) */}
            <div className="mt-6 flex items-center justify-between px-2">
              <button
                onClick={() => {
                  setShowQueue(false);
                  setShowLyrics(!showLyrics);
                }}
                className={`p-2 rounded-full ${showLyrics ? "text-[#FA2D48]" : "text-white/75"}`}
              >
                <MessageSquareQuote className="w-5 h-5" />
              </button>

              <button
                onClick={onOpenPartyRoom}
                className="flex flex-col items-center text-white/75 hover:text-white"
              >
                <Radio className={`w-4 h-4 ${roomCode ? "text-[#FA2D48]" : ""}`} />
                <span className="text-[10px] mt-0.5 font-medium">
                  {roomCode ? `Room ${roomCode}` : sleepRemainingSec ? `Sleep ${Math.ceil(sleepRemainingSec / 60)}m` : "PikaDJ Audio"}
                </span>
              </button>

              <button
                onClick={() => {
                  setShowLyrics(false);
                  setShowQueue(!showQueue);
                }}
                className={`p-2 rounded-full ${showQueue ? "text-[#FA2D48]" : "text-white/75"}`}
              >
                <ListMusic className="w-5 h-5" />
              </button>
            </div>

            {standby.track && (
              <div className="mt-4 liquid-glass rounded-2xl p-2.5 flex items-center gap-3">
                <img src={standby.track.thumbnail} alt="" className="w-9 h-9 rounded-lg object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] text-sky-400 font-bold uppercase">
                    Cued on Deck {standby.id}
                  </div>
                  <div className="text-xs font-semibold truncate">{standby.track.title}</div>
                </div>
                <button
                  onClick={() => djEngine.skipNext()}
                  className="liquid-pill px-3 py-1 rounded-full text-xs font-bold"
                >
                  Mix Now
                </button>
              </div>
            )}

            {showLyrics && (
              <div className="mt-4 liquid-glass-dark rounded-3xl p-4 max-h-72 overflow-y-auto">
                <h3 className="text-xs font-bold uppercase tracking-wider text-white/55 mb-2">
                  Lyrics
                </h3>
                {lyricsLoading ? (
                  <p className="text-sm text-white/60 animate-pulse">Loading lyrics...</p>
                ) : lyrics ? (
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-white/90">
                    {lyrics}
                  </pre>
                ) : (
                  <p className="text-sm text-white/55">Lyrics unavailable for this track.</p>
                )}
              </div>
            )}

            {showQueue && (
              <div className="mt-4 liquid-glass-dark rounded-3xl p-4 max-h-72 overflow-y-auto space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-white/55">
                  Up Next ({queue.length})
                </h3>
                {queue.length === 0 ? (
                  <p className="text-xs text-white/55 py-2">Queue is empty.</p>
                ) : (
                  queue.slice(0, 15).map((q, idx) => (
                    <div
                      key={`${q.id}-${idx}`}
                      className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-white/10"
                    >
                      <img src={q.thumbnail} alt="" className="w-9 h-9 rounded-lg object-cover" />
                      <div
                        className="min-w-0 flex-1 cursor-pointer"
                        onClick={() => djEngine.playTrackNow(q)}
                      >
                        <div className="text-xs font-semibold truncate">{q.title}</div>
                        <div className="text-[11px] text-white/55 truncate">
                          {q.artists.join(", ")}
                        </div>
                      </div>
                      <button
                        onClick={() => djEngine.removeFromQueue(q.id)}
                        className="p-1.5 text-white/45 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: PikaMusic Video Mode */}
      {topMode === "video" && track && (
        <div className="mt-6 px-4 max-w-2xl mx-auto space-y-4">
          {track.localUrl ? (
            <div className="aspect-video rounded-3xl liquid-glass flex items-center justify-center text-sm text-white/60">
              Video mode is available for YouTube Music tracks.
            </div>
          ) : (
            <div className="aspect-video rounded-3xl overflow-hidden liquid-glass shadow-2xl">
              <iframe
                title={track.title}
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(track.id)}?autoplay=0&rel=0`}
                className="w-full h-full border-0"
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            </div>
          )}
          <div className="px-2">
            <h2 className="text-lg font-bold">{track.title}</h2>
            <p className="text-sm text-white/65">{track.artists.join(", ")}</p>
          </div>
        </div>
      )}

      {/* MODE 3: Dual-Deck Pro Mixer */}
      {topMode === "decks" && (
        <div className="mt-5 px-4 max-w-4xl mx-auto space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[deckA, deckB].map((d) => {
              const isA = d.id === "A";
              const isLive = activeDeck === d.id;
              return (
                <div
                  key={d.id}
                  className={`liquid-glass-dark rounded-3xl p-4 border ${
                    isLive ? "border-[#FA2D48]/50" : "border-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${
                        isA ? "bg-[#FA2D48]/20 text-[#FA2D48]" : "bg-sky-400/20 text-sky-300"
                      }`}
                    >
                      DECK {d.id} {isLive ? "· LIVE" : "· STANDBY"}
                    </span>
                    {d.analysis && (
                      <span className="text-xs text-white/75 font-mono">
                        {Math.round(d.analysis.bpm * d.playbackRate)} BPM · {d.analysis.camelot}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex items-center gap-3.5">
                    <div
                      className={`w-16 h-16 rounded-full overflow-hidden border-2 border-white/20 shrink-0 spin-vinyl ${
                        d.isPlaying ? "" : "spin-paused"
                      }`}
                    >
                      {d.track?.thumbnail ? (
                        <img src={d.track.thumbnail} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full bg-white/10 flex items-center justify-center">
                          <Disc3 className="w-6 h-6 text-white/30" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm truncate">{d.track?.title || "Empty Deck"}</div>
                      <div className="text-xs text-white/55 truncate">
                        {d.track?.artists.join(", ") || "Load from Home, Search, or Playlists"}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={() => djEngine.togglePlay(d.id)}
                          disabled={!d.track}
                          className="liquid-pill px-3 py-1 rounded-full text-xs font-semibold disabled:opacity-35"
                        >
                          {d.isPlaying ? "Pause" : "Play"}
                        </button>
                        {d.analysis && (
                          <button
                            onClick={() => djEngine.jumpToHook(d.id)}
                            className="liquid-pill px-2.5 py-1 rounded-full text-xs font-semibold text-amber-300"
                          >
                            Hook
                          </button>
                        )}
                        <button
                          onClick={() => djEngine.syncBpm(d.id)}
                          disabled={!d.track}
                          className="liquid-pill px-2.5 py-1 rounded-full text-xs font-semibold text-sky-300 disabled:opacity-35"
                        >
                          Sync BPM
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Interactive Waveform with Loop Highlight & Hot Cues */}
                  {(() => {
                    const durSec = d.duration || d.track?.durationSec || 210;
                    const progressFrac = durSec > 0 ? Math.min(1, d.currentTime / durSec) : 0;
                    const curve = d.analysis?.energyCurve;
                    const bars = 44;
                    return (
                      <div
                        className="mt-3 relative h-11 rounded-xl bg-black/35 px-1.5 py-1.5 flex items-center gap-[2px] cursor-pointer overflow-hidden"
                        onClick={(e) => {
                          if (!d.track) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                          djEngine.seek(d.id, ratio * durSec);
                        }}
                      >
                        {d.loopActive && durSec > 0 && (
                          <div
                            className="absolute top-0 bottom-0 bg-emerald-400/25 border-x border-emerald-400/70 pointer-events-none"
                            style={{
                              left: `${(d.loopStartSec / durSec) * 100}%`,
                              width: `${Math.max(2, ((d.loopEndSec - d.loopStartSec) / durSec) * 100)}%`,
                            }}
                          />
                        )}
                        {Array.from({ length: bars }).map((_, idx) => {
                          const frac = idx / bars;
                          const amp =
                            curve && curve.length > 0
                              ? Math.max(0.18, (curve[Math.floor(frac * curve.length)] || 80) / 255)
                              : 0.28 + 0.55 * Math.abs(Math.sin(idx * 0.45 + (d.id === "A" ? 0 : 1.3)));
                          const played = frac <= progressFrac;
                          return (
                            <div
                              key={idx}
                              className={`flex-1 rounded-full transition-colors ${
                                played
                                  ? d.id === "A"
                                    ? "bg-[#FA2D48]"
                                    : "bg-sky-400"
                                  : "bg-white/20"
                              }`}
                              style={{ height: `${Math.round(amp * 100)}%` }}
                            />
                          );
                        })}
                        {durSec > 0 &&
                          d.hotCues.map((cue, slot) =>
                            cue ? (
                              <div
                                key={slot}
                                className="absolute top-0 bottom-0 w-[2px] bg-amber-300 pointer-events-none"
                                style={{ left: `${(cue.timeSec / durSec) * 100}%` }}
                              />
                            ) : null
                          )}
                      </div>
                    );
                  })()}

                  {/* Beat-Quantized Loops */}
                  <div className="mt-2.5 flex items-center gap-1">
                    <span className="text-[10px] font-bold text-white/45 mr-1">LOOP</span>
                    {[
                      { b: 0.5, label: "1/2" },
                      { b: 1, label: "1" },
                      { b: 2, label: "2" },
                      { b: 4, label: "4" },
                      { b: 8, label: "8" },
                    ].map((lp) => {
                      const active = d.loopActive && Math.abs(d.loopBeats - lp.b) < 0.05;
                      return (
                        <button
                          key={lp.label}
                          disabled={!d.track}
                          onClick={() => djEngine.toggleLoop(d.id, lp.b)}
                          className={`flex-1 py-1 rounded-lg text-[10px] font-bold disabled:opacity-30 ${
                            active
                              ? "bg-emerald-500 text-black"
                              : "bg-white/10 text-white/80 hover:bg-white/15"
                          }`}
                        >
                          {lp.label}
                        </button>
                      );
                    })}
                    <button
                      disabled={!d.loopActive}
                      onClick={() => djEngine.exitLoop(d.id)}
                      className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#FA2D48]/25 text-[#FA2D48] disabled:opacity-30"
                    >
                      EXIT
                    </button>
                  </div>

                  {/* 4 Hot Cue Pads */}
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {[0, 1, 2, 3].map((slot) => {
                      const cue = d.hotCues[slot];
                      return (
                        <button
                          key={slot}
                          disabled={!d.track}
                          onClick={() => djEngine.triggerOrSetHotCue(d.id, slot)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            djEngine.clearHotCue(d.id, slot);
                          }}
                          title={cue ? "Click to jump · Right-click to clear" : "Click to set Hot Cue"}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-bold border disabled:opacity-30 ${
                            cue
                              ? "bg-amber-400/20 border-amber-300/60 text-amber-200"
                              : "bg-white/5 border-white/10 text-white/55"
                          }`}
                        >
                          <div>{cue ? cue.label : `CUE ${slot + 1}`}</div>
                          <div className="text-[9px] opacity-75">
                            {cue ? formatTime(cue.timeSec) : "Set"}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live Performance FX */}
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: "REVERB", label: "REVERB" },
                        { id: "DELAY", label: "DELAY" },
                        { id: "ECHO_FREEZE", label: "FREEZE" },
                        { id: "TAPE_STOP", label: "TAPE STOP" },
                      ] as { id: DjFxType; label: string }[]
                    ).map((fx) => {
                      const active = d.activeFx.includes(fx.id);
                      return (
                        <button
                          key={fx.id}
                          disabled={!d.track}
                          onClick={() => djEngine.toggleFx(d.id, fx.id)}
                          className={`py-1.5 rounded-lg text-[10px] font-bold disabled:opacity-30 ${
                            active
                              ? "bg-[#FA2D48] text-white"
                              : "bg-white/10 text-white/75 hover:bg-white/15"
                          }`}
                        >
                          {fx.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 grid grid-cols-4 gap-2.5 text-center">
                    {[
                      { label: "HIGH", val: d.eqHigh, min: -18, max: 9, fn: (v: number) => djEngine.setEq(d.id, "high", v) },
                      { label: "MID", val: d.eqMid, min: -18, max: 9, fn: (v: number) => djEngine.setEq(d.id, "mid", v) },
                      { label: "LOW", val: d.eqLow, min: -24, max: 9, fn: (v: number) => djEngine.setEq(d.id, "low", v) },
                      { label: "FILTER", val: d.filter, min: -1, max: 1, step: 0.05, fn: (v: number) => djEngine.setFilter(d.id, v) },
                    ].map((ctl) => (
                      <div key={ctl.label}>
                        <div className="text-[10px] text-white/55 mb-1">{ctl.label}</div>
                        <input
                          type="range"
                          min={ctl.min}
                          max={ctl.max}
                          step={ctl.step || 0.5}
                          value={ctl.val}
                          onChange={(e) => ctl.fn(Number(e.target.value))}
                          className="apple-slider w-full"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex items-center gap-2 text-[11px] text-white/60">
                    <span>Tempo {Math.round(d.playbackRate * 100)}%</span>
                    <input
                      type="range"
                      min={0.85}
                      max={1.15}
                      step={0.01}
                      value={d.playbackRate}
                      onChange={(e) => djEngine.setPlaybackRate(d.id, Number(e.target.value))}
                      className="apple-slider flex-1"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="liquid-glass-dark rounded-3xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-white/10">
              <button
                onClick={() => djEngine.toggleRecording()}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                  isRecording
                    ? "bg-[#FA2D48] text-white animate-pulse"
                    : "liquid-pill text-white/90"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isRecording ? "bg-white" : "bg-[#FA2D48]"}`} />
                <span>{isRecording ? `STOP REC · ${formatTime(recordedSec)}` : "REC LIVE MIX"}</span>
              </button>
              {lastMixUrl && !isRecording && (
                <a
                  href={lastMixUrl}
                  download={`PikaDJ_Mix_${Date.now()}.webm`}
                  className="px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-bold"
                >
                  Download Mix
                </a>
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-extrabold text-[#FA2D48]">DECK A</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={crossfader}
                onChange={(e) => djEngine.setCrossfader(Number(e.target.value))}
                className="crossfader-slider flex-1"
              />
              <span className="text-xs font-extrabold text-sky-400">DECK B</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={() => djEngine.skipNext()}
                disabled={transitionInFlight || queue.length === 0}
                className="px-4 py-2 rounded-full bg-white text-black font-bold text-xs flex items-center gap-1.5 disabled:opacity-40"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>{transitionInFlight ? "Mixing..." : "Auto-Mix Next"}</span>
              </button>

              <div className="flex flex-wrap gap-1.5">
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => djEngine.updateSettings({ preferredStyle: s.id })}
                    className={`px-3 py-1 rounded-full text-xs font-medium ${
                      settings.preferredStyle === s.id
                        ? "liquid-pill-active text-white"
                        : "liquid-pill text-white/75"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODE 4: Party TV Visualizer */}
      {topMode === "tv" && track && (
        <div className="mt-6 px-6 max-w-3xl mx-auto text-center space-y-6">
          <div className="relative mx-auto w-56 h-56 sm:w-64 sm:h-64 rounded-[36px] overflow-hidden liquid-glass shadow-2xl">
            <div
              className="absolute -inset-8 blur-3xl opacity-60 pointer-events-none"
              style={{ background: glowColor }}
            />
            <img src={track.thumbnail} alt="" className="relative w-full h-full object-cover" />
          </div>

          <div>
            <div className="inline-flex items-center gap-2 liquid-pill px-4 py-1 rounded-full text-xs font-bold text-amber-300 mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              {current.analysis ? `${current.analysis.bpm} BPM · ${current.analysis.camelot}` : "Auto-DJ"}
              {roomCode ? ` · JOIN CODE: ${roomCode}` : ""}
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight">{track.title}</h2>
            <p className="text-lg text-white/70 mt-1">{track.artists.join(", ")}</p>
          </div>

          <canvas ref={canvasRef} width={640} height={150} className="w-full h-36 rounded-3xl" />

          {queue[0] && (
            <div className="liquid-glass rounded-full px-5 py-2.5 inline-flex items-center gap-3 text-sm">
              <span className="text-white/55 text-xs uppercase font-bold">Up Next</span>
              <span className="font-semibold">{queue[0].title}</span>
              <span className="text-white/55">· {queue[0].artists[0]}</span>
            </div>
          )}
        </div>
      )}

      {/* Full PikaMusic Settings Modal: Transitions / 10-Band EQ / Sleep Timer / Liquid Glass */}
      {showSettings && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setShowSettings(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md liquid-glass-dark rounded-[28px] p-5 space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: "dj", label: "Auto-DJ" },
                    { id: "eq", label: "10-Band EQ" },
                    { id: "glass", label: "Liquid Glass" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setSettingsTab(t.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold ${
                      settingsTab === t.id ? "liquid-pill-active" : "liquid-pill text-white/70"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setShowSettings(false)}
                className="w-8 h-8 rounded-full liquid-pill flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {settingsTab === "dj" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: "autoDjEnabled" as const, label: "Auto-DJ Mix" },
                    { key: "hookFirstMode" as const, label: "Jump to Hook" },
                    { key: "beatSyncEnabled" as const, label: "Beat-Sync Tempo" },
                    { key: "creativeFxEnabled" as const, label: "Creative DSP FX" },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      onClick={() =>
                        djEngine.updateSettings({ [opt.key]: !settings[opt.key] })
                      }
                      className={`py-2.5 px-3 rounded-2xl text-xs font-bold ${
                        settings[opt.key] ? "liquid-pill-active text-white" : "liquid-pill text-white/75"
                      }`}
                    >
                      {opt.label}: {settings[opt.key] ? "ON" : "OFF"}
                    </button>
                  ))}
                </div>

                <div>
                  <div className="flex justify-between text-xs text-white/70 mb-1">
                    <span>Crossfade Duration</span>
                    <span>{settings.crossfadeSec}s</span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={16}
                    step={1}
                    value={settings.crossfadeSec}
                    onChange={(e) =>
                      djEngine.updateSettings({ crossfadeSec: Number(e.target.value) })
                    }
                    className="apple-slider w-full"
                  />
                </div>

                <div>
                  <div className="text-xs text-white/70 mb-2 flex items-center gap-1.5 font-semibold">
                    <Moon className="w-3.5 h-3.5 text-sky-400" />
                    Sleep Timer
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: "Off", mins: null },
                      { label: "15m", mins: 15 },
                      { label: "30m", mins: 30 },
                      { label: "45m", mins: 45 },
                      { label: "60m", mins: 60 },
                    ].map((st) => (
                      <button
                        key={st.label}
                        onClick={() => djEngine.setSleepTimer(st.mins)}
                        className="liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold"
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {settingsTab === "eq" && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(EQ_PRESETS).map(([name, vals]) => (
                    <button
                      key={name}
                      onClick={() => djEngine.applyEqPreset(vals)}
                      className="liquid-pill px-3 py-1 rounded-full text-xs font-semibold"
                    >
                      {name}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-5 gap-3">
                  {EQ_LABELS.map((lbl, idx) => (
                    <div key={lbl} className="text-center">
                      <div className="text-[10px] text-white/55 mb-1">{lbl}</div>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={eqGains[idx] || 0}
                        onChange={(e) => djEngine.setMasterEqBand(idx, Number(e.target.value))}
                        className="apple-slider w-full"
                      />
                      <div className="text-[10px] text-white/70 mt-0.5">
                        {eqGains[idx] > 0 ? `+${eqGains[idx]}` : eqGains[idx]}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {settingsTab === "glass" && (
              <div className="space-y-4">
                <div className="text-xs text-white/65 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#FA2D48]" />
                  PikaMusic Liquid Glass Surface Tuning
                </div>
                <div>
                  <div className="flex justify-between text-xs text-white/70 mb-1">
                    <span>Glass Surface Opacity</span>
                    <span>{Math.round(glassOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.06}
                    max={0.28}
                    step={0.01}
                    value={glassOpacity}
                    onChange={(e) => onChangeGlass(Number(e.target.value), glassBlur)}
                    className="apple-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-white/70 mb-1">
                    <span>Refractive Blur Radius</span>
                    <span>{glassBlur}px</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={34}
                    step={2}
                    value={glassBlur}
                    onChange={(e) => onChangeGlass(glassOpacity, Number(e.target.value))}
                    className="apple-slider w-full"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
