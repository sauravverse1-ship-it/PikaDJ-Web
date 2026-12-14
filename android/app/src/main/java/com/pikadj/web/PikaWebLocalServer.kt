package com.pikadj.web

import android.content.Context
import android.util.Log
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.min

class PikaWebLocalServer(private val context: Context) {

    companion object {
        private const val TAG = "PikaWebServer"
        private const val STREAM_CHUNK_BYTES = 262_144L // 256 KiB bounded chunks
    }

    private var serverSocket: ServerSocket? = null
    private val executor: ExecutorService = Executors.newCachedThreadPool()

    @Volatile
    private var running = false

    var port: Int = 0
        private set

    fun start(): Int {
        if (running && port > 0) return port
        val socket = ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"))
        serverSocket = socket
        port = socket.localPort
        running = true

        executor.execute {
            while (running) {
                try {
                    val client = socket.accept()
                    executor.execute { handleClient(client) }
                } catch (e: Exception) {
                    if (running) Log.w(TAG, "Accept error: ${e.message}")
                }
            }
        }
        return port
    }

    fun stop() {
        running = false
        runCatching { serverSocket?.close() }
        executor.shutdownNow()
    }

    private fun handleClient(socket: Socket) {
        socket.use { s ->
            s.soTimeout = 30_000
            val input = BufferedInputStream(s.getInputStream())
            val output = s.getOutputStream()

            val requestLine = readLine(input) ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 2) return
            val method = parts[0].uppercase()
            val rawTarget = parts[1]

            val headers = mutableMapOf<String, String>()
            while (true) {
                val line = readLine(input) ?: break
                if (line.isEmpty()) break
                val colon = line.indexOf(':')
                if (colon > 0) {
                    headers[line.substring(0, colon).trim().lowercase()] =
                        line.substring(colon + 1).trim()
                }
            }

            val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
            val bodyBytes = if (contentLength > 0) {
                val buf = ByteArray(contentLength)
                var read = 0
                while (read < contentLength) {
                    val n = input.read(buf, read, contentLength - read)
                    if (n <= 0) break
                    read += n
                }
                buf
            } else ByteArray(0)

            val qIdx = rawTarget.indexOf('?')
            val path = if (qIdx >= 0) rawTarget.substring(0, qIdx) else rawTarget
            val queryStr = if (qIdx >= 0) rawTarget.substring(qIdx + 1) else ""
            val query = parseQuery(queryStr)

            if (method == "OPTIONS") {
                sendText(output, 204, "text/plain", "")
                return
            }

            try {
                when {
                    path == "/api/health" -> {
                        sendJson(output, 200, JSONObject().put("ok", true).put("service", "PikaDJ InnerTube Backend"))
                    }
                    path == "/api/home" -> {
                        val data = InnerTubeClient.getHome(
                            params = query["params"],
                            browseId = query["browseId"]?.ifBlank { null } ?: "FEmusic_home"
                        )
                        sendJson(output, 200, data)
                    }
                    path == "/api/moods" -> {
                        sendJson(output, 200, JSONObject().put("groups", InnerTubeClient.getMoodsAndGenres()))
                    }
                    path == "/api/explore" -> {
                        sendJson(output, 200, InnerTubeClient.getExplore())
                    }
                    path == "/api/spotify-import" && method == "POST" -> {
                        val reqJson = runCatching { JSONObject(String(bodyBytes, StandardCharsets.UTF_8)) }.getOrNull()
                        val url = reqJson?.optString("url")?.trim() ?: ""
                        if (!url.contains("spotify.com")) {
                            sendJson(output, 400, JSONObject().put("error", "Enter a valid open.spotify.com link"))
                        } else {
                            sendJson(output, 200, InnerTubeClient.importSpotifyPlaylist(url))
                        }
                    }
                    path == "/api/browse" -> {
                        val browseId = query["browseId"] ?: ""
                        if (browseId.isBlank()) {
                            sendJson(output, 400, JSONObject().put("error", "browseId required"))
                        } else {
                            sendJson(output, 200, InnerTubeClient.browseCategory(browseId, query["params"]))
                        }
                    }
                    path == "/api/search" -> {
                        val q = query["q"]?.trim() ?: ""
                        val filter = query["filter"]?.ifBlank { null } ?: "songs"
                        if (q.isEmpty()) {
                            sendJson(output, 200, JSONObject().put("items", JSONArray()))
                        } else {
                            sendJson(output, 200, JSONObject().put("items", InnerTubeClient.searchMusic(q, filter)))
                        }
                    }
                    path == "/api/suggestions" -> {
                        val q = query["q"]?.trim() ?: ""
                        val queries = if (q.isEmpty()) JSONArray() else runCatching {
                            InnerTubeClient.getSearchSuggestions(q)
                        }.getOrDefault(JSONArray())
                        sendJson(output, 200, JSONObject().put("queries", queries))
                    }
                    path.startsWith("/api/playlist/") -> {
                        val id = URLDecoder.decode(path.removePrefix("/api/playlist/"), "UTF-8")
                        sendJson(output, 200, InnerTubeClient.getPlaylistOrAlbum(id))
                    }
                    path == "/api/next" -> {
                        val videoId = query["videoId"] ?: ""
                        if (videoId.isBlank()) {
                            sendJson(output, 400, JSONObject().put("error", "videoId required"))
                        } else {
                            sendJson(output, 200, InnerTubeClient.getNextAutoMix(videoId, query["playlistId"]))
                        }
                    }
                    path.startsWith("/api/lyrics/") -> {
                        val videoId = URLDecoder.decode(path.removePrefix("/api/lyrics/"), "UTF-8")
                        val lyrics = runCatching { InnerTubeClient.getLyrics(videoId) }.getOrNull()
                        sendJson(output, 200, JSONObject().put("lyrics", lyrics ?: JSONObject.NULL))
                    }
                    path.startsWith("/api/resolve/") -> {
                        val videoId = URLDecoder.decode(path.removePrefix("/api/resolve/"), "UTF-8")
                        val sMeta = InnerTubeClient.resolveAudioStream(videoId)
                        sendJson(output, 200, JSONObject().apply {
                            put("videoId", sMeta.videoId)
                            put("mimeType", sMeta.mimeType)
                            put("bitrate", sMeta.bitrate)
                            if (sMeta.loudnessDb != null) put("loudnessDb", sMeta.loudnessDb)
                            if (sMeta.durationSec != null) put("durationSec", sMeta.durationSec)
                            put("title", sMeta.title)
                            put("author", sMeta.author)
                            put("thumbnail", sMeta.thumbnail)
                            put("clientName", sMeta.clientName)
                            put("streamUrl", "/api/stream/${URLEncoder.encode(sMeta.videoId, "UTF-8")}")
                        })
                    }
                    path.startsWith("/api/stream/") -> {
                        val videoId = URLDecoder.decode(path.removePrefix("/api/stream/"), "UTF-8")
                        handleStreamProxy(videoId, headers["range"], output)
                    }
                    path == "/api/artwork" -> {
                        handleArtworkProxy(query["url"] ?: "", output)
                    }
                    else -> {
                        serveStaticAsset(path, output)
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Error handling $path: ${e.message}")
                runCatching {
                    sendJson(output, 502, JSONObject().put("error", e.message ?: "Server error"))
                }
            }
        }
    }

    private fun handleStreamProxy(videoId: String, rangeHeader: String?, output: OutputStream) {
        var stream = InnerTubeClient.resolveAudioStream(videoId)
        var reqStart = 0L
        var reqEnd: Long? = null
        if (!rangeHeader.isNullOrBlank()) {
            val m = Regex("^bytes=(\\d+)-(\\d*)$").find(rangeHeader.trim())
            if (m != null) {
                reqStart = m.groupValues[1].toLongOrNull() ?: 0L
                reqEnd = m.groupValues[2].toLongOrNull()
            }
        }

        fun fetchChunk(start: Long, end: Long): okhttp3.Response {
            val req = Request.Builder()
                .url(stream.streamDirectUrl)
                .header("User-Agent", stream.userAgent)
                .header("Range", "bytes=$start-$end")
                .build()
            var res = InnerTubeClient.http.newCall(req).execute()
            if (res.code == 403 || res.code == 410) {
                res.close()
                InnerTubeClient.invalidateStreamCache(videoId)
                stream = InnerTubeClient.resolveAudioStream(videoId, forceRefresh = true)
                val retryReq = Request.Builder()
                    .url(stream.streamDirectUrl)
                    .header("User-Agent", stream.userAgent)
                    .header("Range", "bytes=$start-$end")
                    .build()
                res = InnerTubeClient.http.newCall(retryReq).execute()
            }
            return res
        }

        val firstEnd = if (reqEnd != null) min(reqEnd, reqStart + STREAM_CHUNK_BYTES - 1) else reqStart + STREAM_CHUNK_BYTES - 1
        val firstRes = fetchChunk(reqStart, firstEnd)
        if (!firstRes.isSuccessful && firstRes.code != 206) {
            val code = firstRes.code
            firstRes.close()
            sendJson(output, code, JSONObject().put("error", "Upstream returned $code"))
            return
        }

        var totalSize = stream.contentLength
        firstRes.header("Content-Range")?.let { cr ->
            Regex("/(\\d+)$").find(cr)?.groupValues?.get(1)?.toLongOrNull()?.let {
                totalSize = it
            }
        }

        val finalEnd = when {
            reqEnd != null && totalSize != null -> min(reqEnd, totalSize!! - 1)
            reqEnd != null -> reqEnd
            totalSize != null -> totalSize!! - 1
            else -> null
        }

        val contentType = firstRes.header("Content-Type")
            ?: stream.mimeType.substringBefore(';').ifBlank { "audio/mp4" }

        val sb = StringBuilder()
        if (!rangeHeader.isNullOrBlank() && totalSize != null && finalEnd != null) {
            sb.append("HTTP/1.1 206 Partial Content\r\n")
            sb.append("Content-Range: bytes $reqStart-$finalEnd/$totalSize\r\n")
            sb.append("Content-Length: ${finalEnd - reqStart + 1}\r\n")
        } else if (totalSize != null) {
            sb.append("HTTP/1.1 200 OK\r\n")
            sb.append("Content-Length: ${totalSize!! - reqStart}\r\n")
        } else {
            sb.append("HTTP/1.1 ${firstRes.code} OK\r\n")
        }
        sb.append("Content-Type: $contentType\r\n")
        sb.append("Accept-Ranges: bytes\r\n")
        sb.append("Access-Control-Allow-Origin: *\r\n")
        sb.append("Cache-Control: no-store\r\n")
        sb.append("Connection: close\r\n\r\n")
        output.write(sb.toString().toByteArray(StandardCharsets.US_ASCII))

        fun pipeResponse(res: okhttp3.Response): Long {
            var written = 0L
            res.use { r ->
                val body = r.body?.byteStream() ?: return 0L
                val buf = ByteArray(16384)
                while (true) {
                    val n = body.read(buf)
                    if (n <= 0) break
                    output.write(buf, 0, n)
                    written += n
                }
                output.flush()
            }
            return written
        }

        val firstBytes = pipeResponse(firstRes)
        var cursor = reqStart + firstBytes

        while (firstBytes > 0 && (finalEnd == null || cursor <= finalEnd)) {
            val nextEnd = if (finalEnd != null) {
                min(finalEnd, cursor + STREAM_CHUNK_BYTES - 1)
            } else {
                cursor + STREAM_CHUNK_BYTES - 1
            }
            val chunkRes = fetchChunk(cursor, nextEnd)
            if (chunkRes.code == 416 || (!chunkRes.isSuccessful && chunkRes.code != 206)) {
                chunkRes.close()
                break
            }
            val n = pipeResponse(chunkRes)
            if (n <= 0) break
            cursor += n
        }
    }

    private fun handleArtworkProxy(url: String, output: OutputStream) {
        if (!url.startsWith("https://")) {
            sendText(output, 400, "text/plain", "Bad URL")
            return
        }
        val req = Request.Builder().url(url).build()
        InnerTubeClient.http.newCall(req).execute().use { res ->
            if (!res.isSuccessful) {
                sendText(output, res.code, "text/plain", "")
                return
            }
            val bytes = res.body?.bytes() ?: ByteArray(0)
            val ct = res.header("Content-Type") ?: "image/jpeg"
            sendBytes(output, 200, ct, bytes, "public, max-age=86400")
        }
    }

    private fun serveStaticAsset(rawPath: String, output: OutputStream) {
        val clean = rawPath.trimStart('/').takeIf { it.isNotBlank() } ?: "index.html"
        val assetPath = "web/$clean"
        val resolvedStream: Pair<String, InputStream> = try {
            clean to context.assets.open(assetPath)
        } catch (_: Exception) {
            "index.html" to context.assets.open("web/index.html")
        }

        val (fileName, stream) = resolvedStream
        val bytes = stream.use { it.readBytes() }
        val mime = when {
            fileName.endsWith(".html") -> "text/html; charset=utf-8"
            fileName.endsWith(".js") || fileName.endsWith(".mjs") -> "application/javascript; charset=utf-8"
            fileName.endsWith(".css") -> "text/css; charset=utf-8"
            fileName.endsWith(".json") -> "application/json; charset=utf-8"
            fileName.endsWith(".svg") -> "image/svg+xml"
            fileName.endsWith(".png") -> "image/png"
            fileName.endsWith(".jpg") || fileName.endsWith(".jpeg") -> "image/jpeg"
            fileName.endsWith(".woff2") -> "font/woff2"
            fileName.endsWith(".wasm") -> "application/wasm"
            else -> "application/octet-stream"
        }
        val cache = if (fileName.endsWith(".html")) "no-store, no-cache, must-revalidate" else "public, max-age=3600"
        sendBytes(output, 200, mime, bytes, cache)
    }

    private fun sendJson(output: OutputStream, status: Int, json: JSONObject) {
        val bytes = json.toString().toByteArray(StandardCharsets.UTF_8)
        sendBytes(output, status, "application/json; charset=utf-8", bytes, "no-store")
    }

    private fun sendText(output: OutputStream, status: Int, mime: String, text: String) {
        sendBytes(output, status, mime, text.toByteArray(StandardCharsets.UTF_8), "no-store")
    }

    private fun sendBytes(
        output: OutputStream,
        status: Int,
        mime: String,
        bytes: ByteArray,
        cacheControl: String
    ) {
        val statusText = when (status) {
            200 -> "OK"
            204 -> "No Content"
            400 -> "Bad Request"
            404 -> "Not Found"
            else -> "Error"
        }
        val headers = buildString {
            append("HTTP/1.1 $status $statusText\r\n")
            append("Content-Type: $mime\r\n")
            append("Content-Length: ${bytes.size}\r\n")
            append("Access-Control-Allow-Origin: *\r\n")
            append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n")
            append("Access-Control-Allow-Headers: Content-Type, Range\r\n")
            append("Cache-Control: $cacheControl\r\n")
            append("Connection: close\r\n\r\n")
        }
        output.write(headers.toByteArray(StandardCharsets.US_ASCII))
        if (bytes.isNotEmpty()) output.write(bytes)
        output.flush()
    }

    private fun readLine(input: InputStream): String? {
        val out = ByteArrayOutputStream()
        while (true) {
            val b = input.read()
            if (b == -1) return if (out.size() == 0) null else out.toString(StandardCharsets.ISO_8859_1.name())
            if (b == '\n'.code) break
            if (b != '\r'.code) out.write(b)
        }
        return out.toString(StandardCharsets.ISO_8859_1.name())
    }

    private fun parseQuery(query: String): Map<String, String> {
        if (query.isBlank()) return emptyMap()
        val map = mutableMapOf<String, String>()
        for (pair in query.split('&')) {
            val idx = pair.indexOf('=')
            if (idx > 0) {
                val k = URLDecoder.decode(pair.substring(0, idx), "UTF-8")
                val v = URLDecoder.decode(pair.substring(idx + 1), "UTF-8")
                map[k] = v
            }
        }
        return map
    }
}
