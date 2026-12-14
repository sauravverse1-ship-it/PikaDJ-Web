import React, { useEffect, useRef } from "react";
import {
  Home,
  Radio,
  Library,
  LayoutGrid,
  Search,
  Play,
  Pause,
  SkipForward,
} from "lucide-react";
import type { DeckSnapshot } from "../types";
import { djEngine } from "../audio/djAudioEngine";

export type NavTab = "home" | "radio" | "library" | "explore" | "search" | "dj" | "party" | "settings";

interface MiniPlayerDockProps {
  activeTab: NavTab;
  isPlaylistOpen: boolean;
  onSelectTab: (tab: NavTab) => void;
  activeDeck: DeckSnapshot;
  onOpenNowPlaying: () => void;
  onTogglePlay: () => void;
  onSkipNext: () => void;
}

export const MiniPlayerDock: React.FC<MiniPlayerDockProps> = ({
  activeTab,
  isPlaylistOpen,
  onSelectTab,
  activeDeck,
  onOpenNowPlaying,
  onTogglePlay,
  onSkipNext,
}) => {
  const barsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let raf = 0;
    const renderBars = () => {
      if (barsRef.current) {
        const spectrum = djEngine.getSpectrum();
        const children = barsRef.current.children;
        for (let i = 0; i < children.length; i++) {
          const val = activeDeck.isPlaying ? spectrum[i * 2] || 22 : 8;
          const h = Math.max(4, Math.min(20, (val / 255) * 20));
          (children[i] as HTMLElement).style.height = `${h}px`;
        }
      }
      raf = requestAnimationFrame(renderBars);
    };
    raf = requestAnimationFrame(renderBars);
    return () => cancelAnimationFrame(raf);
  }, [activeDeck.isPlaying]);

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: "home", label: "Home", icon: <Home className="w-[18px] h-[18px]" /> },
    { id: "radio", label: "Radio", icon: <Radio className="w-[18px] h-[18px]" /> },
    { id: "library", label: "Library", icon: <Library className="w-[18px] h-[18px]" /> },
    { id: "explore", label: "Explore", icon: <LayoutGrid className="w-[18px] h-[18px]" /> },
    { id: "search", label: "Search", icon: <Search className="w-[18px] h-[18px]" /> },
  ];

  if (activeTab === "dj") return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none px-3 pb-3 sm:pb-4 flex flex-col items-center gap-2">
      {activeDeck.track && (
        <div className="pointer-events-auto w-full max-w-lg flex items-center gap-2">
          {isPlaylistOpen && (
            <button
              onClick={() => onSelectTab("home")}
              className="w-12 h-12 rounded-full liquid-glass-dark flex items-center justify-center text-[#FA2D48] shrink-0"
              aria-label="Home"
            >
              <Home className="w-5 h-5" />
            </button>
          )}

          <div
            onClick={onOpenNowPlaying}
            className="flex-1 liquid-glass-dark rounded-full px-3 py-2 flex items-center gap-2.5 cursor-pointer hover:border-white/25 transition min-w-0"
          >
            <img
              src={activeDeck.track.thumbnail}
              alt={activeDeck.track.title}
              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/15"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-white truncate">
                {activeDeck.track.title}
              </div>
              <div className="text-[11px] text-white/60 truncate">
                {activeDeck.error
                  ? activeDeck.error
                  : activeDeck.loading
                    ? "Buffering Auto-DJ..."
                    : activeDeck.track.artists.join(", ")}
              </div>
            </div>

            <div ref={barsRef} className="hidden xs:flex items-center gap-[2px] h-5 px-1">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div
                  key={idx}
                  className="w-[2px] rounded-full bg-white/80 transition-all duration-75"
                  style={{ height: "6px" }}
                />
              ))}
            </div>

            <button
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
              className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center text-white shrink-0"
              aria-label={activeDeck.isPlaying ? "Pause" : "Play"}
            >
              {activeDeck.isPlaying ? (
                <Pause className="w-5 h-5 fill-white" />
              ) : (
                <Play className="w-5 h-5 fill-white ml-0.5" />
              )}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onSkipNext();
              }}
              className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center text-white/90 shrink-0"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4 fill-white/90" />
            </button>
          </div>
        </div>
      )}

      {/* PikaMusic Liquid Glass Bottom Tab Capsule with Crimson Active Puck */}
      <nav className="pointer-events-auto w-full max-w-lg liquid-glass-dark rounded-full p-1.5 flex items-center justify-around">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 px-3.5 sm:px-5 py-1.5 rounded-full transition ${
                active
                  ? "text-[#FA2D48] bg-[#FA2D48]/18 shadow-[0_0_18px_rgba(250,45,72,0.28)]"
                  : "text-white/70 hover:text-white"
              }`}
            >
              {item.icon}
              <span className="text-[10px] font-semibold">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
