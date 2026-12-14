import type { WebSocket } from "ws";
import type { TrackItem } from "./innertube.js";

export interface RoomMember {
  id: string;
  name: string;
  isHost: boolean;
  ws: WebSocket;
}

export interface RoomRequest {
  track: TrackItem;
  requestedBy: string;
  votes: number;
  voters: Set<string>;
}

export interface PartyRoom {
  code: string;
  name: string;
  vibe: string;
  energyVotes: Record<"chill" | "groove" | "peak", Set<string>>;
  hostId: string;
  members: Map<string, RoomMember>;
  requests: Map<string, RoomRequest>;
  nowPlaying: {
    track: TrackItem | null;
    bpm: number;
    musicalKey: string | null;
    isPlaying: boolean;
    transitionStyle: string;
    hookMode: boolean;
  };
}

const rooms = new Map<string, PartyRoom>();

function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateCode() : code;
}

function serializeRoom(room: PartyRoom) {
  return {
    code: room.code,
    name: room.name,
    vibe: room.vibe,
    memberCount: room.members.size,
    members: Array.from(room.members.values()).map((m) => ({
      id: m.id,
      name: m.name,
      isHost: m.isHost,
    })),
    energyVotes: {
      chill: room.energyVotes.chill.size,
      groove: room.energyVotes.groove.size,
      peak: room.energyVotes.peak.size,
    },
    requests: Array.from(room.requests.values())
      .sort((a, b) => b.votes - a.votes)
      .map((r) => ({
        track: r.track,
        requestedBy: r.requestedBy,
        votes: r.votes,
      })),
    nowPlaying: room.nowPlaying,
  };
}

function broadcast(room: PartyRoom, type: string, payload: unknown) {
  const msg = JSON.stringify({ type, payload });
  for (const m of room.members.values()) {
    if (m.ws.readyState === 1) {
      m.ws.send(msg);
    }
  }
}

export function handleRoomSocket(ws: WebSocket) {
  let currentRoomCode: string | null = null;
  let memberId = `u_${Math.random().toString(36).slice(2, 9)}`;

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      const { type, payload } = msg;

      if (type === "create_room") {
        const code = generateCode();
        const room: PartyRoom = {
          code,
          name: payload?.roomName || "PikaDJ Party Room",
          vibe: payload?.vibe || "Party",
          energyVotes: {
            chill: new Set(),
            groove: new Set(),
            peak: new Set(),
          },
          hostId: memberId,
          members: new Map(),
          requests: new Map(),
          nowPlaying: {
            track: null,
            bpm: 120,
            musicalKey: null,
            isPlaying: false,
            transitionStyle: "REVERB_BLOOM",
            hookMode: true,
          },
        };
        room.members.set(memberId, {
          id: memberId,
          name: payload?.userName || "DJ Host",
          isHost: true,
          ws,
        });
        rooms.set(code, room);
        currentRoomCode = code;
        ws.send(
          JSON.stringify({
            type: "room_joined",
            payload: { memberId, isHost: true, room: serializeRoom(room) },
          })
        );
        return;
      }

      if (type === "join_room") {
        const code = String(payload?.code || "").toUpperCase().trim();
        const room = rooms.get(code);
        if (!room) {
          ws.send(JSON.stringify({ type: "error", payload: "Room not found" }));
          return;
        }
        room.members.set(memberId, {
          id: memberId,
          name: payload?.userName || "Guest",
          isHost: false,
          ws,
        });
        currentRoomCode = code;
        ws.send(
          JSON.stringify({
            type: "room_joined",
            payload: { memberId, isHost: false, room: serializeRoom(room) },
          })
        );
        broadcast(room, "room_state", serializeRoom(room));
        return;
      }

      if (!currentRoomCode) return;
      const room = rooms.get(currentRoomCode);
      if (!room) return;

      if (type === "host_sync" && room.hostId === memberId) {
        room.nowPlaying = { ...room.nowPlaying, ...payload };
        broadcast(room, "room_state", serializeRoom(room));
      } else if (type === "request_track" && payload?.track) {
        const track: TrackItem = payload.track;
        const member = room.members.get(memberId);
        const existing = room.requests.get(track.id);
        if (existing) {
          if (!existing.voters.has(memberId)) {
            existing.voters.add(memberId);
            existing.votes = existing.voters.size;
          }
        } else {
          room.requests.set(track.id, {
            track,
            requestedBy: member?.name || "Guest",
            votes: 1,
            voters: new Set([memberId]),
          });
        }
        broadcast(room, "room_state", serializeRoom(room));
      } else if (type === "consume_request" && room.hostId === memberId) {
        if (payload?.trackId) {
          room.requests.delete(payload.trackId);
          broadcast(room, "room_state", serializeRoom(room));
        }
      } else if (type === "vote_energy") {
        const level = payload?.level as "chill" | "groove" | "peak";
        if (level && room.energyVotes[level]) {
          room.energyVotes.chill.delete(memberId);
          room.energyVotes.groove.delete(memberId);
          room.energyVotes.peak.delete(memberId);
          room.energyVotes[level].add(memberId);
          broadcast(room, "room_state", serializeRoom(room));
        }
      }
    } catch {
      // Ignore malformed messages
    }
  });

  ws.on("close", () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.members.delete(memberId);
    if (room.members.size === 0) {
      rooms.delete(currentRoomCode);
    } else {
      if (room.hostId === memberId) {
        const nextHost = room.members.values().next().value;
        if (nextHost) {
          nextHost.isHost = true;
          room.hostId = nextHost.id;
        }
      }
      broadcast(room, "room_state", serializeRoom(room));
    }
  });
}
