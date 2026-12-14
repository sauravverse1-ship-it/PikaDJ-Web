import React, { useState } from "react";
import { Radio, Users, Flame, ThumbsUp, Plus, Copy, Check, LogOut } from "lucide-react";
import type { PartyRoomState, TrackItem } from "../types";

interface PartyRoomViewProps {
  room: PartyRoomState | null;
  isHost: boolean;
  onCreateRoom: (roomName: string, userName: string, vibe: string) => void;
  onJoinRoom: (code: string, userName: string) => void;
  onLeaveRoom: () => void;
  onVoteEnergy: (level: "chill" | "groove" | "peak") => void;
  onConsumeRequest: (track: TrackItem) => void;
  roomError: string | null;
}

export const PartyRoomView: React.FC<PartyRoomViewProps> = ({
  room,
  isHost,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onVoteEnergy,
  onConsumeRequest,
  roomError,
}) => {
  const [userName, setUserName] = useState("DJ Host");
  const [roomName, setRoomName] = useState("Friday House Party");
  const [vibe, setVibe] = useState("Bollywood & EDM");
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);

  if (!room) {
    return (
      <div className="pb-40 px-4 sm:px-6 max-w-2xl mx-auto pt-6 space-y-5">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
            <Radio className="w-7 h-7 text-[#FA2D48]" />
            Party Room
          </h1>
          <p className="text-sm text-white/60 mt-1">
            Powered by PikaMusic Listen Together — share a room code so friends can request tracks and vote on party energy.
          </p>
        </div>

        {roomError && (
          <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-400/30 text-sm text-rose-200">
            {roomError}
          </div>
        )}

        <div className="liquid-glass-dark rounded-3xl p-5 space-y-3">
          <h2 className="text-base font-bold">Host a Live DJ Room</h2>
          <input
            type="text"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder="Room Name"
            className="w-full liquid-pill rounded-2xl px-4 py-2.5 text-sm text-white outline-none"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="Your Name"
              className="liquid-pill rounded-2xl px-4 py-2.5 text-sm text-white outline-none"
            />
            <input
              type="text"
              value={vibe}
              onChange={(e) => setVibe(e.target.value)}
              placeholder="Vibe (e.g. Party, Retro)"
              className="liquid-pill rounded-2xl px-4 py-2.5 text-sm text-white outline-none"
            />
          </div>
          <button
            onClick={() => onCreateRoom(roomName, userName, vibe)}
            className="w-full py-3 rounded-full bg-white text-black font-bold text-sm hover:scale-[1.01] transition"
          >
            Start Party Room
          </button>
        </div>

        <div className="liquid-glass rounded-3xl p-5 space-y-3">
          <h2 className="text-base font-bold">Join an Existing Room</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="6-CHAR CODE"
              maxLength={6}
              className="flex-1 liquid-pill rounded-2xl px-4 py-2.5 text-sm font-mono uppercase tracking-widest text-white outline-none"
            />
            <button
              onClick={() => onJoinRoom(joinCode, userName || "Guest")}
              className="px-6 py-2.5 rounded-full liquid-pill-active text-sm font-bold"
            >
              Join
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-40 px-4 sm:px-6 max-w-3xl mx-auto pt-6 space-y-5">
      <div className="liquid-glass-dark rounded-3xl p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#FA2D48]">
              {isHost ? "Hosting Live" : "Connected Guest"} · {room.vibe}
            </div>
            <h1 className="text-2xl font-extrabold mt-0.5">{room.name}</h1>
          </div>
          <button
            onClick={onLeaveRoom}
            className="liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1"
          >
            <LogOut className="w-3.5 h-3.5" />
            Leave
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            onClick={() => {
              navigator.clipboard?.writeText(room.code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }}
            className="liquid-pill px-4 py-2 rounded-full font-mono text-sm font-bold flex items-center gap-2"
          >
            <span>CODE: {room.code}</span>
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
          </button>
          <span className="liquid-pill px-3 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-sky-400" />
            {room.memberCount} in room
          </span>
        </div>
      </div>

      {/* Crowd Energy Vote */}
      <div className="liquid-glass rounded-3xl p-5">
        <h2 className="text-sm font-bold flex items-center gap-2 mb-3">
          <Flame className="w-4 h-4 text-[#FA2D48]" />
          Crowd Energy Vote
        </h2>
        <div className="grid grid-cols-3 gap-2.5">
          {(
            [
              { id: "chill", label: "Chill", count: room.energyVotes.chill },
              { id: "groove", label: "Groove", count: room.energyVotes.groove },
              { id: "peak", label: "Peak Banger", count: room.energyVotes.peak },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              onClick={() => onVoteEnergy(opt.id)}
              className="liquid-pill rounded-2xl py-3 px-2 text-center hover:border-white/30"
            >
              <div className="text-xs font-bold">{opt.label}</div>
              <div className="text-lg font-extrabold text-[#FA2D48] mt-0.5">{opt.count}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Crowd Song Requests */}
      <div className="liquid-glass-dark rounded-3xl p-5">
        <h2 className="text-sm font-bold mb-3">
          Song Requests ({room.requests.length})
        </h2>
        {room.requests.length === 0 ? (
          <p className="text-xs text-white/55">
            Search any song in the Search tab and tap "Request in Room" to add it here!
          </p>
        ) : (
          <div className="space-y-2">
            {room.requests.map((r) => (
              <div
                key={r.track.id}
                className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/5"
              >
                <img
                  src={r.track.thumbnail}
                  alt=""
                  className="w-11 h-11 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{r.track.title}</div>
                  <div className="text-xs text-white/55 truncate">
                    Requested by {r.requestedBy} · {r.votes} vote(s)
                  </div>
                </div>
                <span className="text-xs font-bold flex items-center gap-1 text-amber-300">
                  <ThumbsUp className="w-3.5 h-3.5" /> {r.votes}
                </span>
                {isHost && (
                  <button
                    onClick={() => onConsumeRequest(r.track)}
                    className="liquid-pill-active px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Queue Next
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
