import express from "express";
import cors from "cors";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { Readable } from "node:stream";
import { WebSocketServer } from "ws";
import {
  browseCategory,
  getExplore,
  getHome,
  getLyrics,
  getMoodsAndGenres,
  getNextAutoMix,
  getPlaylistOrAlbum,
  getSearchSuggestions,
  importSpotifyPlaylist,
  invalidateStreamCache,
  resolveAudioStream,
  searchMusic,
} from "./innertube.js";
import { handleRoomSocket } from "./rooms.js";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "PikaDJ InnerTube Backend" });
});

app.get("/api/home", async (req, res) => {
  try {
    const params = req.query.params ? String(req.query.params) : undefined;
    const browseId = req.query.browseId
      ? String(req.query.browseId)
      : "FEmusic_home";
    const data = await getHome(params, browseId);
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Failed to load home" });
  }
});

app.get("/api/moods", async (_req, res) => {
  try {
    const groups = await getMoodsAndGenres();
    res.json({ groups });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Failed to load moods" });
  }
});

app.get("/api/explore", async (_req, res) => {
  try {
    const data = await getExplore();
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Failed to load explore" });
  }
});

app.post("/api/spotify-import", async (req, res) => {
  try {
    const url = String(req.body?.url || "").trim();
    if (!url.includes("spotify.com")) {
      return res.status(400).json({ error: "Enter a valid open.spotify.com link" });
    }
    const data = await importSpotifyPlaylist(url);
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Spotify import failed" });
  }
});

app.get("/api/browse", async (req, res) => {
  try {
    const browseId = String(req.query.browseId || "");
    const params = req.query.params ? String(req.query.params) : undefined;
    if (!browseId) return res.status(400).json({ error: "browseId required" });
    const data = await browseCategory(browseId, params);
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Browse failed" });
  }
});

app.get("/api/search", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const filter = String(req.query.filter || "songs");
    if (!q) return res.json({ items: [] });
    const items = await searchMusic(q, filter);
    res.json({ items });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Search failed" });
  }
});

app.get("/api/suggestions", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    if (!q) return res.json({ queries: [] });
    const queries = await getSearchSuggestions(q);
    res.json({ queries });
  } catch {
    res.json({ queries: [] });
  }
});

app.get("/api/playlist/:id", async (req, res) => {
  try {
    const data = await getPlaylistOrAlbum(req.params.id);
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Failed to load playlist" });
  }
});

app.get("/api/next", async (req, res) => {
  try {
    const videoId = String(req.query.videoId || "");
    const playlistId = req.query.playlistId
      ? String(req.query.playlistId)
      : undefined;
    if (!videoId) return res.status(400).json({ error: "videoId required" });
    const data = await getNextAutoMix(videoId, playlistId);
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Failed to load automix" });
  }
});

app.get("/api/lyrics/:videoId", async (req, res) => {
  try {
    const lyrics = await getLyrics(req.params.videoId);
    res.json({ lyrics });
  } catch {
    res.json({ lyrics: null });
  }
});

app.get("/api/resolve/:videoId", async (req, res) => {
  try {
    const stream = await resolveAudioStream(req.params.videoId);
    res.json({
      videoId: stream.videoId,
      mimeType: stream.mimeType,
      bitrate: stream.bitrate,
      loudnessDb: stream.loudnessDb,
      durationSec: stream.durationSec,
      title: stream.title,
      author: stream.author,
      thumbnail: stream.thumbnail,
      clientName: stream.clientName,
      streamUrl: `/api/stream/${encodeURIComponent(stream.videoId)}`,
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Failed to resolve stream" });
  }
});

const STREAM_CHUNK_BYTES = 262_144; // 256 KiB bounded chunks (matches PikaMusic ChunkedDataSource)

app.get("/api/stream/:videoId", async (req, res) => {
  const { videoId } = req.params;
  const controller = new AbortController();
  let clientClosed = false;

  res.on("close", () => {
    if (!res.writableEnded) {
      clientClosed = true;
      controller.abort();
    }
  });

  try {
    let stream = await resolveAudioStream(videoId);

    // Parse client Range header if present
    let reqStart = 0;
    let reqEnd: number | undefined;
    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader.trim());
      if (m) {
        reqStart = Number(m[1]);
        if (m[2]) reqEnd = Number(m[2]);
      }
    }

    const fetchChunk = async (start: number, end: number) => {
      const headers = {
        "User-Agent": stream.userAgent,
        Range: `bytes=${start}-${end}`,
      };
      let upstream = await fetch(stream.url, { headers, signal: controller.signal });
      if (upstream.status === 403 || upstream.status === 410) {
        invalidateStreamCache(videoId);
        stream = await resolveAudioStream(videoId, true);
        upstream = await fetch(stream.url, {
          headers: { "User-Agent": stream.userAgent, Range: `bytes=${start}-${end}` },
          signal: controller.signal,
        });
      }
      return upstream;
    };

    // Fetch first bounded chunk to discover exact total length if needed
    const firstChunkEnd =
      reqEnd !== undefined
        ? Math.min(reqEnd, reqStart + STREAM_CHUNK_BYTES - 1)
        : reqStart + STREAM_CHUNK_BYTES - 1;

    const firstRes = await fetchChunk(reqStart, firstChunkEnd);
    if (clientClosed) {
      firstRes.body?.cancel().catch(() => {});
      return;
    }

    if (!firstRes.ok && firstRes.status !== 206) {
      firstRes.body?.cancel().catch(() => {});
      return res
        .status(firstRes.status)
        .json({ error: `Upstream returned ${firstRes.status}` });
    }

    let totalSize = stream.contentLength;
    const cr = firstRes.headers.get("content-range");
    if (cr) {
      const m = /\/(\d+)$/.exec(cr);
      if (m) totalSize = Number(m[1]);
    }

    const finalEnd =
      reqEnd !== undefined
        ? totalSize
          ? Math.min(reqEnd, totalSize - 1)
          : reqEnd
        : totalSize
          ? totalSize - 1
          : undefined;

    const contentType =
      firstRes.headers.get("content-type") ||
      stream.mimeType.split(";")[0] ||
      "audio/mp4";

    res.setHeader("Content-Type", contentType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");

    if (rangeHeader && totalSize !== undefined && finalEnd !== undefined) {
      res.status(206);
      res.setHeader("Content-Range", `bytes ${reqStart}-${finalEnd}/${totalSize}`);
      res.setHeader("Content-Length", String(finalEnd - reqStart + 1));
    } else if (totalSize !== undefined) {
      res.status(200);
      res.setHeader("Content-Length", String(totalSize - reqStart));
    } else {
      res.status(firstRes.status);
    }

    const writeBody = async (upRes: Response) => {
      if (!upRes.body) return 0;
      const reader = upRes.body.getReader();
      let sent = 0;
      try {
        while (!clientClosed) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            sent += value.byteLength;
            const ok = res.write(Buffer.from(value));
            if (!ok && !clientClosed) {
              await new Promise<void>((resolve) => res.once("drain", resolve));
            }
          }
        }
      } finally {
        reader.cancel().catch(() => {});
      }
      return sent;
    };

    const firstBytes = await writeBody(firstRes);
    let cursor = reqStart + firstBytes;

    // Stream remaining bounded 256 KiB chunks sequentially
    while (!clientClosed && (finalEnd === undefined || cursor <= finalEnd)) {
      if (firstBytes === 0) break;
      const nextEnd =
        finalEnd !== undefined
          ? Math.min(finalEnd, cursor + STREAM_CHUNK_BYTES - 1)
          : cursor + STREAM_CHUNK_BYTES - 1;
      const chunkRes = await fetchChunk(cursor, nextEnd);
      if (clientClosed) {
        chunkRes.body?.cancel().catch(() => {});
        break;
      }
      if (chunkRes.status === 416) {
        chunkRes.body?.cancel().catch(() => {});
        break;
      }
      if (!chunkRes.ok && chunkRes.status !== 206) {
        chunkRes.body?.cancel().catch(() => {});
        break;
      }
      const n = await writeBody(chunkRes);
      if (n === 0) break;
      cursor += n;
    }

    if (!res.writableEnded) res.end();
  } catch (err: any) {
    if (clientClosed || err?.name === "AbortError") {
      if (!res.headersSent) res.end();
      return;
    }
    if (!res.headersSent) {
      res.status(502).json({ error: err?.message || "Stream proxy error" });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

app.get("/api/artwork", async (req, res) => {
  try {
    const url = String(req.query.url || "");
    if (!url.startsWith("https://")) {
      return res.status(400).end();
    }
    const upstream = await fetch(url);
    if (!upstream.ok) return res.status(upstream.status).end();
    const ct = upstream.headers.get("content-type");
    if (ct) res.setHeader("Content-Type", ct);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("Access-Control-Allow-Origin", "*");
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  } catch {
    res.status(502).end();
  }
});

const distDir = path.resolve(process.cwd(), "dist");
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        }
      },
    })
  );
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/ws")) return next();
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.sendFile(path.join(distDir, "index.html"));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });
wss.on("connection", (ws) => {
  handleRoomSocket(ws);
});

const PORT = Number(process.env.PORT || 3000);
server.listen(PORT, "127.0.0.1", () => {
  console.log(`PikaDJ backend listening on http://127.0.0.1:${PORT}`);
});
