package com.pikadj.web

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

data class ClientConfig(
    val clientName: String,
    val clientVersion: String,
    val clientId: String,
    val userAgent: String,
    val osName: String? = null,
    val osVersion: String? = null,
    val deviceMake: String? = null,
    val deviceModel: String? = null,
    val androidSdkVersion: Int? = null
)

data class ResolvedStream(
    val videoId: String,
    val url: stringOrNull = null,
    val mimeType: String,
    val bitrate: Long,
    val contentLength: Long?,
    val loudnessDb: Double?,
    val durationSec: Long?,
    val title: String,
    val author: String,
    val thumbnail: String,
    val clientName: String,
    val userAgent: String,
    val expiresAtMs: Long
) {
    val streamDirectUrl: String get() = url ?: ""
}

typealias stringOrNull = String?

object InnerTubeClient {
    private const val API_BASE = "https://music.youtube.com/youtubei/v1"
    private const val ORIGIN_YTM = "https://music.youtube.com"

    val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private val WEB_REMIX = ClientConfig(
        clientName = "WEB_REMIX",
        clientVersion = "1.20260213.01.00",
        clientId = "67",
        userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36"
    )

    private val STREAM_FALLBACK_ORDER = listOf(
        ClientConfig(
            clientName = "ANDROID_VR",
            clientVersion = "1.43.32",
            clientId = "28",
            userAgent = "com.google.android.apps.youtube.vr.oculus/1.43.32 (Linux; U; Android 12; en_US; Quest 2; Build/SQ3A.220605.009.A1; Cronet/107.0.5284.2)",
            osName = "Android",
            osVersion = "12",
            deviceMake = "Oculus",
            deviceModel = "Quest 2",
            androidSdkVersion = 32
        ),
        ClientConfig(
            clientName = "VISIONOS",
            clientVersion = "0.1",
            clientId = "101",
            userAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
            osName = "visionOS",
            osVersion = "1.0",
            deviceMake = "Apple",
            deviceModel = "RealityDevice14,1"
        ),
        ClientConfig(
            clientName = "IOS",
            clientVersion = "21.03.1",
            clientId = "5",
            userAgent = "com.google.ios.youtube/21.03.1 (iPhone16,2; U; CPU iOS 18_2 like Mac OS X; en_US)",
            osName = "iPhone",
            osVersion = "18.2.22C152",
            deviceMake = "Apple",
            deviceModel = "iPhone16,2"
        ),
        ClientConfig(
            clientName = "ANDROID_VR",
            clientVersion = "1.61.48",
            clientId = "28",
            userAgent = "com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12; en_US; Oculus Quest 3; Build/SQ3A.220605.009.A1; Cronet/132.0.6808.3)",
            osName = "Android",
            osVersion = "12",
            deviceMake = "Oculus",
            deviceModel = "Quest 3",
            androidSdkVersion = 32
        ),
        ClientConfig(
            clientName = "ANDROID_VR",
            clientVersion = "1.65.10",
            clientId = "28",
            userAgent = "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12; en_US; Oculus Quest 3; Build/SQ3A.220605.009.A1; Cronet/132.0.6808.3)",
            osName = "Android",
            osVersion = "12",
            deviceMake = "Oculus",
            deviceModel = "Quest 3",
            androidSdkVersion = 32
        )
    )

    private val SEARCH_PARAMS = mapOf(
        "all" to null,
        "songs" to "EgWKAQIIAWoKEAoQAxAEEAkQBQ%3D%3D",
        "playlists" to "EgWKAQIoAWoKEAoQAxAEEAkQBQ%3D%3D",
        "albums" to "EgWKAQIYAWoKEAoQAxAEEAkQBQ%3D%3D",
        "videos" to "EgWKAQIQAWoKEAoQAxAEEAkQBQ%3D%3D"
    )

    @Volatile
    private var cachedVisitorData: String? = null
    private val streamCache = ConcurrentHashMap<String, ResolvedStream>()

    fun invalidateStreamCache(videoId: String) {
        streamCache.remove(videoId)
    }

    private fun ytPost(endpoint: String, client: ClientConfig, body: JSONObject): JSONObject {
        val clientObj = JSONObject().apply {
            put("clientName", client.clientName)
            put("clientVersion", client.clientVersion)
            client.osName?.let { put("osName", it) }
            client.osVersion?.let { put("osVersion", it) }
            client.deviceMake?.let { put("deviceMake", it) }
            client.deviceModel?.let { put("deviceModel", it) }
            client.androidSdkVersion?.let { put("androidSdkVersion", it) }
            put("gl", "IN")
            put("hl", "en")
            cachedVisitorData?.let { put("visitorData", it) }
        }
        val payload = JSONObject(body.toString()).apply {
            put("context", JSONObject().put("client", clientObj))
        }

        val reqBuilder = Request.Builder()
            .url("$API_BASE/$endpoint?prettyPrint=false")
            .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            .header("Content-Type", "application/json")
            .header("User-Agent", client.userAgent)
            .header("X-Goog-Api-Format-Version", "1")
            .header("X-YouTube-Client-Name", client.clientId)
            .header("X-YouTube-Client-Version", client.clientVersion)
            .header("X-Origin", ORIGIN_YTM)
            .header("Referer", "$ORIGIN_YTM/")

        cachedVisitorData?.let { reqBuilder.header("X-Goog-Visitor-Id", it) }

        http.newCall(reqBuilder.build()).execute().use { res ->
            if (!res.isSuccessful) {
                throw IllegalStateException("InnerTube $endpoint HTTP ${res.code}")
            }
            val text = res.body?.string() ?: "{}"
            val json = JSONObject(text)
            val vd = json.optJSONObject("responseContext")?.optString("visitorData")
            if (!vd.isNullOrBlank() && cachedVisitorData == null) {
                cachedVisitorData = vd
            }
            return json
        }
    }

    private fun upscaleThumb(url: String): String {
        if (url.isBlank()) return ""
        return if (url.contains("lh3.googleusercontent.com")) {
            url.replace(Regex("=w\\d+-h\\d+[^&]*"), "=w544-h544-l90-rj")
        } else url
    }

    private fun getThumb(obj: JSONObject?): String {
        if (obj == null) return ""
        val thumbs = obj.optJSONObject("thumbnail")
            ?.optJSONObject("musicThumbnailRenderer")
            ?.optJSONObject("thumbnail")
            ?.optJSONArray("thumbnails")
            ?: obj.optJSONObject("thumbnailRenderer")
                ?.optJSONObject("musicThumbnailRenderer")
                ?.optJSONObject("thumbnail")
                ?.optJSONArray("thumbnails")
            ?: obj.optJSONArray("thumbnails")
            ?: return ""
        if (thumbs.length() == 0) return ""
        val last = thumbs.optJSONObject(thumbs.length() - 1)?.optString("url")
            ?: thumbs.optJSONObject(0)?.optString("url")
            ?: ""
        return upscaleThumb(last)
    }

    private fun joinRuns(runs: JSONArray?): String {
        if (runs == null) return ""
        val sb = StringBuilder()
        for (i in 0 until runs.length()) {
            sb.append(runs.optJSONObject(i)?.optString("text") ?: "")
        }
        return sb.toString()
    }

    private fun parseDurationStr(text: String?): Long? {
        if (text.isNullOrBlank()) return null
        val parts = text.trim().split(":").mapNotNull { it.toLongOrNull() }
        return when (parts.size) {
            2 -> parts[0] * 60 + parts[1]
            3 -> parts[0] * 3600 + parts[1] * 60 + parts[2]
            else -> null
        }
    }

    private fun parseResponsiveItem(renderer: JSONObject?): JSONObject? {
        if (renderer == null) return null
        val flexCols = renderer.optJSONArray("flexColumns") ?: JSONArray()
        val firstRuns = flexCols.optJSONObject(0)
            ?.optJSONObject("musicResponsiveListItemFlexColumnRenderer")
            ?.optJSONObject("text")
            ?.optJSONArray("runs") ?: JSONArray()
        val secondRuns = flexCols.optJSONObject(1)
            ?.optJSONObject("musicResponsiveListItemFlexColumnRenderer")
            ?.optJSONObject("text")
            ?.optJSONArray("runs") ?: JSONArray()

        val title = joinRuns(firstRuns)
        if (title.isBlank()) return null

        val videoId = renderer.optJSONObject("playlistItemData")?.optString("videoId")?.takeIf { it.isNotBlank() }
            ?: renderer.optJSONObject("navigationEndpoint")?.optJSONObject("watchEndpoint")?.optString("videoId")?.takeIf { it.isNotBlank() }
            ?: renderer.optJSONObject("overlay")?.optJSONObject("musicItemThumbnailOverlayRenderer")
                ?.optJSONObject("content")?.optJSONObject("musicPlayButtonRenderer")
                ?.optJSONObject("playNavigationEndpoint")?.optJSONObject("watchEndpoint")
                ?.optString("videoId")?.takeIf { it.isNotBlank() }
            ?: firstRuns.optJSONObject(0)?.optJSONObject("navigationEndpoint")?.optJSONObject("watchEndpoint")
                ?.optString("videoId")?.takeIf { it.isNotBlank() }

        val browseId = renderer.optJSONObject("navigationEndpoint")?.optJSONObject("browseEndpoint")
            ?.optString("browseId")?.takeIf { it.isNotBlank() }

        val segments = mutableListOf<MutableList<JSONObject>>(mutableListOf())
        for (i in 0 until secondRuns.length()) {
            val run = secondRuns.optJSONObject(i) ?: continue
            val t = run.optString("text")
            if (t == " • " || t == " · ") {
                segments.add(mutableListOf())
            } else {
                segments.last().add(run)
            }
        }

        var durationSec: Long? = null
        if (segments.isNotEmpty()) {
            val lastSegText = segments.last().joinToString("") { it.optString("text") }.trim()
            val parsedDur = parseDurationStr(lastSegText)
            if (parsedDur != null) {
                durationSec = parsedDur
                segments.removeAt(segments.lastIndex)
            }
        }

        if (durationSec == null) {
            val fixedText = renderer.optJSONArray("fixedColumns")?.optJSONObject(0)
                ?.optJSONObject("musicResponsiveListItemFlexColumnRenderer")
                ?.optJSONObject("text")?.optJSONArray("runs")
                ?.optJSONObject(0)?.optString("text")
            durationSec = parseDurationStr(fixedText)
        }

        val artists = mutableListOf<String>()
        var album: String? = null
        var albumId: String? = null
        val skipWords = setOf("Song", "Video", "Album", "Playlist", "Single", "EP")
        val statsRegex = Regex("^\\d[\\d.,]*[KMB]? (plays|views|songs)$", RegexOption.IGNORE_CASE)
        val yearRegex = Regex("^\\d{4}$")

        for (seg in segments) {
            for (run in seg) {
                val text = run.optString("text").trim()
                if (text.isEmpty() || text == "," || text == "&") continue
                val bId = run.optJSONObject("navigationEndpoint")?.optJSONObject("browseEndpoint")?.optString("browseId") ?: ""
                if (bId.startsWith("MPREb_")) {
                    album = text
                    albumId = bId
                } else if (!skipWords.contains(text)) {
                    if (album == null && bId.startsWith("UC")) {
                        artists.add(text)
                    } else if (artists.isEmpty() || (bId.isEmpty() && !statsRegex.matches(text))) {
                        if (!statsRegex.matches(text) && !yearRegex.matches(text)) {
                            artists.add(text)
                        }
                    }
                }
            }
        }

        if (album == null && flexCols.length() > 2) {
            val col2Runs = flexCols.optJSONObject(2)
                ?.optJSONObject("musicResponsiveListItemFlexColumnRenderer")
                ?.optJSONObject("text")?.optJSONArray("runs")
            val col2Text = joinRuns(col2Runs)
            if (col2Text.isNotBlank()) {
                album = col2Text
                albumId = col2Runs?.optJSONObject(0)?.optJSONObject("navigationEndpoint")
                    ?.optJSONObject("browseEndpoint")?.optString("browseId")?.takeIf { it.isNotBlank() }
            }
        }

        val thumbnail = getThumb(renderer)
        if (thumbnail.isBlank()) return null

        if (!videoId.isNullOrBlank()) {
            val plId = renderer.optJSONObject("overlay")?.optJSONObject("musicItemThumbnailOverlayRenderer")
                ?.optJSONObject("content")?.optJSONObject("musicPlayButtonRenderer")
                ?.optJSONObject("playNavigationEndpoint")?.optJSONObject("watchEndpoint")
                ?.optString("playlistId")?.takeIf { it.isNotBlank() }
            return JSONObject().apply {
                put("id", videoId)
                put("title", title)
                put("artists", JSONArray(if (artists.isNotEmpty()) artists else listOf("Unknown Artist")))
                if (album != null) put("album", album)
                if (albumId != null) put("albumId", albumId)
                if (durationSec != null) put("durationSec", durationSec) else put("durationSec", JSONObject.NULL)
                put("thumbnail", thumbnail)
                if (plId != null) put("playlistId", plId)
                put("kind", "song")
            }
        }

        if (!browseId.isNullOrBlank()) {
            val isAlbum = browseId.startsWith("MPREb_") || browseId.startsWith("OLAK5uy_")
            val plId = renderer.optJSONObject("overlay")?.optJSONObject("musicItemThumbnailOverlayRenderer")
                ?.optJSONObject("content")?.optJSONObject("musicPlayButtonRenderer")
                ?.optJSONObject("playNavigationEndpoint")?.optJSONObject("watchPlaylistEndpoint")
                ?.optString("playlistId")?.takeIf { it.isNotBlank() }
                ?: if (browseId.startsWith("VL")) browseId.substring(2) else null
            return JSONObject().apply {
                put("id", browseId)
                put("browseId", browseId)
                put("title", title)
                put("artists", JSONArray(if (artists.isNotEmpty()) artists else listOf(joinRuns(secondRuns))))
                put("durationSec", JSONObject.NULL)
                put("thumbnail", thumbnail)
                if (plId != null) put("playlistId", plId)
                put("kind", if (isAlbum) "album" else "playlist")
                put("subtitle", joinRuns(secondRuns))
            }
        }

        return null
    }

    private fun parseTwoRowItem(renderer: JSONObject?): JSONObject? {
        if (renderer == null) return null
        val title = joinRuns(renderer.optJSONObject("title")?.optJSONArray("runs"))
        if (title.isBlank()) return null
        val thumbnail = getThumb(renderer)
        if (thumbnail.isBlank()) return null
        val subtitleRuns = renderer.optJSONObject("subtitle")?.optJSONArray("runs")
        val subtitle = joinRuns(subtitleRuns)

        val nav = renderer.optJSONObject("navigationEndpoint")
        val watchEndpoint = nav?.optJSONObject("watchEndpoint")
        val browseEndpoint = nav?.optJSONObject("browseEndpoint")

        val vid = watchEndpoint?.optString("videoId")?.takeIf { it.isNotBlank() }
        if (vid != null) {
            val artists = mutableListOf<String>()
            if (subtitleRuns != null) {
                for (i in 0 until subtitleRuns.length() step 2) {
                    val t = subtitleRuns.optJSONObject(i)?.optString("text") ?: ""
                    if (t.isNotBlank() && t != "Song") artists.add(t)
                }
            }
            return JSONObject().apply {
                put("id", vid)
                put("title", title)
                put("artists", JSONArray(if (artists.isNotEmpty()) artists else listOf(subtitle.ifBlank { "Unknown Artist" })))
                put("durationSec", JSONObject.NULL)
                put("thumbnail", thumbnail)
                watchEndpoint.optString("playlistId").takeIf { it.isNotBlank() }?.let { put("playlistId", it) }
                put("kind", "song")
                put("subtitle", subtitle)
            }
        }

        val bId = browseEndpoint?.optString("browseId")?.takeIf { it.isNotBlank() }
        if (bId != null) {
            if (bId.startsWith("UC")) return null
            val isAlbum = bId.startsWith("MPREb_") || bId.startsWith("OLAK5uy_")
            val plId = renderer.optJSONObject("thumbnailOverlay")?.optJSONObject("musicItemThumbnailOverlayRenderer")
                ?.optJSONObject("content")?.optJSONObject("musicPlayButtonRenderer")
                ?.optJSONObject("playNavigationEndpoint")?.optJSONObject("watchPlaylistEndpoint")
                ?.optString("playlistId")?.takeIf { it.isNotBlank() }
                ?: if (bId.startsWith("VL")) bId.substring(2) else null
            return JSONObject().apply {
                put("id", bId)
                put("browseId", bId)
                if (plId != null) put("playlistId", plId)
                put("title", title)
                put("artists", JSONArray(listOf(subtitle.ifBlank { "Curated Mix" })))
                put("durationSec", JSONObject.NULL)
                put("thumbnail", thumbnail)
                put("kind", if (isAlbum) "album" else "playlist")
                put("subtitle", subtitle)
            }
        }
        return null
    }

    private fun parseSectionContents(contents: JSONArray?): JSONArray {
        val sections = JSONArray()
        if (contents == null) return sections
        for (i in 0 until contents.length()) {
            val content = contents.optJSONObject(i) ?: continue
            val carousel = content.optJSONObject("musicCarouselShelfRenderer")
            if (carousel != null) {
                val header = carousel.optJSONObject("header")?.optJSONObject("musicCarouselShelfBasicHeaderRenderer")
                val title = joinRuns(header?.optJSONObject("title")?.optJSONArray("runs"))
                val subtitle = joinRuns(header?.optJSONObject("strapline")?.optJSONArray("runs"))
                val items = JSONArray()
                val carContents = carousel.optJSONArray("contents") ?: JSONArray()
                for (j in 0 until carContents.length()) {
                    val c = carContents.optJSONObject(j) ?: continue
                    val parsed = parseTwoRowItem(c.optJSONObject("musicTwoRowItemRenderer"))
                        ?: parseResponsiveItem(c.optJSONObject("musicResponsiveListItemRenderer"))
                    if (parsed != null) items.put(parsed)
                }
                if (title.isNotBlank() && items.length() > 0) {
                    sections.put(JSONObject().apply {
                        put("title", title)
                        if (subtitle.isNotBlank()) put("subtitle", subtitle)
                        put("items", items)
                    })
                }
                continue
            }

            val shelf = content.optJSONObject("musicShelfRenderer")
            if (shelf != null) {
                val title = joinRuns(shelf.optJSONObject("title")?.optJSONArray("runs")).ifBlank { "Tracks" }
                val items = JSONArray()
                val sc = shelf.optJSONArray("contents") ?: JSONArray()
                for (j in 0 until sc.length()) {
                    val c = sc.optJSONObject(j) ?: continue
                    val parsed = parseResponsiveItem(c.optJSONObject("musicResponsiveListItemRenderer"))
                    if (parsed != null) items.put(parsed)
                }
                if (items.length() > 0) {
                    sections.put(JSONObject().apply {
                        put("title", title)
                        put("items", items)
                    })
                }
            }
        }
        return sections
    }

    fun getHome(params: String?, browseId: String = "FEmusic_home"): JSONObject {
        val body = JSONObject().put("browseId", browseId)
        if (!params.isNullOrBlank()) body.put("params", params)
        val data = ytPost("browse", WEB_REMIX, body)

        val sectionList = data.optJSONObject("contents")
            ?.optJSONObject("singleColumnBrowseResultsRenderer")
            ?.optJSONArray("tabs")?.optJSONObject(0)
            ?.optJSONObject("tabRenderer")?.optJSONObject("content")
            ?.optJSONObject("sectionListRenderer")

        val chips = JSONArray()
        val rawChips = sectionList?.optJSONObject("header")?.optJSONObject("chipCloudRenderer")?.optJSONArray("chips")
        if (rawChips != null) {
            for (i in 0 until rawChips.length()) {
                val r = rawChips.optJSONObject(i)?.optJSONObject("chipCloudChipRenderer") ?: continue
                val title = joinRuns(r.optJSONObject("text")?.optJSONArray("runs"))
                if (title.isBlank()) continue
                val ep = r.optJSONObject("navigationEndpoint")?.optJSONObject("browseEndpoint")
                chips.put(JSONObject().apply {
                    put("title", title)
                    ep?.optString("browseId")?.takeIf { it.isNotBlank() }?.let { put("browseId", it) }
                    ep?.optString("params")?.takeIf { it.isNotBlank() }?.let { put("params", it) }
                })
            }
        }

        val sections = parseSectionContents(sectionList?.optJSONArray("contents"))
        return JSONObject().apply {
            put("chips", chips)
            put("sections", sections)
        }
    }

    fun getMoodsAndGenres(): JSONArray {
        val data = ytPost("browse", WEB_REMIX, JSONObject().put("browseId", "FEmusic_moods_and_genres"))
        val contents = data.optJSONObject("contents")
            ?.optJSONObject("singleColumnBrowseResultsRenderer")
            ?.optJSONArray("tabs")?.optJSONObject(0)
            ?.optJSONObject("tabRenderer")?.optJSONObject("content")
            ?.optJSONObject("sectionListRenderer")?.optJSONArray("contents") ?: JSONArray()

        val groups = JSONArray()
        for (i in 0 until contents.length()) {
            val grid = contents.optJSONObject(i)?.optJSONObject("gridRenderer") ?: continue
            val title = joinRuns(
                grid.optJSONObject("header")?.optJSONObject("gridHeaderRenderer")?.optJSONObject("title")?.optJSONArray("runs")
            ).ifBlank { "Moods & Genres" }
            val items = JSONArray()
            val rawItems = grid.optJSONArray("items") ?: JSONArray()
            for (j in 0 until rawItems.length()) {
                val btn = rawItems.optJSONObject(j)?.optJSONObject("musicNavigationButtonRenderer") ?: continue
                val label = joinRuns(btn.optJSONObject("buttonText")?.optJSONArray("runs"))
                val ep = btn.optJSONObject("clickCommand")?.optJSONObject("browseEndpoint")
                val bId = ep?.optString("browseId") ?: ""
                val prm = ep?.optString("params") ?: ""
                if (label.isBlank() || bId.isBlank() || prm.isBlank()) continue
                val obj = JSONObject().apply {
                    put("title", label)
                    put("browseId", bId)
                    put("params", prm)
                }
                val stripe = btn.optJSONObject("solid")?.opt("leftStripeColor")
                if (stripe is Number) {
                    val hex = String.format("#%06x", stripe.toInt() and 0xffffff)
                    obj.put("color", hex)
                }
                items.put(obj)
            }
            if (items.length() > 0) {
                groups.put(JSONObject().apply {
                    put("title", title)
                    put("items", items)
                })
            }
        }
        return groups
    }

    fun getExplore(): JSONObject {
        val exploreData = ytPost("browse", WEB_REMIX, JSONObject().put("browseId", "FEmusic_explore"))
        val contents = exploreData.optJSONObject("contents")
            ?.optJSONObject("singleColumnBrowseResultsRenderer")
            ?.optJSONArray("tabs")?.optJSONObject(0)
            ?.optJSONObject("tabRenderer")?.optJSONObject("content")
            ?.optJSONObject("sectionListRenderer")?.optJSONArray("contents")
        val sections = parseSectionContents(contents)
        val moods = runCatching { getMoodsAndGenres() }.getOrDefault(JSONArray())
        return JSONObject().apply {
            put("sections", sections)
            put("moods", moods)
        }
    }

    fun browseCategory(browseId: String, params: String?): JSONObject {
        val body = JSONObject().put("browseId", browseId)
        if (!params.isNullOrBlank()) body.put("params", params)
        val data = ytPost("browse", WEB_REMIX, body)
        val headerTitle = joinRuns(
            data.optJSONObject("header")?.optJSONObject("musicHeaderRenderer")?.optJSONObject("title")?.optJSONArray("runs")
        ).ifBlank { "Browse" }
        val contents = data.optJSONObject("contents")
            ?.optJSONObject("singleColumnBrowseResultsRenderer")
            ?.optJSONArray("tabs")?.optJSONObject(0)
            ?.optJSONObject("tabRenderer")?.optJSONObject("content")
            ?.optJSONObject("sectionListRenderer")?.optJSONArray("contents") ?: JSONArray()

        val sections = JSONArray()
        for (i in 0 until contents.length()) {
            val c = contents.optJSONObject(i) ?: continue
            val grid = c.optJSONObject("gridRenderer") ?: continue
            val items = JSONArray()
            val gItems = grid.optJSONArray("items") ?: JSONArray()
            for (j in 0 until gItems.length()) {
                val parsed = parseTwoRowItem(gItems.optJSONObject(j)?.optJSONObject("musicTwoRowItemRenderer"))
                if (parsed != null) items.put(parsed)
            }
            if (items.length() > 0) {
                val gTitle = joinRuns(
                    grid.optJSONObject("header")?.optJSONObject("gridHeaderRenderer")?.optJSONObject("title")?.optJSONArray("runs")
                ).ifBlank { headerTitle }
                sections.put(JSONObject().apply {
                    put("title", gTitle)
                    put("items", items)
                })
            }
        }
        val extra = parseSectionContents(contents)
        for (i in 0 until extra.length()) sections.put(extra.getJSONObject(i))
        return JSONObject().apply {
            put("title", headerTitle)
            put("sections", sections)
        }
    }

    fun searchMusic(query: String, filter: String = "songs"): JSONArray {
        val body = JSONObject().put("query", query)
        SEARCH_PARAMS[filter]?.let { body.put("params", it) }
        val data = ytPost("search", WEB_REMIX, body)

        val contents = data.optJSONObject("contents")
            ?.optJSONObject("tabbedSearchResultsRenderer")
            ?.optJSONArray("tabs")?.optJSONObject(0)
            ?.optJSONObject("tabRenderer")?.optJSONObject("content")
            ?.optJSONObject("sectionListRenderer")?.optJSONArray("contents") ?: JSONArray()

        val items = JSONArray()
        val seen = HashSet<String>()

        fun addUnique(obj: JSONObject?) {
            if (obj == null) return
            val id = obj.optString("id")
            if (id.isNotBlank() && seen.add(id)) {
                items.put(obj)
            }
        }

        for (i in 0 until contents.length()) {
            val section = contents.optJSONObject(i) ?: continue
            val card = section.optJSONObject("musicCardShelfRenderer")
            if (card != null) {
                val topVid = card.optJSONObject("onTap")?.optJSONObject("watchEndpoint")?.optString("videoId")
                val topTitle = joinRuns(card.optJSONObject("title")?.optJSONArray("runs"))
                val topThumb = getThumb(card)
                if (!topVid.isNullOrBlank() && topTitle.isNotBlank() && topThumb.isNotBlank()) {
                    addUnique(JSONObject().apply {
                        put("id", topVid)
                        put("title", topTitle)
                        put("artists", JSONArray(listOf(joinRuns(card.optJSONObject("subtitle")?.optJSONArray("runs")).ifBlank { "Top Result" })))
                        put("durationSec", JSONObject.NULL)
                        put("thumbnail", topThumb)
                        put("kind", "song")
                    })
                }
                val cc = card.optJSONArray("contents") ?: JSONArray()
                for (j in 0 until cc.length()) {
                    addUnique(parseResponsiveItem(cc.optJSONObject(j)?.optJSONObject("musicResponsiveListItemRenderer")))
                }
            }
            val shelf = section.optJSONObject("musicShelfRenderer")
            if (shelf != null) {
                val sc = shelf.optJSONArray("contents") ?: JSONArray()
                for (j in 0 until sc.length()) {
                    addUnique(parseResponsiveItem(sc.optJSONObject(j)?.optJSONObject("musicResponsiveListItemRenderer")))
                }
            }
        }
        return items
    }

    fun getSearchSuggestions(input: String): JSONArray {
        val data = ytPost("music/get_search_suggestions", WEB_REMIX, JSONObject().put("input", input))
        val queries = JSONArray()
        val contents = data.optJSONArray("contents")?.optJSONObject(0)
            ?.optJSONObject("searchSuggestionsSectionRenderer")?.optJSONArray("contents") ?: JSONArray()
        for (i in 0 until contents.length()) {
            val text = joinRuns(
                contents.optJSONObject(i)?.optJSONObject("searchSuggestionRenderer")?.optJSONObject("suggestion")?.optJSONArray("runs")
            )
            if (text.isNotBlank()) queries.put(text)
        }
        return queries
    }

    fun getPlaylistOrAlbum(id: String): JSONObject {
        val browseId = if (id.startsWith("PL") || id.startsWith("RD")) "VL$id" else id
        val data = ytPost("browse", WEB_REMIX, JSONObject().put("browseId", browseId))

        val twoCol = data.optJSONObject("contents")?.optJSONObject("twoColumnBrowseResultsRenderer")
        val headerObj = twoCol?.optJSONArray("tabs")?.optJSONObject(0)
            ?.optJSONObject("tabRenderer")?.optJSONObject("content")
            ?.optJSONObject("sectionListRenderer")?.optJSONArray("contents")
            ?.optJSONObject(0)?.optJSONObject("musicResponsiveHeaderRenderer")
            ?: data.optJSONObject("header")?.optJSONObject("musicDetailHeaderRenderer")
            ?: data.optJSONObject("header")?.optJSONObject("musicResponsiveHeaderRenderer")

        val title = joinRuns(headerObj?.optJSONObject("title")?.optJSONArray("runs")).ifBlank { "Mix" }
        val subtitle = joinRuns(headerObj?.optJSONObject("subtitle")?.optJSONArray("runs"))
        val description = joinRuns(
            headerObj?.optJSONObject("description")?.optJSONObject("musicDescriptionShelfRenderer")
                ?.optJSONObject("description")?.optJSONArray("runs")
        )
        val thumbnail = getThumb(headerObj)

        val secondaryContents = twoCol?.optJSONObject("secondaryContents")
            ?.optJSONObject("sectionListRenderer")?.optJSONArray("contents")
            ?: data.optJSONObject("contents")?.optJSONObject("singleColumnBrowseResultsRenderer")
                ?.optJSONArray("tabs")?.optJSONObject(0)?.optJSONObject("tabRenderer")
                ?.optJSONObject("content")?.optJSONObject("sectionListRenderer")?.optJSONArray("contents")
            ?: JSONArray()

        val songs = JSONArray()
        for (i in 0 until secondaryContents.length()) {
            val sec = secondaryContents.optJSONObject(i) ?: continue
            val list = sec.optJSONObject("musicPlaylistShelfRenderer")?.optJSONArray("contents")
                ?: sec.optJSONObject("musicShelfRenderer")?.optJSONArray("contents")
                ?: continue
            for (j in 0 until list.length()) {
                val parsed = parseResponsiveItem(list.optJSONObject(j)?.optJSONObject("musicResponsiveListItemRenderer"))
                if (parsed != null && parsed.optString("kind") == "song") {
                    if (parsed.optString("thumbnail").isBlank() && thumbnail.isNotBlank()) {
                        parsed.put("thumbnail", thumbnail)
                    }
                    songs.put(parsed)
                }
            }
        }

        val finalThumb = thumbnail.ifBlank { songs.optJSONObject(0)?.optString("thumbnail") ?: "" }
        return JSONObject().apply {
            put("id", id)
            put("title", title)
            put("subtitle", subtitle)
            put("description", description)
            put("thumbnail", finalThumb)
            put("songs", songs)
        }
    }

    fun getNextAutoMix(videoId: String, playlistId: String?): JSONObject {
        val body = JSONObject().apply {
            put("videoId", videoId)
            if (!playlistId.isNullOrBlank()) put("playlistId", playlistId)
            put("isAudioOnly", true)
        }
        val data = ytPost("next", WEB_REMIX, body)

        val tabs = data.optJSONObject("contents")
            ?.optJSONObject("singleColumnMusicWatchNextResultsRenderer")
            ?.optJSONObject("tabbedRenderer")
            ?.optJSONObject("watchNextTabbedResultsRenderer")
            ?.optJSONArray("tabs") ?: JSONArray()

        val panelContents = tabs.optJSONObject(0)?.optJSONObject("tabRenderer")
            ?.optJSONObject("content")?.optJSONObject("musicQueueRenderer")
            ?.optJSONObject("content")?.optJSONObject("playlistPanelRenderer")
            ?.optJSONArray("contents") ?: JSONArray()

        val lyricsBrowseId = tabs.optJSONObject(1)?.optJSONObject("tabRenderer")
            ?.optJSONObject("endpoint")?.optJSONObject("browseEndpoint")
            ?.optString("browseId")?.takeIf { it.isNotBlank() }

        val songs = JSONArray()
        for (i in 0 until panelContents.length()) {
            val v = panelContents.optJSONObject(i)?.optJSONObject("playlistPanelVideoRenderer") ?: continue
            val vid = v.optString("videoId")
            if (vid.isBlank()) continue
            val title = joinRuns(v.optJSONObject("title")?.optJSONArray("runs")).ifBlank { "Track" }
            val shortByline = joinRuns(v.optJSONObject("shortBylineText")?.optJSONArray("runs"))
            val artists = if (shortByline.isNotBlank()) {
                shortByline.split(" • ")[0].split(Regex("[,&]")).map { it.trim() }.filter { it.isNotEmpty() }
            } else listOf("Unknown Artist")
            val durationSec = parseDurationStr(joinRuns(v.optJSONObject("lengthText")?.optJSONArray("runs")))
            val thumb = getThumb(JSONObject().put("thumbnails", v.optJSONObject("thumbnail")?.optJSONArray("thumbnails")))
            songs.put(JSONObject().apply {
                put("id", vid)
                put("title", title)
                put("artists", JSONArray(artists))
                if (durationSec != null) put("durationSec", durationSec) else put("durationSec", JSONObject.NULL)
                put("thumbnail", thumb)
                v.optJSONObject("navigationEndpoint")?.optJSONObject("watchEndpoint")
                    ?.optString("playlistId")?.takeIf { it.isNotBlank() }?.let { put("playlistId", it) }
                put("kind", "song")
            })
        }

        return JSONObject().apply {
            put("songs", songs)
            if (lyricsBrowseId != null) put("lyricsBrowseId", lyricsBrowseId)
        }
    }

    fun getLyrics(videoId: String): String? {
        val nextData = getNextAutoMix(videoId, null)
        val browseId = nextData.optString("lyricsBrowseId")
        if (browseId.isBlank()) return null
        val browseData = ytPost("browse", WEB_REMIX, JSONObject().put("browseId", browseId))
        val contents = browseData.optJSONObject("contents")?.optJSONObject("sectionListRenderer")?.optJSONArray("contents") ?: return null
        for (i in 0 until contents.length()) {
            val desc = contents.optJSONObject(i)?.optJSONObject("musicDescriptionShelfRenderer")
                ?.optJSONObject("description")?.optJSONArray("runs")
            if (desc != null) return joinRuns(desc)
        }
        return null
    }

    fun importSpotifyPlaylist(spotifyUrl: String): JSONObject {
        val req = Request.Builder()
            .url(spotifyUrl)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36")
            .build()
        val html = http.newCall(req).execute().use { res ->
            if (!res.isSuccessful) throw IllegalStateException("Could not fetch Spotify URL")
            res.body?.string() ?: ""
        }
        val titleMatch = Regex("<title>([^<]+)</title>", RegexOption.IGNORE_CASE).find(html)
        val playlistTitle = titleMatch?.groupValues?.get(1)
            ?.replace(Regex("\\s*\\|\\s*Spotify.*$", RegexOption.IGNORE_CASE), "")
            ?.trim() ?: "Imported Spotify Mix"

        val nameRegex = Regex("\"name\":\"([^\"]{2,60})\",\"type\":\"track\"")
        val trackNames = nameRegex.findAll(html).map { it.groupValues[1] }.take(15).toList()
        val searchTerms = if (trackNames.isNotEmpty()) trackNames else listOf(playlistTitle)

        val resolved = JSONArray()
        val seen = HashSet<String>()
        for (term in searchTerms.take(10)) {
            runCatching {
                val hits = searchMusic(term, "songs")
                if (hits.length() > 0) {
                    val first = hits.getJSONObject(0)
                    val id = first.optString("id")
                    if (id.isNotBlank() && seen.add(id)) {
                        resolved.put(first)
                    }
                }
            }
        }
        return JSONObject().apply {
            put("title", playlistTitle)
            put("songs", resolved)
        }
    }

    fun resolveAudioStream(videoId: String, forceRefresh: Boolean = false): ResolvedStream {
        if (!forceRefresh) {
            val cached = streamCache[videoId]
            if (cached != null && cached.expiresAtMs > System.currentTimeMillis() + 60_000L) {
                return cached
            }
        }

        var lastError = "No playable audio stream found"
        for (client in STREAM_FALLBACK_ORDER) {
            try {
                val data = ytPost("player", client, JSONObject().put("videoId", videoId))
                val status = data.optJSONObject("playabilityStatus")?.optString("status")
                if (status != "OK") {
                    lastError = "${client.clientName}: ${status ?: "UNPLAYABLE"}"
                    continue
                }

                val adaptive = data.optJSONObject("streamingData")?.optJSONArray("adaptiveFormats") ?: JSONArray()
                val candidates = mutableListOf<JSONObject>()
                for (i in 0 until adaptive.length()) {
                    val fmt = adaptive.optJSONObject(i) ?: continue
                    val mime = fmt.optString("mimeType")
                    val url = fmt.optString("url")
                    if (mime.startsWith("audio/") && url.isNotBlank()) {
                        candidates.add(fmt)
                    }
                }
                candidates.sortWith { a, b ->
                    val aMp4 = if (a.optString("mimeType").contains("audio/mp4")) 1 else 0
                    val bMp4 = if (b.optString("mimeType").contains("audio/mp4")) 1 else 0
                    if (aMp4 != bMp4) bMp4 - aMp4 else b.optLong("bitrate", 0) compareTo a.optLong("bitrate", 0)
                }

                val best = candidates.firstOrNull()
                val bestUrl = best?.optString("url")
                if (best == null || bestUrl.isNullOrBlank()) {
                    lastError = "${client.clientName}: no direct audio URL"
                    continue
                }

                val expiresIn = data.optJSONObject("streamingData")?.optLong("expiresInSeconds", 21600L) ?: 21600L
                val thumbs = data.optJSONObject("videoDetails")?.optJSONObject("thumbnail")?.optJSONArray("thumbnails")
                val bestThumb = if (thumbs != null && thumbs.length() > 0) {
                    upscaleThumb(thumbs.optJSONObject(thumbs.length() - 1)?.optString("url") ?: "")
                } else ""

                val loudness = data.optJSONObject("playerConfig")?.optJSONObject("audioConfig")?.let {
                    if (it.has("loudnessDb")) it.optDouble("loudnessDb") else null
                }
                val duration = data.optJSONObject("videoDetails")?.optString("lengthSeconds")?.toLongOrNull()

                val resolved = ResolvedStream(
                    videoId = videoId,
                    url = bestUrl,
                    mimeType = best.optString("mimeType"),
                    bitrate = best.optLong("bitrate", 128000L),
                    contentLength = best.optString("contentLength").toLongOrNull(),
                    loudnessDb = loudness,
                    durationSec = duration,
                    title = data.optJSONObject("videoDetails")?.optString("title")?.ifBlank { "Unknown Track" } ?: "Unknown Track",
                    author = data.optJSONObject("videoDetails")?.optString("author")?.ifBlank { "Unknown Artist" } ?: "Unknown Artist",
                    thumbnail = bestThumb,
                    clientName = client.clientName,
                    userAgent = client.userAgent,
                    expiresAtMs = System.currentTimeMillis() + minOf(expiresIn, 18000L) * 1000L
                )
                streamCache[videoId] = resolved
                return resolved
            } catch (e: Exception) {
                lastError = "${client.clientName}: ${e.message ?: "request failed"}"
            }
        }
        throw IllegalStateException("Failed to resolve stream for $videoId ($lastError)")
    }
}
