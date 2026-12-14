import { useCallback, useEffect, useRef, useState } from "react";
import {
  Search as SearchIcon,
  Play,
  ListPlus,
  Upload,
  Sparkles,
  Disc3,
  Radio,
  Star,
  Clock,
  Flame,
  Zap,
  BarChart3,
  Download,
} from "lucide-react";
import type {
  DeckId,
  HomeChip,
  HomeSection,
  MoodGroup,
  PartyRoomState,
  PlaylistDetails,
  TrackItem,
} from "./types";
import { djEngine } from "./audio/djAudioEngine";
import { extractArtworkColors, type AdaptiveThemeColors } from "./theme/appleColors";
import { HomeView } from "./components/HomeView";
import { PlaylistView } from "./components/PlaylistView";
import { NowPlayingView } from "./components/NowPlayingView";
import { PartyRoomView } from "./components/PartyRoomView";
import { SettingsView } from "./components/SettingsView";
import { MiniPlayerDock, type NavTab } from "./components/MiniPlayerDock";

const DEFAULT_THEME: AdaptiveThemeColors = {
  pageBg: "#121212",
  glowColor: "rgba(250, 45, 72, 0.34)",
  accentColor: "#FA2D48",
  isLight: false,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [engineState, setEngineState] = useState(() => djEngine.getState());
  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [playerInitialMode, setPlayerInitialMode] = useState<"song" | "decks">("song");
  const [chips, setChips] = useState<HomeChip[]>([]);
  const [activeChip, setActiveChip] = useState("All");
  const [sections, setSections] = useState<HomeSection[]>([]);
  const [homeLoading, setHomeLoading] = useState(true);

  const [exploreSections, setExploreSections] = useState<HomeSection[]>([]);
  const [moodGroups, setMoodGroups] = useState<MoodGroup[]>([]);
  const [openPlaylist, setOpenPlaylist] = useState<PlaylistDetails | null>(null);
  const [playlistLoading, setPlaylistLoading] = useState(false);

  // Search state + suggestions
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searchFilter, setSearchFilter] = useState<"songs" | "playlists" | "albums" | "videos">("songs");
  const [searchResults, setSearchResults] = useState<TrackItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // Library: Local files, Starred, History, Spotify Import
  const [localTracks, setLocalTracks] = useState<TrackItem[]>([]);
  const [starred, setStarred] = useState<TrackItem[]>(() => readStorage("pikadj_starred", []));
  const [history, setHistory] = useState<TrackItem[]>(() => readStorage("pikadj_history", []));
  const [spotifyUrl, setSpotifyUrl] = useState("");
  const [spotifyImporting, setSpotifyImporting] = useState(false);

  // Liquid Glass customization
  const [glassOpacity, setGlassOpacity] = useState(0.15);
  const [glassBlur, setGlassBlur] = useState(22);

  // Adaptive AppleColors theme
  const [themeColors, setThemeColors] = useState<AdaptiveThemeColors>(DEFAULT_THEME);

  // Party Room WebSocket state
  const wsRef = useRef<WebSocket | null>(null);
  const [room, setRoom] = useState<PartyRoomState | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  // NAUX Radio / Party Mix Builder state
  const [radioLangs, setRadioLangs] = useState<string[]>(["Hindi", "Punjabi"]);
  const [radioEnergy, setRadioEnergy] = useState<"chill" | "groove" | "peak">("peak");

  useEffect(() => {
    return djEngine.subscribe(() => {
      setEngineState(djEngine.getState());
    });
  }, []);

  const currentDeck =
    engineState.activeDeck === "A" ? engineState.deckA : engineState.deckB;

  useEffect(() => {
    const t = currentDeck.track;
    if (!t) return;
    setHistory((prev) => {
      const next = [t, ...prev.filter((x) => x.id !== t.id)].slice(0, 40);
      localStorage.setItem("pikadj_history", JSON.stringify(next));
      return next;
    });
  }, [currentDeck.track?.id]);

  useEffect(() => {
    const thumb = currentDeck.track?.thumbnail;
    if (!thumb) {
      setThemeColors(DEFAULT_THEME);
      return;
    }
    let cancelled = false;
    extractArtworkColors(thumb).then((cols) => {
      if (!cancelled) setThemeColors(cols);
    });
    return () => {
      cancelled = true;
    };
  }, [currentDeck.track?.thumbnail]);

  useEffect(() => {
    if (!room || !isHost || !wsRef.current || wsRef.current.readyState !== 1) return;
    wsRef.current.send(
      JSON.stringify({
        type: "host_sync",
        payload: {
          track: currentDeck.track,
          bpm: currentDeck.analysis?.bpm || 120,
          musicalKey: currentDeck.analysis?.camelot || null,
          isPlaying: currentDeck.isPlaying,
          transitionStyle: engineState.activeTransitionLabel,
          hookMode: engineState.settings.hookFirstMode,
        },
      })
    );
  }, [
    room?.code,
    isHost,
    currentDeck.track?.id,
    currentDeck.isPlaying,
    currentDeck.analysis?.bpm,
    engineState.settings.hookFirstMode,
  ]);

  const loadHome = useCallback(async (chip?: HomeChip) => {
    setHomeLoading(true);
    try {
      const params = new URLSearchParams();
      if (chip?.browseId) params.set("browseId", chip.browseId);
      if (chip?.params) params.set("params", chip.params);
      const res = await fetch(`/api/home?${params.toString()}`);
      const data = await res.json();
      if (Array.isArray(data.chips) && data.chips.length > 0 && !chip?.params) {
        setChips(data.chips);
      }
      if (Array.isArray(data.sections)) {
        setSections(data.sections);
      }
    } catch {
      // ignore transient error
    } finally {
      setHomeLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
    fetch("/api/explore")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.sections)) setExploreSections(d.sections);
        if (Array.isArray(d.moods)) setMoodGroups(d.moods);
      })
      .catch(() => {});
  }, [loadHome]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      fetch(`/api/suggestions?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((d) => setSuggestions(d.queries || []))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const toggleStar = (track: TrackItem) => {
    setStarred((prev) => {
      const exists = prev.some((s) => s.id === track.id);
      const next = exists ? prev.filter((s) => s.id !== track.id) : [track, ...prev];
      localStorage.setItem("pikadj_starred", JSON.stringify(next));
      return next;
    });
  };

  const handleSelectChip = (chip: HomeChip) => {
    setActiveChip(chip.title);
    if (chip.title === "All") loadHome();
    else loadHome(chip);
  };

  const handlePlayTrack = async (track: TrackItem, contextList: TrackItem[] = []) => {
    const songsOnly = contextList.filter((t) => t.kind === "song");
    const idx = songsOnly.findIndex((t) => t.id === track.id);
    const trailing = idx >= 0 ? songsOnly.slice(idx + 1) : songsOnly;

    setActiveTab("dj");
    await djEngine.playTrackNow(track, trailing);

    if (trailing.length < 4 && !track.localUrl) {
      fetch(`/api/next?videoId=${encodeURIComponent(track.id)}`)
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.songs)) {
            for (const s of d.songs.slice(0, 10)) {
              if (s.id !== track.id) djEngine.addToQueue(s);
            }
          }
        })
        .catch(() => {});
    }
  };

  const handleOpenPlaylist = async (item: TrackItem) => {
    const id = item.playlistId || item.browseId || item.id;
    setPlaylistLoading(true);
    try {
      const res = await fetch(`/api/playlist/${encodeURIComponent(id)}`);
      const data = await res.json();
      if (data?.songs) {
        setOpenPlaylist(data);
      }
    } catch {
      // ignore
    } finally {
      setPlaylistLoading(false);
    }
  };

  const handleLaunchNauxParty = async (opts: {
    languages: string[];
    energy: "chill" | "groove" | "peak";
    hookFirst: boolean;
  }) => {
    djEngine.updateSettings({
      autoDjEnabled: true,
      hookFirstMode: opts.hookFirst,
      energyTarget: opts.energy,
    });
    const energyWord =
      opts.energy === "chill"
        ? "romantic chill lofi"
        : opts.energy === "groove"
          ? "dance party groove"
          : "club party bangers DJ";
    const query = `${opts.languages.join(" ")} ${energyWord} hits`;

    setPlaylistLoading(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&filter=songs`);
      const data = await res.json();
      const songs: TrackItem[] = (data.items || []).filter(
        (i: TrackItem) => i.kind === "song"
      );
      if (songs.length > 0) {
        await handleStartAutoDjSet(songs, false);
      }
    } finally {
      setPlaylistLoading(false);
    }
  };

  const handleStartAutoDjSet = async (tracks: TrackItem[], shuffled = false) => {
    if (tracks.length === 0) return;
    const list = shuffled ? [...tracks].sort(() => Math.random() - 0.5) : [...tracks];
    const [first, ...rest] = list;
    setOpenPlaylist(null);
    setActiveTab("dj");
    await djEngine.playTrackNow(first, rest);
  };

  const handleUploadLocal = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: TrackItem[] = Array.from(files).map((file, idx) => ({
      id: `local-${Date.now()}-${idx}`,
      title: file.name.replace(/\.[^/.]+$/, ""),
      artists: ["Local Audio"],
      durationSec: null,
      thumbnail: "/pikadj-icon.png",
      kind: "song",
      localUrl: URL.createObjectURL(file),
    }));
    setLocalTracks((prev) => [...added, ...prev]);
    handlePlayTrack(added[0], [...added, ...localTracks]);
  };

  const handleSpotifyImport = async () => {
    if (!spotifyUrl.trim()) return;
    setSpotifyImporting(true);
    try {
      const res = await fetch("/api/spotify-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: spotifyUrl }),
      });
      const data = await res.json();
      if (data?.songs?.length > 0) {
        setOpenPlaylist({
          id: `sp-${Date.now()}`,
          title: data.title || "Spotify Import",
          subtitle: "Imported from Spotify",
          description: "Resolved via PikaMusic InnerTube backend",
          thumbnail: data.songs[0].thumbnail,
          songs: data.songs,
        });
        setSpotifyUrl("");
      }
    } finally {
      setSpotifyImporting(false);
    }
  };

  const runSearch = async (overrideQuery?: string, filterOverride?: typeof searchFilter) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (!q) return;
    if (overrideQuery !== undefined) setSearchQuery(overrideQuery);
    setSuggestions([]);
    setSearchLoading(true);
    try {
      const f = filterOverride ?? searchFilter;
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(q)}&filter=${encodeURIComponent(f)}`
      );
      const data = await res.json();
      setSearchResults(data.items || []);
    } finally {
      setSearchLoading(false);
    }
  };

  const ensureSocket = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState <= 1) return wsRef.current;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "room_joined") {
          setRoomError(null);
          setIsHost(Boolean(msg.payload.isHost));
          setRoom(msg.payload.room);
        } else if (msg.type === "room_state") {
          setRoom(msg.payload);
        } else if (msg.type === "error") {
          setRoomError(String(msg.payload));
        }
      } catch {
        // ignore
      }
    };
    ws.onclose = () => {
      wsRef.current = null;
    };
    wsRef.current = ws;
    return ws;
  }, []);

  const sendWs = (type: string, payload: unknown) => {
    const ws = ensureSocket();
    const send = () => ws.send(JSON.stringify({ type, payload }));
    if (ws.readyState === 1) send();
    else ws.addEventListener("open", send, { once: true });
  };

  const handleLoadToDeck = (deck: DeckId, track: TrackItem) => {
    djEngine.loadTrackToDeck(deck, track, { autoplay: false, seekToHook: true });
    setOpenPlaylist(null);
    setPlayerInitialMode("decks");
    setActiveTab("dj");
  };

  const handleOpenDjConsole = () => {
    const songs = sections.flatMap((s) => s.items).filter((i) => i.kind === "song");
    if (!engineState.deckA.track && songs.length > 0) {
      djEngine.loadTrackToDeck("A", songs[0], { autoplay: false, seekToHook: false });
      if (songs.length > 1) {
        djEngine.loadTrackToDeck("B", songs[1], { autoplay: false, seekToHook: true });
      }
    }
    setOpenPlaylist(null);
    setPlayerInitialMode("decks");
    setActiveTab("dj");
  };

  return (
    <div
      className="min-h-screen text-white relative transition-colors duration-700"
      style={{
        background: `radial-gradient(circle at 50% 0%, ${themeColors.glowColor} 0%, ${themeColors.pageBg} 52%, #09090b 100%)`,
        ["--glass-bg" as any]: `rgba(255, 255, 255, ${glassOpacity})`,
      }}
    >
      <style>{`.liquid-glass, .liquid-pill { backdrop-filter: blur(${glassBlur}px) saturate(170%); -webkit-backdrop-filter: blur(${glassBlur}px) saturate(170%); }`}</style>

      {playlistLoading && (
        <div className="fixed top-4 right-4 z-50 liquid-glass-dark px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-2">
          <Disc3 className="w-4 h-4 animate-spin text-[#FA2D48]" />
          Loading mix...
        </div>
      )}

      {openPlaylist ? (
        <PlaylistView
          playlist={openPlaylist}
          onBack={() => setOpenPlaylist(null)}
          onStartAutoDjSet={handleStartAutoDjSet}
          onPlayTrack={handlePlayTrack}
          onLoadToDeck={handleLoadToDeck}
          onQueueNext={(t) => djEngine.addToQueue(t, true)}
          onQueueAll={(tracks) => {
            tracks.forEach((t) => djEngine.addToQueue(t));
            setActiveTab("dj");
            setOpenPlaylist(null);
          }}
        />
      ) : activeTab === "dj" ? (
        <NowPlayingView
          deckA={engineState.deckA}
          deckB={engineState.deckB}
          activeDeck={engineState.activeDeck}
          crossfader={engineState.crossfader}
          masterVolume={engineState.masterVolume}
          queue={engineState.queue}
          settings={engineState.settings}
          eqGains={engineState.eqGains}
          sleepRemainingSec={engineState.sleepRemainingSec}
          activeTransitionLabel={engineState.activeTransitionLabel}
          transitionInFlight={engineState.transitionInFlight}
          isRecording={engineState.isRecording}
          recordedSec={engineState.recordedSec}
          lastMixUrl={engineState.lastMixUrl}
          glowColor={themeColors.glowColor}
          pageBg={themeColors.pageBg}
          isStarred={Boolean(
            currentDeck.track && starred.some((s) => s.id === currentDeck.track!.id)
          )}
          roomCode={room?.code || null}
          glassOpacity={glassOpacity}
          glassBlur={glassBlur}
          onChangeGlass={(op, bl) => {
            setGlassOpacity(op);
            setGlassBlur(bl);
          }}
          onToggleStar={toggleStar}
          onCollapse={() => {
            setPlayerInitialMode("song");
            setActiveTab("home");
          }}
          onOpenPartyRoom={() => setActiveTab("party")}
          initialMode={playerInitialMode}
          onOpenFullSettings={() => setActiveTab("settings")}
        />
      ) : activeTab === "settings" ? (
        <SettingsView
          settings={engineState.settings}
          eqGains={engineState.eqGains}
          masterVolume={engineState.masterVolume}
          sleepRemainingSec={engineState.sleepRemainingSec}
          glassOpacity={glassOpacity}
          glassBlur={glassBlur}
          onChangeGlass={(op, bl) => {
            setGlassOpacity(op);
            setGlassBlur(bl);
          }}
          onBack={() => setActiveTab("home")}
          onOpenDjConsole={handleOpenDjConsole}
          onOpenAiDjSet={() => setActiveTab("radio")}
          onClearLocalCache={() => {
            setStarred([]);
            setHistory([]);
            try {
              localStorage.clear();
            } catch {
              // ignore
            }
          }}
        />
      ) : activeTab === "home" ? (
        <HomeView
          chips={chips}
          activeChip={activeChip}
          sections={sections}
          loading={homeLoading}
          onSelectChip={handleSelectChip}
          onPlayTrack={handlePlayTrack}
          onOpenPlaylist={handleOpenPlaylist}
          onLaunchNauxParty={handleLaunchNauxParty}
          onOpenPartyRoom={() => setActiveTab("party")}
          onOpenSettings={() => setActiveTab("settings")}
          onOpenDjConsole={handleOpenDjConsole}
          roomCode={room?.code || null}
        />
      ) : activeTab === "radio" ? (
        <div className="pb-40 px-4 sm:px-6 max-w-3xl mx-auto pt-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-[34px] font-extrabold tracking-tight">Radio</h1>
              <p className="text-xs text-white/55 mt-0.5">
                NAUX-style AI Party Sets · Hook-First Drops · Listen Together
              </p>
            </div>
            <button
              onClick={() => setActiveTab("party")}
              className="liquid-pill-active px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5"
            >
              <Radio className="w-3.5 h-3.5" />
              {room ? `Room ${room.code}` : "Party Room"}
            </button>
          </div>

          <div className="liquid-glass-dark rounded-[28px] p-5 space-y-4">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#FA2D48]" />
              Configure Your Party Vibe
            </h2>
            <div className="flex flex-wrap gap-2">
              {[
                "Hindi",
                "Punjabi",
                "English",
                "Desi Hip-Hop",
                "Bollywood Retro",
                "Bhojpuri",
                "Tamil",
                "Sufi",
                "Romantic",
                "EDM",
              ].map((lang) => {
                const active = radioLangs.includes(lang);
                return (
                  <button
                    key={lang}
                    onClick={() =>
                      setRadioLangs((prev) =>
                        prev.includes(lang)
                          ? prev.length > 1
                            ? prev.filter((x) => x !== lang)
                            : prev
                          : [...prev, lang]
                      )
                    }
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                      active ? "bg-white text-black" : "liquid-pill text-white/80"
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "chill", title: "Warming Up", desc: "Smooth grooves" },
                  { id: "groove", title: "Peak", desc: "Crowd favorites" },
                  { id: "peak", title: "Only Bangers", desc: "High-tempo hooks" },
                ] as const
              ).map((e) => (
                <button
                  key={e.id}
                  onClick={() => setRadioEnergy(e.id)}
                  className={`p-3 rounded-2xl text-left ${
                    radioEnergy === e.id ? "liquid-pill-active" : "liquid-pill"
                  }`}
                >
                  <div className="text-xs font-bold">{e.title}</div>
                  <div className="text-[11px] text-white/65">{e.desc}</div>
                </button>
              ))}
            </div>

            <button
              onClick={() =>
                handleLaunchNauxParty({
                  languages: radioLangs,
                  energy: radioEnergy,
                  hookFirst: true,
                })
              }
              className="w-full py-3.5 rounded-full bg-white text-black font-bold text-sm flex items-center justify-center gap-2 shadow-xl hover:scale-[1.01] transition"
            >
              <Zap className="w-4 h-4 fill-black" />
              Drop Straight Into Party Set
            </button>
          </div>
        </div>
      ) : activeTab === "explore" ? (
        <div className="pb-40 px-4 sm:px-6 max-w-5xl mx-auto pt-6 space-y-6">
          <h1 className="text-[34px] font-extrabold tracking-tight">Explore</h1>

          {exploreSections.map((sec) => {
            const songsInSec = sec.items.filter((i) => i.kind === "song");
            return (
              <section key={sec.title} className="space-y-3">
                <h2 className="text-lg font-bold">{sec.title}</h2>
                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
                  {sec.items.map((item) => (
                    <div
                      key={`${sec.title}-${item.id}`}
                      onClick={() =>
                        item.kind === "song"
                          ? handlePlayTrack(item, songsInSec)
                          : handleOpenPlaylist(item)
                      }
                      className="shrink-0 w-[142px] sm:w-[164px] cursor-pointer group"
                    >
                      <div className="relative aspect-square rounded-[20px] overflow-hidden liquid-glass">
                        <img
                          src={item.thumbnail}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition"
                        />
                      </div>
                      <div className="mt-1.5 font-medium text-[13px] truncate">{item.title}</div>
                      <div className="text-[11px] text-white/55 truncate">
                        {item.artists.join(", ")}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}

          {moodGroups.map((grp) => (
            <section key={grp.title} className="space-y-3">
              <h2 className="text-lg font-bold">{grp.title}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {grp.items.map((m) => (
                  <button
                    key={`${m.title}-${m.params}`}
                    onClick={() => {
                      setActiveChip(m.title);
                      setActiveTab("home");
                      loadHome({ title: m.title, browseId: m.browseId, params: m.params });
                    }}
                    className="liquid-glass rounded-2xl p-3.5 text-left font-semibold text-sm flex items-center gap-2.5 hover:border-white/30 transition"
                  >
                    <span
                      className="w-1.5 h-6 rounded-full shrink-0"
                      style={{ backgroundColor: m.color || "#FA2D48" }}
                    />
                    <span className="truncate">{m.title}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : activeTab === "party" ? (
        <PartyRoomView
          room={room}
          isHost={isHost}
          roomError={roomError}
          onCreateRoom={(roomName, userName, vibe) =>
            sendWs("create_room", { roomName, userName, vibe })
          }
          onJoinRoom={(code, userName) =>
            sendWs("join_room", { code, userName })
          }
          onLeaveRoom={() => {
            wsRef.current?.close();
            setRoom(null);
            setIsHost(false);
          }}
          onVoteEnergy={(level) => sendWs("vote_energy", { level })}
          onConsumeRequest={(track) => {
            djEngine.addToQueue(track, true);
            sendWs("consume_request", { trackId: track.id });
          }}
        />
      ) : activeTab === "library" ? (
        <div className="pb-40 px-4 sm:px-6 max-w-4xl mx-auto pt-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-[34px] font-extrabold tracking-tight">Library</h1>
              <p className="text-xs text-white/55 mt-0.5">
                Stats, Spotify Import, Starred, History &amp; Offline Audio
              </p>
            </div>
            <label className="liquid-pill-active cursor-pointer px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              Add Audio
              <input
                type="file"
                accept="audio/*"
                multiple
                className="hidden"
                onChange={(e) => handleUploadLocal(e.target.files)}
              />
            </label>
          </div>

          {/* Listening Stats Card */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="liquid-glass rounded-2xl p-3.5">
              <div className="text-[11px] text-white/55 flex items-center gap-1">
                <BarChart3 className="w-3.5 h-3.5 text-[#FA2D48]" /> Played
              </div>
              <div className="text-xl font-extrabold mt-1">{history.length}</div>
            </div>
            <div className="liquid-glass rounded-2xl p-3.5">
              <div className="text-[11px] text-white/55 flex items-center gap-1">
                <Star className="w-3.5 h-3.5 text-amber-300" /> Starred
              </div>
              <div className="text-xl font-extrabold mt-1">{starred.length}</div>
            </div>
            <div className="liquid-glass rounded-2xl p-3.5">
              <div className="text-[11px] text-white/55 flex items-center gap-1">
                <Disc3 className="w-3.5 h-3.5 text-sky-400" /> Local
              </div>
              <div className="text-xl font-extrabold mt-1">{localTracks.length}</div>
            </div>
          </div>

          {/* Spotify Playlist Import (PikaMusic feature) */}
          <div className="liquid-glass-dark rounded-3xl p-4 space-y-2.5">
            <div className="text-xs font-bold flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Import Spotify Playlist / Track
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={spotifyUrl}
                onChange={(e) => setSpotifyUrl(e.target.value)}
                placeholder="Paste https://open.spotify.com/playlist/..."
                className="flex-1 liquid-pill rounded-full px-4 py-2 text-xs text-white placeholder-white/45 outline-none"
              />
              <button
                onClick={handleSpotifyImport}
                disabled={spotifyImporting}
                className="liquid-pill-active px-4 py-2 rounded-full text-xs font-bold disabled:opacity-50"
              >
                {spotifyImporting ? "Importing..." : "Import"}
              </button>
            </div>
          </div>

          {starred.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-base font-bold flex items-center gap-1.5">
                <Star className="w-4 h-4 text-[#FA2D48] fill-[#FA2D48]" />
                Starred Songs
              </h2>
              {starred.map((t) => (
                <div
                  key={`star-${t.id}`}
                  onClick={() => handlePlayTrack(t, starred)}
                  className="liquid-glass rounded-2xl p-2.5 flex items-center gap-3 cursor-pointer"
                >
                  <img src={t.thumbnail} alt="" className="w-11 h-11 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{t.title}</div>
                    <div className="text-xs text-white/55 truncate">{t.artists.join(", ")}</div>
                  </div>
                </div>
              ))}
            </section>
          )}

          {localTracks.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-base font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-300" />
                Local Audio Files
              </h2>
              {localTracks.map((t) => (
                <div
                  key={t.id}
                  onClick={() => handlePlayTrack(t, localTracks)}
                  className="liquid-glass rounded-2xl p-2.5 flex items-center gap-3 cursor-pointer"
                >
                  <img src={t.thumbnail} alt="" className="w-11 h-11 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{t.title}</div>
                    <div className="text-xs text-white/55">Offline Audio</div>
                  </div>
                </div>
              ))}
            </section>
          )}

          {history.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-base font-bold flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-white/60" />
                Recently Played
              </h2>
              {history.slice(0, 12).map((t) => (
                <div
                  key={`hist-${t.id}`}
                  onClick={() => handlePlayTrack(t, history)}
                  className="flex items-center gap-3 p-2 rounded-2xl hover:bg-white/10 cursor-pointer"
                >
                  <img src={t.thumbnail} alt="" className="w-10 h-10 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{t.title}</div>
                    <div className="text-xs text-white/55 truncate">{t.artists.join(", ")}</div>
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      ) : (
        <div className="pb-40 px-4 sm:px-6 max-w-4xl mx-auto pt-6 space-y-4">
          <h1 className="text-[34px] font-extrabold tracking-tight">Search</h1>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch();
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <SearchIcon className="w-4 h-4 text-white/55 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Songs, artists, playlists, DJ sets..."
                className="w-full liquid-glass rounded-full pl-10 pr-4 py-3 text-sm text-white placeholder-white/45 outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-3 rounded-full liquid-pill-active text-sm font-bold"
            >
              Go
            </button>
          </form>

          {suggestions.length > 0 && (
            <div className="liquid-glass-dark rounded-2xl p-2 space-y-1">
              {suggestions.slice(0, 5).map((q) => (
                <button
                  key={q}
                  onClick={() => runSearch(q)}
                  className="w-full text-left px-3 py-1.5 rounded-xl hover:bg-white/10 text-xs text-white/85 flex items-center gap-2"
                >
                  <SearchIcon className="w-3.5 h-3.5 text-white/45" />
                  {q}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {(["songs", "playlists", "albums", "videos"] as const).map((f) => (
              <button
                key={f}
                onClick={() => {
                  setSearchFilter(f);
                  if (searchQuery.trim()) runSearch(searchQuery, f);
                }}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold capitalize ${
                  searchFilter === f ? "liquid-pill-active" : "liquid-pill text-white/75"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {searchLoading ? (
            <div className="py-10 text-center text-sm text-white/60 animate-pulse">
              Searching PikaMusic InnerTube...
            </div>
          ) : (
            <div className="space-y-1.5">
              {searchResults.map((item) => (
                <div
                  key={item.id}
                  onClick={() =>
                    item.kind === "song"
                      ? handlePlayTrack(item, searchResults)
                      : handleOpenPlaylist(item)
                  }
                  className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/10 transition cursor-pointer"
                >
                  <img
                    src={item.thumbnail}
                    alt=""
                    className="w-12 h-12 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{item.title}</div>
                    <div className="text-xs text-white/55 truncate">
                      {item.artists.join(", ")}
                    </div>
                  </div>

                  {item.kind === "song" && (
                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {room && (
                        <button
                          onClick={() => sendWs("request_track", { track: item })}
                          className="liquid-pill px-2.5 py-1.5 rounded-full text-[11px] font-bold text-amber-300"
                        >
                          Req
                        </button>
                      )}
                      <button
                        onClick={() => handleLoadToDeck("A", item)}
                        className="liquid-pill px-2 py-1 rounded-lg text-[11px] font-bold text-[#FA2D48]"
                      >
                        A
                      </button>
                      <button
                        onClick={() => handleLoadToDeck("B", item)}
                        className="liquid-pill px-2 py-1 rounded-lg text-[11px] font-bold text-sky-400"
                      >
                        B
                      </button>
                      <button
                        onClick={() => djEngine.addToQueue(item, true)}
                        className="liquid-pill p-1.5 rounded-lg"
                      >
                        <ListPlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handlePlayTrack(item, searchResults)}
                        className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center"
                      >
                        <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <MiniPlayerDock
        activeTab={activeTab}
        isPlaylistOpen={Boolean(openPlaylist)}
        onSelectTab={(tab) => {
          setOpenPlaylist(null);
          setActiveTab(tab);
        }}
        activeDeck={currentDeck}
        onOpenNowPlaying={() => {
          setOpenPlaylist(null);
          setActiveTab("dj");
        }}
        onTogglePlay={() => djEngine.togglePlay(engineState.activeDeck)}
        onSkipNext={() => djEngine.skipNext()}
      />
    </div>
  );
}
