import React, { useMemo, useState } from "react";
import {
  ChevronLeft,
  Play,
  Shuffle,
  Search,
  Plus,
  MoreHorizontal,
  Share2,
  Check,
  ListPlus,
  Disc3,
} from "lucide-react";
import type { DeckId, PlaylistDetails, TrackItem } from "../types";

interface PlaylistViewProps {
  playlist: PlaylistDetails;
  onBack: () => void;
  onStartAutoDjSet: (tracks: TrackItem[], shuffled?: boolean) => void;
  onPlayTrack: (track: TrackItem, list: TrackItem[]) => void;
  onLoadToDeck: (deck: DeckId, track: TrackItem) => void;
  onQueueNext: (track: TrackItem) => void;
  onQueueAll: (tracks: TrackItem[]) => void;
}

function formatDuration(sec: number | null): string {
  if (!sec || !Number.isFinite(sec)) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export const PlaylistView: React.FC<PlaylistViewProps> = ({
  playlist,
  onBack,
  onStartAutoDjSet,
  onPlayTrack,
  onLoadToDeck,
  onQueueNext,
  onQueueAll,
}) => {
  const [filter, setFilter] = useState("");
  const [menuSongId, setMenuSongId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const filteredSongs = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return playlist.songs;
    return playlist.songs.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.artists.some((a) => a.toLowerCase().includes(q))
    );
  }, [playlist.songs, filter]);

  const totalSec = useMemo(
    () => playlist.songs.reduce((acc, s) => acc + (s.durationSec || 195), 0),
    [playlist.songs]
  );
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  const durLabel =
    hours > 0
      ? `${hours}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`
      : `${mins}:${secs.toString().padStart(2, "0")}`;

  return (
    <div className="pb-40 max-w-2xl mx-auto min-h-screen animate-apple-page">
      {/* PikaMusic AlbumUI.png Full-Bleed 2x2 Hero Collage */}
      <div className="relative h-[400px] sm:h-[430px] overflow-hidden">
        {playlist.songs.length >= 4 ? (
          <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
            {playlist.songs.slice(0, 4).map((s, idx) => (
              <img
                key={`${s.id}-${idx}`}
                src={s.thumbnail}
                alt=""
                className="w-full h-full object-cover"
              />
            ))}
          </div>
        ) : (
          <img
            src={playlist.thumbnail}
            alt={playlist.title}
            className="w-full h-full object-cover"
          />
        )}

        {/* Smooth Apple Music vertical fade into dark page */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/25 to-[#121216]" />
        <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#121216] via-[#121216]/80 to-transparent" />

        {/* Top Floating Controls Overlaid on Collage (matches AlbumUI.png) */}
        <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2.5">
          <button
            onClick={onBack}
            className="w-10 h-10 rounded-full liquid-glass flex items-center justify-center shrink-0"
            aria-label="Back"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="flex-1 max-w-[220px] relative">
            <Search className="w-4 h-4 text-white/75 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search"
              className="w-full liquid-glass rounded-full pl-9 pr-3 py-2 text-sm text-white placeholder-white/75 outline-none"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                navigator.clipboard?.writeText(window.location.href);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="w-10 h-10 rounded-full liquid-glass flex items-center justify-center"
              title="Copy link"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Centered Title, Metadata & Big White Play Pill (AlbumUI.png) */}
        <div className="absolute inset-x-0 bottom-4 px-5 text-center">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white line-clamp-1">
            {playlist.title}
          </h1>
          <p className="text-xs text-white/65 mt-1">
            {playlist.songs.length} songs · {durLabel} · Auto-DJ
          </p>

          <div className="mt-4 flex items-center justify-center gap-3.5">
            <button
              onClick={() => onStartAutoDjSet(filteredSongs, true)}
              className="w-12 h-12 rounded-full liquid-glass flex items-center justify-center hover:scale-105 transition"
              title="Shuffle Auto-DJ"
            >
              <Shuffle className="w-5 h-5" />
            </button>

            <button
              onClick={() => onStartAutoDjSet(filteredSongs, false)}
              className="px-9 py-3 rounded-full bg-white text-black font-bold text-sm flex items-center gap-2 shadow-2xl hover:scale-[1.03] active:scale-95 transition"
            >
              <Play className="w-4 h-4 fill-black" />
              <span>Play</span>
            </button>

            <button
              onClick={() => onQueueAll(filteredSongs)}
              className="w-12 h-12 rounded-full liquid-glass flex items-center justify-center hover:scale-105 transition"
              title="Add all to DJ Queue"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Track Rows (AlbumUI.png) */}
      <div className="px-4 mt-2 space-y-1">
        {filteredSongs.map((song, idx) => (
          <div key={`${song.id}-${idx}`} className="relative">
            <div
              onClick={() => onPlayTrack(song, filteredSongs)}
              className="flex items-center gap-3 p-2 rounded-2xl hover:bg-white/10 transition cursor-pointer"
            >
              <img
                src={song.thumbnail}
                alt={song.title}
                className="w-12 h-12 rounded-xl object-cover shrink-0"
                loading="lazy"
              />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-[14px] text-white truncate">
                  {song.title}
                </div>
                <div className="text-xs text-white/55 truncate">
                  {song.artists.join(", ")}
                  {song.durationSec ? ` · ${formatDuration(song.durationSec)}` : ""}
                </div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuSongId(menuSongId === song.id ? null : song.id);
                }}
                className="p-2 text-white/60 hover:text-white rounded-full"
                aria-label="Track options"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </div>

            {menuSongId === song.id && (
              <div className="mx-2 mb-2 liquid-glass-dark rounded-2xl p-2 flex items-center justify-end gap-2">
                <button
                  onClick={() => {
                    onLoadToDeck("A", song);
                    setMenuSongId(null);
                  }}
                  className="liquid-pill px-3 py-1.5 rounded-full text-xs font-bold text-[#FA2D48]"
                >
                  Load Deck A
                </button>
                <button
                  onClick={() => {
                    onLoadToDeck("B", song);
                    setMenuSongId(null);
                  }}
                  className="liquid-pill px-3 py-1.5 rounded-full text-xs font-bold text-sky-400"
                >
                  Load Deck B
                </button>
                <button
                  onClick={() => {
                    onQueueNext(song);
                    setMenuSongId(null);
                  }}
                  className="liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  Queue Next
                </button>
              </div>
            )}
          </div>
        ))}

        {filteredSongs.length === 0 && (
          <div className="py-12 text-center text-white/50 text-sm flex flex-col items-center gap-2">
            <Disc3 className="w-7 h-7 text-white/30" />
            <span>No matching songs</span>
          </div>
        )}
      </div>
    </div>
  );
};
