import React, { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Sparkles,
  Sliders,
  Disc3,
  Palette,
  Volume2,
  Moon,
  Radio,
  Info,
  Trash2,
  Waves,
} from "lucide-react";
import type { DjSettings, TransitionStyle } from "../types";
import { djEngine } from "../audio/djAudioEngine";

interface SettingsViewProps {
  settings: DjSettings;
  eqGains: number[];
  masterVolume: number;
  sleepRemainingSec: number | null;
  glassOpacity: number;
  glassBlur: number;
  onChangeGlass: (opacity: number, blur: number) => void;
  onBack: () => void;
  onOpenDjConsole: () => void;
  onOpenAiDjSet: () => void;
  onClearLocalCache: () => void;
}

type SettingsSubPage = "hub" | "appearance" | "transitions" | "eq" | "playback" | "about";

const EQ_LABELS = ["32", "64", "125", "250", "500", "1K", "2K", "4K", "8K", "16K"];
const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Club DJ": [6, 5, 3, 1, 0, 0, 1, 3, 5, 4],
  "Bass Boost": [8, 7, 5, 2, 0, 0, 0, 1, 1, 2],
  "Vocal Clear": [-2, -1, 0, 2, 4, 5, 4, 3, 1, 0],
};

const STYLES: { id: TransitionStyle | "AUTO"; label: string; desc: string }[] = [
  { id: "AUTO", label: "Auto-DJ (PikaDJ)", desc: "Adaptive phrase, key & beat-matched transitions" },
  { id: "REVERB_BLOOM", label: "Reverb Bloom", desc: "Lush hall wash across phrase handoff" },
  { id: "DELAY_BLEND", label: "Delay Blend", desc: "Tempo-locked ping-pong echo bridge" },
  { id: "ECHO_FREEZE", label: "Echo Freeze", desc: "Stalls outgoing delay feedback while dropping next track" },
  { id: "TAPE_STOP", label: "Tape Stop", desc: "Turntable vinyl brake slowdown into incoming hook" },
  { id: "TRANSPARENT", label: "Transparent Crossfade", desc: "Clean equal-power blend with bass swap" },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  eqGains,
  masterVolume,
  sleepRemainingSec,
  glassOpacity,
  glassBlur,
  onChangeGlass,
  onBack,
  onOpenDjConsole,
  onOpenAiDjSet,
  onClearLocalCache,
}) => {
  const [subPage, setSubPage] = useState<SettingsSubPage>("hub");
  const [query, setQuery] = useState("");
  const [cleared, setCleared] = useState(false);

  const q = query.trim().toLowerCase();

  const matches = (keywords: string) =>
    !q || keywords.toLowerCase().includes(q);

  const titleMap: Record<SettingsSubPage, string> = {
    hub: "Settings",
    appearance: "Appearance & Glass",
    transitions: "Song Transitions & DJ",
    eq: "Equalizer",
    playback: "Player & Audio",
    about: "About PikaDJ",
  };

  return (
    <div className="pb-40 px-4 sm:px-6 max-w-2xl mx-auto pt-4 animate-apple-page">
      {/* PikaMusic iOS Top Header */}
      <div className="flex items-center gap-2 mb-3">
        <button
          onClick={() => (subPage === "hub" ? onBack() : setSubPage("hub"))}
          className="ios-press px-2.5 py-1.5 rounded-full liquid-pill text-xs font-semibold flex items-center gap-1 text-[#FA2D48]"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{subPage === "hub" ? "Home" : "Settings"}</span>
        </button>
      </div>

      <h1 className="text-[32px] font-extrabold tracking-tight text-white mb-4">
        {titleMap[subPage]}
      </h1>

      {subPage === "hub" && (
        <div className="space-y-5">
          {/* iOS Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings"
              className="w-full rounded-2xl bg-[#1C1C1E]/90 border border-white/10 pl-10 pr-4 py-2.5 text-sm text-white placeholder-white/45 outline-none focus:border-white/25"
            />
          </div>

          {/* Pro DJ Group */}
          {(matches("dj console decks crossfader loops cues") ||
            matches("song transitions auto dj mixing bpm") ||
            matches("ai dj set party mix")) && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-white/45">
                DJ Studio &amp; Transitions
              </div>
              <div className="rounded-[20px] bg-[#1C1C1E]/90 border border-white/10 overflow-hidden divide-y divide-white/[0.07]">
                {matches("dj console decks crossfader loops cues") && (
                  <SettingRow
                    icon={<Disc3 className="w-4 h-4 text-white" />}
                    iconBg="bg-[#FA2D48]"
                    title="DJ Remix Console"
                    subtitle="Dual decks, waveforms, loops, 4 hot cues, FX & mix recorder"
                    onClick={onOpenDjConsole}
                  />
                )}
                {matches("song transitions auto dj mixing bpm") && (
                  <SettingRow
                    icon={<Waves className="w-4 h-4 text-white" />}
                    iconBg="bg-sky-500"
                    title="Song Transitions & Auto-DJ"
                    subtitle={
                      settings.autoDjEnabled
                        ? `Active · ${settings.crossfadeSec}s · ${settings.preferredStyle}`
                        : "Off"
                    }
                    onClick={() => setSubPage("transitions")}
                  />
                )}
                {matches("ai dj set party mix") && (
                  <SettingRow
                    icon={<Sparkles className="w-4 h-4 text-white" />}
                    iconBg="bg-purple-500"
                    title="AI DJ Mix Generator"
                    subtitle="Create beat-matched party mixes"
                    onClick={onOpenAiDjSet}
                  />
                )}
              </div>
            </div>
          )}

          {/* Core PikaMusic Settings Group */}
          {(matches("appearance theme liquid glass blur") ||
            matches("equalizer eq bass bands") ||
            matches("player audio sleep timer volume") ||
            matches("storage cache clear") ||
            matches("about pikadj version")) && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-white/45">
                Player &amp; Design (PikaMusic)
              </div>
              <div className="rounded-[20px] bg-[#1C1C1E]/90 border border-white/10 overflow-hidden divide-y divide-white/[0.07]">
                {matches("appearance theme liquid glass blur") && (
                  <SettingRow
                    icon={<Palette className="w-4 h-4 text-white" />}
                    iconBg="bg-indigo-500"
                    title="Appearance & Liquid Glass"
                    subtitle={`Blur ${glassBlur}px · Glass ${(glassOpacity * 100).toFixed(0)}%`}
                    onClick={() => setSubPage("appearance")}
                  />
                )}
                {matches("equalizer eq bass bands") && (
                  <SettingRow
                    icon={<Sliders className="w-4 h-4 text-white" />}
                    iconBg="bg-amber-500"
                    title="10-Band Parametric Equalizer"
                    subtitle="Audio presets & master curve"
                    onClick={() => setSubPage("eq")}
                  />
                )}
                {matches("player audio sleep timer volume") && (
                  <SettingRow
                    icon={<Volume2 className="w-4 h-4 text-white" />}
                    iconBg="bg-teal-500"
                    title="Player, Quality & Sleep Timer"
                    subtitle={
                      sleepRemainingSec
                        ? `Sleep timer: ${Math.ceil(sleepRemainingSec / 60)}m left`
                        : "AAC 256 KiB Chunked Proxy"
                    }
                    onClick={() => setSubPage("playback")}
                  />
                )}
                {matches("storage cache clear") && (
                  <SettingRow
                    icon={<Trash2 className="w-4 h-4 text-white" />}
                    iconBg="bg-rose-600"
                    title={cleared ? "Local Cache Cleared" : "Clear Local Saved Queue & Cache"}
                    subtitle="Reset local starred/history cache without stopping audio"
                    onClick={() => {
                      onClearLocalCache();
                      setCleared(true);
                      setTimeout(() => setCleared(false), 1800);
                    }}
                  />
                )}
                {matches("about pikadj version") && (
                  <SettingRow
                    icon={<Info className="w-4 h-4 text-white" />}
                    iconBg="bg-zinc-600"
                    title="About PikaDJ"
                    subtitle="v1.0.0 · PikaMusic UI + Dual-Deck Remix Engine"
                    onClick={() => setSubPage("about")}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {subPage === "transitions" && (
        <div className="space-y-4">
          <div className="rounded-[20px] bg-[#1C1C1E]/90 border border-white/10 p-4 space-y-3">
            {[
              { key: "autoDjEnabled", label: "Auto-DJ Mixing", desc: "Beat & phrase-aligned transitions between songs" },
              { key: "beatSyncEnabled", label: "Beat Tempo Sync", desc: "Match incoming track BPM to outgoing deck" },
              { key: "hookFirstMode", label: "Hook-First Cueing", desc: "Cue incoming tracks near Chorus / Drop" },
              { key: "creativeFxEnabled", label: "Creative FX Transitions", desc: "Hall reverb, ping-pong delay, echo freeze & tape stop" },
            ].map((item) => {
              const on = Boolean(settings[item.key as keyof DjSettings]);
              return (
                <div key={item.key} className="flex items-center justify-between gap-3 py-1">
                  <div>
                    <div className="text-sm font-semibold">{item.label}</div>
                    <div className="text-xs text-white/50">{item.desc}</div>
                  </div>
                  <button
                    onClick={() => djEngine.updateSettings({ [item.key]: !on })}
                    className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 ${
                      on ? "bg-[#34C759]" : "bg-white/20"
                    }`}
                  >
                    <div
                      className={`w-6 h-6 rounded-full bg-white shadow transition-transform ${
                        on ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              );
            })}

            <div className="pt-2 border-t border-white/10">
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span>Crossfade Overlap</span>
                <span className="text-[#FA2D48]">{settings.crossfadeSec} seconds</span>
              </div>
              <input
                type="range"
                min={2}
                max={15}
                step={1}
                value={settings.crossfadeSec}
                onChange={(e) => djEngine.updateSettings({ crossfadeSec: Number(e.target.value) })}
                className="apple-slider w-full"
              />
            </div>
          </div>

          <div className="rounded-[20px] bg-[#1C1C1E]/90 border border-white/10 overflow-hidden divide-y divide-white/[0.07]">
            {STYLES.map((st) => {
              const active = settings.preferredStyle === st.id;
              return (
                <button
                  key={st.id}
                  onClick={() => djEngine.updateSettings({ preferredStyle: st.id })}
                  className="w-full px-4 py-3 text-left flex items-center justify-between hover:bg-white/5 transition"
                >
                  <div>
                    <div className="text-sm font-semibold">{st.label}</div>
                    <div className="text-xs text-white/50">{st.desc}</div>
                  </div>
                  {active && <span className="text-xs font-bold text-[#FA2D48]">Active</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {subPage === "appearance" && (
        <div className="rounded-[20px] bg-[#1C1C1E]/90 border border-white/10 p-5 space-y-5">
          <div>
            <div className="flex justify-between text-xs font-semibold mb-1.5">
              <span>Liquid Glass Surface Opacity</span>
              <span>{Math.round(glassOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.28}
              step={0.01}
              value={glassOpacity}
              onChange={(e) => onChangeGlass(Number(e.target.value), glassBlur)}
              className="apple-slider w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs font-semibold mb-1.5">
              <span>Liquid Glass Backdrop Blur</span>
              <span>{glassBlur}px</span>
            </div>
            <input
              type="range"
              min={8}
              max={36}
              step={2}
              value={glassBlur}
              onChange={(e) => onChangeGlass(glassOpacity, Number(e.target.value))}
              className="apple-slider w-full"
            />
          </div>
        </div>
      )}

      {subPage === "eq" && (
        <div className="rounded-[20px] bg-[#1C1C1E]/90 border border-white/10 p-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            {Object.entries(EQ_PRESETS).map(([name, gains]) => (
              <button
                key={name}
                onClick={() => djEngine.applyEqPreset(gains)}
                className="liquid-pill px-3.5 py-1.5 rounded-full text-xs font-semibold"
              >
                {name}
              </button>
            ))}
          </div>
          <div className="space-y-2.5">
            {EQ_LABELS.map((freq, idx) => (
              <div key={freq} className="flex items-center gap-3">
                <span className="w-10 text-xs font-bold text-white/60">{freq}Hz</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={eqGains[idx] ?? 0}
                  onChange={(e) => djEngine.setMasterEqBand(idx, Number(e.target.value))}
                  className="apple-slider flex-1"
                />
                <span className="w-12 text-right text-xs font-semibold text-white/80">
                  {(eqGains[idx] ?? 0) > 0 ? `+${eqGains[idx]}` : eqGains[idx] ?? 0} dB
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subPage === "playback" && (
        <div className="rounded-[20px] bg-[#1C1C1E]/90 border border-white/10 p-5 space-y-5">
          <div>
            <div className="flex justify-between text-xs font-semibold mb-1.5">
              <span>Master Output Volume</span>
              <span>{Math.round(masterVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={masterVolume}
              onChange={(e) => djEngine.setMasterVolume(Number(e.target.value))}
              className="apple-slider w-full"
            />
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 text-indigo-400" />
              Sleep Timer {sleepRemainingSec ? `(${Math.ceil(sleepRemainingSec / 60)}m active)` : "(Off)"}
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { m: null, label: "Off" },
                { m: 15, label: "15 min" },
                { m: 30, label: "30 min" },
                { m: 45, label: "45 min" },
                { m: 60, label: "60 min" },
              ].map((opt) => (
                <button
                  key={opt.label}
                  onClick={() => djEngine.setSleepTimer(opt.m)}
                  className="liquid-pill px-3.5 py-1.5 rounded-full text-xs font-semibold"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {subPage === "about" && (
        <div className="rounded-[20px] bg-[#1C1C1E]/90 border border-white/10 p-6 text-center space-y-3">
          <img
            src="/pikadj-icon.png"
            alt="PikaDJ"
            className="w-20 h-20 rounded-[22px] mx-auto shadow-xl border border-white/15"
          />
          <div className="text-xl font-extrabold">PikaDJ</div>
          <div className="text-xs text-white/60">
            Built directly on PikaMusic&apos;s Liquid Glass architecture &amp; InnerTube engine,
            enhanced with Dual-Deck Pro DJ mixing, beat loops, 4 hot cues, live FX &amp; recording.
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-[11px] font-semibold text-white/80">
            <Radio className="w-3.5 h-3.5 text-[#FA2D48]" />
            Version 1.0.0
          </div>
        </div>
      )}
    </div>
  );
};

interface SettingRowProps {
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  subtitle?: string;
  onClick: () => void;
}

const SettingRow: React.FC<SettingRowProps> = ({
  icon,
  iconBg,
  title,
  subtitle,
  onClick,
}) => (
  <button
    onClick={onClick}
    className="w-full px-4 py-3 flex items-center gap-3.5 text-left hover:bg-white/[0.06] active:bg-white/10 transition"
  >
    <div className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 shadow ${iconBg}`}>
      {icon}
    </div>
    <div className="min-w-0 flex-1">
      <div className="text-[14px] font-semibold text-white truncate">{title}</div>
      {subtitle && <div className="text-[12px] text-white/50 truncate">{subtitle}</div>}
    </div>
    <ChevronRight className="w-4 h-4 text-white/35 shrink-0" />
  </button>
);
