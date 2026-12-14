import React, { useState } from "react";
import {
  Sparkles,
  Play,
  Disc3,
  ChevronRight,
  Zap,
  SlidersHorizontal,
  Settings,
} from "lucide-react";
import type { HomeChip, HomeSection, TrackItem } from "../types";

interface HomeViewProps {
  chips: HomeChip[];
  activeChip: string;
  sections: HomeSection[];
  loading: boolean;
  onSelectChip: (chip: HomeChip) => void;
  onPlayTrack: (track: TrackItem, sectionItems: TrackItem[]) => void;
  onOpenPlaylist: (item: TrackItem) => void;
  onLaunchNauxParty: (opts: {
    languages: string[];
    energy: "chill" | "groove" | "peak";
    hookFirst: boolean;
  }) => void;
  onOpenPartyRoom: () => void;
  onOpenSettings: () => void;
  onOpenDjConsole: () => void;
  roomCode: string | null;
}

const LANGUAGES = [
  "Hindi",
  "Punjabi",
  "English",
  "Desi Hip-Hop",
  "Bollywood Retro",
  "Bhojpuri",
  "Tamil",
  "Sufi",
  "EDM",
];

export const HomeView: React.FC<HomeViewProps> = ({
  chips,
  activeChip,
  sections,
  loading,
  onSelectChip,
  onPlayTrack,
  onOpenPlaylist,
  onLaunchNauxParty,
  onOpenPartyRoom,
  onOpenSettings,
  onOpenDjConsole,
  roomCode,
}) => {
  const [showBuilder, setShowBuilder] = useState(false);
  const [selectedLangs, setSelectedLangs] = useState<string[]>(["Hindi", "Punjabi"]);
  const [energy, setEnergy] = useState<"chill" | "groove" | "peak">("peak");
  const [hookFirst, setHookFirst] = useState(true);

  const toggleLang = (lang: string) => {
    setSelectedLangs((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((l) => l !== lang)
          : prev
        : [...prev, lang]
    );
  };

  const heroSection = sections[0];
  const secondSection = sections[1];
  const restSections = sections.slice(2);

  return (
    <div className="pb-40 px-4 sm:px-6 max-w-5xl mx-auto animate-apple-page">
      {/* PikaMusic HomeUI Header: Bold Home + AI Mix + Settings + Avatar */}
      <div className="flex items-center justify-between pt-5 pb-2.5">
        <h1 className="text-[34px] font-extrabold tracking-tight text-white leading-none">
          Home
        </h1>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowBuilder(!showBuilder)}
            className={`ios-press liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 ${
              showBuilder ? "liquid-pill-active text-white" : "text-white/90"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>AI Party Mix</span>
          </button>

          <button
            onClick={onOpenSettings}
            className="ios-press w-9 h-9 rounded-full liquid-glass flex items-center justify-center text-white/90 hover:text-white"
            aria-label="Settings"
            title="PikaDJ Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenPartyRoom}
            className="ios-press w-9 h-9 rounded-full liquid-glass overflow-hidden flex items-center justify-center border border-white/20 relative"
            title={roomCode ? `Party Room ${roomCode}` : "Open Party Room"}
          >
            <img src="/pikadj-icon.png" alt="PikaDJ" className="w-full h-full object-cover" />
            {roomCode && (
              <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-[#FA2D48] ring-2 ring-[#121212]" />
            )}
          </button>
        </div>
      </div>

      {/* PikaMusic Horizontal Frosted Filter Chips + 1-Tap DJ Remix Console */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-2">
        <button
          onClick={() => onSelectChip({ title: "All" })}
          className={`ios-press shrink-0 px-4 py-1.5 rounded-full text-[13px] font-semibold transition ${
            activeChip === "All"
              ? "liquid-pill-active text-white"
              : "liquid-pill text-white/85"
          }`}
        >
          All
        </button>
        <button
          onClick={onOpenDjConsole}
          className="ios-press shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-bold bg-gradient-to-r from-[#FA2D48]/90 to-sky-500/80 text-white border border-white/25 shadow flex items-center gap-1.5"
        >
          <Disc3 className="w-3.5 h-3.5" />
          <span>DJ Console</span>
        </button>
        {chips.map((chip) => (
          <button
            key={chip.title}
            onClick={() => onSelectChip(chip)}
            className={`shrink-0 px-4 py-1.5 rounded-full text-[13px] font-semibold transition ${
              activeChip === chip.title
                ? "liquid-pill-active text-white"
                : "liquid-pill text-white/85"
            }`}
          >
            {chip.title}
          </button>
        ))}
      </div>

      {/* Collapsible NAUX-style AI Party DJ Builder */}
      {showBuilder && (
        <div className="mt-3 mb-5 liquid-glass-dark rounded-[26px] p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#FA2D48]" />
                NAUX-Style Auto-DJ Generator
              </h2>
              <p className="text-[11px] text-white/55">
                Pick languages, party energy &amp; hook-first drops
              </p>
            </div>
            <button
              onClick={() => setHookFirst(!hookFirst)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 ${
                hookFirst ? "liquid-pill-active" : "liquid-pill text-white/70"
              }`}
            >
              <Zap className="w-3 h-3" />
              Hook-First {hookFirst ? "ON" : "OFF"}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {LANGUAGES.map((lang) => {
              const active = selectedLangs.includes(lang);
              return (
                <button
                  key={lang}
                  onClick={() => toggleLang(lang)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                    active
                      ? "bg-white text-black font-semibold"
                      : "liquid-pill text-white/80"
                  }`}
                >
                  {lang}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "chill", label: "Warming Up" },
                  { id: "groove", label: "Peak" },
                  { id: "peak", label: "Only Bangers" },
                ] as const
              ).map((e) => (
                <button
                  key={e.id}
                  onClick={() => setEnergy(e.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
                    energy === e.id
                      ? "liquid-pill-active text-white"
                      : "liquid-pill text-white/70"
                  }`}
                >
                  {e.label}
                </button>
              ))}
            </div>

            <button
              onClick={() =>
                onLaunchNauxParty({
                  languages: selectedLangs,
                  energy,
                  hookFirst,
                })
              }
              className="px-5 py-2 rounded-full bg-white text-black font-bold text-xs flex items-center gap-1.5 shadow-lg hover:scale-[1.02] transition"
            >
              <Disc3 className="w-3.5 h-3.5" />
              Start Auto-DJ Set
            </button>
          </div>
        </div>
      )}

      {loading && sections.length === 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 mt-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="liquid-glass rounded-[24px] aspect-[3/4] animate-pulse bg-white/5"
            />
          ))}
        </div>
      )}

      {/* Top Picks for You — Tall Editorial Portrait Cards (HomeUI.png) */}
      {heroSection && (
        <section className="mt-3">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[19px] font-bold tracking-tight flex items-center gap-1 text-white">
              {heroSection.title}
              <ChevronRight className="w-5 h-5 text-white/55" />
            </h2>
          </div>

          <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2">
            {heroSection.items.map((item) => {
              const songsInSec = heroSection.items.filter((i) => i.kind === "song");
              return (
                <div
                  key={`${heroSection.title}-${item.id}`}
                  onClick={() =>
                    item.kind === "song"
                      ? onPlayTrack(item, songsInSec)
                      : onOpenPlaylist(item)
                  }
                  className="shrink-0 w-[178px] sm:w-[200px] rounded-[24px] overflow-hidden liquid-glass cursor-pointer group relative"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden">
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      loading="lazy"
                    />
                    {/* Frosted bottom editorial strip matching HomeUI.png */}
                    <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/90 via-black/65 to-transparent backdrop-blur-[2px]">
                      <div className="font-semibold text-[13px] text-white line-clamp-1">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-white/70 line-clamp-1 mt-0.5">
                        {item.artists.join(", ")}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Second Section with PikaMusic Avatar/Subheader style (HomeUI.png) */}
      {secondSection && (
        <section className="mt-6">
          <div
            onClick={() => setShowBuilder(true)}
            className="flex items-center gap-2.5 mb-3 cursor-pointer"
          >
            <div className="w-9 h-9 rounded-full liquid-glass flex items-center justify-center bg-[#FA2D48]/20 text-[#FA2D48]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-white/55 font-medium">
                {secondSection.subtitle || "Curated for Auto-DJ"}
              </div>
              <h2 className="text-[17px] font-bold tracking-tight flex items-center gap-1 leading-tight">
                {secondSection.title}
                <ChevronRight className="w-4 h-4 text-white/55" />
              </h2>
            </div>
          </div>

          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
            {secondSection.items.map((item) => {
              const songsInSec = secondSection.items.filter((i) => i.kind === "song");
              return (
                <div
                  key={`${secondSection.title}-${item.id}`}
                  onClick={() =>
                    item.kind === "song"
                      ? onPlayTrack(item, songsInSec)
                      : onOpenPlaylist(item)
                  }
                  className="shrink-0 w-[142px] sm:w-[164px] cursor-pointer group"
                >
                  <div className="relative aspect-square rounded-[20px] overflow-hidden liquid-glass">
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                      <div className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shadow-lg">
                        <Play className="w-4 h-4 fill-black ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <div className="mt-1.5 font-medium text-[13px] text-white line-clamp-1">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-white/55 line-clamp-1">
                    {item.artists.join(", ")}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Remaining InnerTube Carousels */}
      {restSections.map((section) => {
        const songsInSec = section.items.filter((i) => i.kind === "song");
        return (
          <section key={section.title} className="mt-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[18px] font-bold tracking-tight flex items-center gap-1">
                {section.title}
                <ChevronRight className="w-4 h-4 text-white/55" />
              </h2>
            </div>
            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
              {section.items.map((item) => (
                <div
                  key={`${section.title}-${item.id}`}
                  onClick={() =>
                    item.kind === "song"
                      ? onPlayTrack(item, songsInSec)
                      : onOpenPlaylist(item)
                  }
                  className="shrink-0 w-[142px] sm:w-[164px] cursor-pointer group"
                >
                  <div className="relative aspect-square rounded-[20px] overflow-hidden liquid-glass">
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      loading="lazy"
                    />
                  </div>
                  <div className="mt-1.5 font-medium text-[13px] text-white line-clamp-1">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-white/55 line-clamp-1">
                    {item.artists.join(", ")}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
};
