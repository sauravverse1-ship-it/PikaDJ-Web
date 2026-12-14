// InnerTube music backend adapted from PikaMusic (com.music.innertube & YTPlayerUtils)

export interface ClientConfig {
  clientName: string;
  clientVersion: string;
  clientId: string;
  userAgent: string;
  osName?: string;
  osVersion?: string;
  deviceMake?: string;
  deviceModel?: string;
  androidSdkVersion?: string;
  buildId?: string;
  cronetVersion?: string;
  packageName?: string;
}

const USER_AGENT_WEB =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";

const API_BASE = "https://music.youtube.com/youtubei/v1";
const ORIGIN_YTM = "https://music.youtube.com";

export const CLIENTS: Record<string, ClientConfig> = {
  WEB_REMIX: {
    clientName: "WEB_REMIX",
    clientVersion: "1.20260213.01.00",
    clientId: "67",
    userAgent: USER_AGENT_WEB,
  },
  ANDROID_VR_1_43_32: {
    clientName: "ANDROID_VR",
    clientVersion: "1.43.32",
    clientId: "28",
    userAgent:
      "com.google.android.apps.youtube.vr.oculus/1.43.32 (Linux; U; Android 12; en_US; Quest 3; Build/SQ3A.220605.009.A1; Cronet/107.0.5284.2)",
    osName: "Android",
    osVersion: "12",
    deviceMake: "Oculus",
    deviceModel: "Quest 3",
    androidSdkVersion: "32",
    buildId: "SQ3A.220605.009.A1",
    cronetVersion: "107.0.5284.2",
    packageName: "com.google.android.apps.youtube.vr.oculus",
  },
  VISIONOS: {
    clientName: "VISIONOS",
    clientVersion: "0.1",
    clientId: "101",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    osName: "visionOS",
    osVersion: "1.3.21O771",
    deviceMake: "Apple",
    deviceModel: "RealityDevice14,1",
  },
  IOS: {
    clientName: "IOS",
    clientVersion: "21.03.1",
    clientId: "5",
    userAgent:
      "com.google.ios.youtube/21.03.1 (iPhone16,2; U; CPU iOS 18_2 like Mac OS X;)",
    osVersion: "18.2.22C152",
  },
  ANDROID_VR_1_61_48: {
    clientName: "ANDROID_VR",
    clientVersion: "1.61.48",
    clientId: "28",
    userAgent:
      "com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12; en_US; Oculus Quest 3; Build/SQ3A.220605.009.A1; Cronet/132.0.6808.3)",
    osName: "Android",
    osVersion: "12",
    deviceMake: "Oculus",
    deviceModel: "Quest 3",
    androidSdkVersion: "32",
    buildId: "SQ3A.220605.009.A1",
    cronetVersion: "132.0.6808.3",
    packageName: "com.google.android.apps.youtube.vr.oculus",
  },
  ANDROID_VR_1_65_10: {
    clientName: "ANDROID_VR",
    clientVersion: "1.65.10",
    clientId: "28",
    userAgent:
      "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
    osName: "Android",
    osVersion: "12L",
    deviceMake: "Oculus",
    deviceModel: "Quest 3",
    androidSdkVersion: "32",
    buildId: "SQ3A.220605.009.A1",
    packageName: "com.google.android.apps.youtube.vr.oculus",
  },
  ANDROID_VR_NO_AUTH: {
    clientName: "ANDROID_VR",
    clientVersion: "1.61.48",
    clientId: "28",
    userAgent:
      "com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12; en_US; Oculus Quest 3; Build/SQ3A.220605.009.A1; Cronet/132.0.6808.3)",
  },
};

export const STREAM_FALLBACK_ORDER: ClientConfig[] = [
  CLIENTS.ANDROID_VR_1_43_32,
  CLIENTS.VISIONOS,
  CLIENTS.IOS,
  CLIENTS.ANDROID_VR_1_61_48,
  CLIENTS.ANDROID_VR_1_65_10,
  CLIENTS.ANDROID_VR_NO_AUTH,
];

export interface TrackItem {
  id: string;
  title: string;
  artists: string[];
  album?: string;
  albumId?: string;
  durationSec: number | null;
  thumbnail: string;
  explicit?: boolean;
  playlistId?: string;
  kind: "song" | "playlist" | "album";
  browseId?: string;
  subtitle?: string;
}

export interface HomeSection {
  title: string;
  subtitle?: string;
  items: TrackItem[];
}

export interface HomeChip {
  title: string;
  browseId?: string;
  params?: string;
}

export interface ResolvedStream {
  videoId: string;
  url: string;
  mimeType: string;
  bitrate: number;
  contentLength?: number;
  loudnessDb?: number;
  durationSec?: number;
  title: string;
  author: string;
  thumbnail: string;
  clientName: string;
  userAgent: string;
  expiresAt: number;
}

const SEARCH_FILTER_PARAMS: Record<string, string | undefined> = {
  all: undefined,
  songs: "EgWKAQIIAWoKEAoQAxAEEAkQBQ%3D%3D",
  playlists: "EgWKAQIoAWoKEAoQAxAEEAkQBQ%3D%3D",
  albums: "EgWKAQIYAWoKEAoQAxAEEAkQBQ%3D%3D",
  videos: "EgWKAQIQAWoKEAoQAxAEEAkQBQ%3D%3D",
};

let cachedVisitorData: string | undefined;

async function ytPost<T = any>(
  endpoint: string,
  client: ClientConfig,
  body: Record<string, any>,
  gl = "IN",
  hl = "en"
): Promise<T> {
  const payload = {
    context: {
      client: {
        clientName: client.clientName,
        clientVersion: client.clientVersion,
        ...(client.osName ? { osName: client.osName } : {}),
        ...(client.osVersion ? { osVersion: client.osVersion } : {}),
        ...(client.deviceMake ? { deviceMake: client.deviceMake } : {}),
        ...(client.deviceModel ? { deviceModel: client.deviceModel } : {}),
        ...(client.androidSdkVersion
          ? { androidSdkVersion: Number(client.androidSdkVersion) }
          : {}),
        gl,
        hl,
        ...(cachedVisitorData ? { visitorData: cachedVisitorData } : {}),
      },
    },
    ...body,
  };

  const res = await fetch(`${API_BASE}/${endpoint}?prettyPrint=false`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": client.userAgent,
      "X-Goog-Api-Format-Version": "1",
      "X-YouTube-Client-Name": client.clientId,
      "X-YouTube-Client-Version": client.clientVersion,
      "X-Origin": ORIGIN_YTM,
      Referer: `${ORIGIN_YTM}/`,
      ...(cachedVisitorData ? { "X-Goog-Visitor-Id": cachedVisitorData } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`InnerTube ${endpoint} HTTP ${res.status}`);
  }
  const data = (await res.json()) as any;
  if (data?.responseContext?.visitorData && !cachedVisitorData) {
    cachedVisitorData = data.responseContext.visitorData;
  }
  return data as T;
}

function getThumb(obj: any): string {
  const thumbs =
    obj?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ??
    obj?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails ??
    obj?.thumbnails;
  if (!Array.isArray(thumbs) || thumbs.length === 0) return "";
  const url = thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || "";
  return upscaleThumb(url);
}

function upscaleThumb(url: string): string {
  if (!url) return "";
  if (url.includes("lh3.googleusercontent.com")) {
    return url.replace(/=w\d+-h\d+[^&]*/, "=w544-h544-l90-rj");
  }
  return url;
}

function joinRuns(runs: any): string {
  if (!Array.isArray(runs)) return "";
  return runs.map((r: any) => r?.text ?? "").join("");
}

function parseDurationStr(text?: string): number | null {
  if (!text) return null;
  const parts = text.trim().split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function parseResponsiveItem(renderer: any): TrackItem | null {
  if (!renderer) return null;
  const flexCols = renderer.flexColumns || [];
  const firstRuns =
    flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const secondRuns =
    flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];

  const title = joinRuns(firstRuns);
  if (!title) return null;

  const videoId =
    renderer.playlistItemData?.videoId ||
    renderer.navigationEndpoint?.watchEndpoint?.videoId ||
    renderer.overlay?.musicItemThumbnailOverlayRenderer?.content
      ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
    firstRuns[0]?.navigationEndpoint?.watchEndpoint?.videoId;

  const browseId = renderer.navigationEndpoint?.browseEndpoint?.browseId;

  const artists: string[] = [];
  let album: string | undefined;
  let albumId: string | undefined;
  let durationSec: number | null = null;

  // Split by bullet separator " • "
  const segments: any[][] = [[]];
  for (const run of secondRuns) {
    if (run.text === " • " || run.text === " · ") {
      segments.push([]);
    } else {
      segments[segments.length - 1].push(run);
    }
  }

  // Last segment might be duration (e.g. "3:42")
  const lastSegText = joinRuns(segments[segments.length - 1]).trim();
  const parsedDur = parseDurationStr(lastSegText);
  if (parsedDur !== null) {
    durationSec = parsedDur;
    segments.pop();
  }

  // Also check fixedColumns for duration
  const fixedText =
    renderer.fixedColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text
      ?.runs?.[0]?.text;
  if (durationSec === null && fixedText) {
    durationSec = parseDurationStr(fixedText);
  }

  // Look through remaining segments for artists & album
  for (const seg of segments) {
    for (const run of seg) {
      const text = (run.text || "").trim();
      if (!text || text === "," || text === "&") continue;
      const bId = run.navigationEndpoint?.browseEndpoint?.browseId;
      if (bId?.startsWith("MPREb_")) {
        album = text;
        albumId = bId;
      } else if (
        text !== "Song" &&
        text !== "Video" &&
        text !== "Album" &&
        text !== "Playlist" &&
        text !== "Single" &&
        text !== "EP"
      ) {
        if (!album && bId?.startsWith("UC")) {
          artists.push(text);
        } else if (artists.length === 0 || (!bId && !text.match(/^\d+ (plays|views)/i))) {
          if (!text.match(/^\d[\d.,]*[KMB]? (plays|views|songs)/i) && !text.match(/^\d{4}$/)) {
            artists.push(text);
          }
        }
      }
    }
  }

  if (!album && flexCols[2]) {
    const col2Runs =
      flexCols[2]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
    const col2Text = joinRuns(col2Runs);
    if (col2Text) {
      album = col2Text;
      albumId = col2Runs[0]?.navigationEndpoint?.browseEndpoint?.browseId;
    }
  }

  const thumbnail = getThumb(renderer);
  if (!thumbnail) return null;

  if (videoId) {
    return {
      id: videoId,
      title,
      artists: artists.length ? artists : ["Unknown Artist"],
      album,
      albumId,
      durationSec,
      thumbnail,
      playlistId:
        renderer.overlay?.musicItemThumbnailOverlayRenderer?.content
          ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
          ?.playlistId,
      kind: "song",
    };
  }

  if (browseId) {
    const isAlbum =
      browseId.startsWith("MPREb_") || browseId.startsWith("OLAK5uy_");
    return {
      id: browseId,
      browseId,
      title,
      artists: artists.length ? artists : [joinRuns(secondRuns)],
      durationSec: null,
      thumbnail,
      playlistId:
        renderer.overlay?.musicItemThumbnailOverlayRenderer?.content
          ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchPlaylistEndpoint
          ?.playlistId || (browseId.startsWith("VL") ? browseId.slice(2) : undefined),
      kind: isAlbum ? "album" : "playlist",
      subtitle: joinRuns(secondRuns),
    };
  }

  return null;
}

function parseTwoRowItem(renderer: any): TrackItem | null {
  if (!renderer) return null;
  const title = joinRuns(renderer.title?.runs);
  if (!title) return null;
  const thumbnail = getThumb(renderer);
  if (!thumbnail) return null;
  const subtitle = joinRuns(renderer.subtitle?.runs);

  const watchEndpoint = renderer.navigationEndpoint?.watchEndpoint;
  const browseEndpoint = renderer.navigationEndpoint?.browseEndpoint;

  if (watchEndpoint?.videoId) {
    const artists = (renderer.subtitle?.runs || [])
      .filter((_: any, idx: number) => idx % 2 === 0)
      .map((r: any) => r.text)
      .filter((t: string) => t && t !== "Song");
    return {
      id: watchEndpoint.videoId,
      title,
      artists: artists.length ? artists : [subtitle || "Unknown Artist"],
      durationSec: null,
      thumbnail,
      playlistId: watchEndpoint.playlistId,
      kind: "song",
      subtitle,
    };
  }

  if (browseEndpoint?.browseId) {
    const bId: string = browseEndpoint.browseId;
    if (bId.startsWith("UC")) return null; // skip raw artist tiles for DJ mix cards
    const isAlbum = bId.startsWith("MPREb_") || bId.startsWith("OLAK5uy_");
    const playlistId =
      renderer.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content
        ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchPlaylistEndpoint
        ?.playlistId || (bId.startsWith("VL") ? bId.slice(2) : undefined);
    return {
      id: bId,
      browseId: bId,
      playlistId,
      title,
      artists: [subtitle || "Curated Mix"],
      durationSec: null,
      thumbnail,
      kind: isAlbum ? "album" : "playlist",
      subtitle,
    };
  }

  return null;
}

function parseSectionContents(contents: any[]): HomeSection[] {
  const sections: HomeSection[] = [];
  for (const content of contents || []) {
    const carousel = content.musicCarouselShelfRenderer;
    if (carousel) {
      const title = joinRuns(
        carousel.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs
      );
      const subtitle = joinRuns(
        carousel.header?.musicCarouselShelfBasicHeaderRenderer?.strapline?.runs
      );
      const items: TrackItem[] = [];
      for (const c of carousel.contents || []) {
        const parsed =
          parseTwoRowItem(c.musicTwoRowItemRenderer) ||
          parseResponsiveItem(c.musicResponsiveListItemRenderer);
        if (parsed) items.push(parsed);
      }
      if (title && items.length > 0) {
        sections.push({ title, subtitle: subtitle || undefined, items });
      }
      continue;
    }

    const shelf = content.musicShelfRenderer;
    if (shelf) {
      const title = joinRuns(shelf.title?.runs) || "Tracks";
      const items: TrackItem[] = [];
      for (const c of shelf.contents || []) {
        const parsed = parseResponsiveItem(c.musicResponsiveListItemRenderer);
        if (parsed) items.push(parsed);
      }
      if (items.length > 0) {
        sections.push({ title, items });
      }
    }
  }
  return sections;
}

export async function getHome(params?: string, browseId = "FEmusic_home") {
  const data = await ytPost("browse", CLIENTS.WEB_REMIX, {
    browseId,
    ...(params ? { params } : {}),
  });

  const sectionList =
    data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer
      ?.content?.sectionListRenderer;

  const chips: HomeChip[] = (sectionList?.header?.chipCloudRenderer?.chips || [])
    .map((c: any) => {
      const r = c.chipCloudChipRenderer;
      if (!r) return null;
      return {
        title: joinRuns(r.text?.runs),
        browseId: r.navigationEndpoint?.browseEndpoint?.browseId,
        params: r.navigationEndpoint?.browseEndpoint?.params,
      };
    })
    .filter((x: HomeChip | null): x is HomeChip => Boolean(x?.title));

  const sections = parseSectionContents(sectionList?.contents || []);
  return { chips, sections };
}

export async function getExplore() {
  const [exploreData, moods] = await Promise.all([
    ytPost("browse", CLIENTS.WEB_REMIX, { browseId: "FEmusic_explore" }),
    getMoodsAndGenres().catch(() => []),
  ]);
  const contents =
    exploreData?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]
      ?.tabRenderer?.content?.sectionListRenderer?.contents || [];
  const sections = parseSectionContents(contents);
  return { sections, moods };
}

export async function importSpotifyPlaylist(spotifyUrl: string) {
  const res = await fetch(spotifyUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
    },
  });
  if (!res.ok) throw new Error("Could not fetch Spotify URL");
  const html = await res.text();
  const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
  const playlistTitle = titleMatch
    ? titleMatch[1].replace(/\s*\|\s*Spotify.*$/i, "").trim()
    : "Imported Spotify Mix";

  // Extract track names/artists from Spotify meta/JSON tags
  const queries: string[] = [];
  const metaRegex = /content="([^"]*)"[^>]*property="music:song"|property="music:song"[^>]*content="([^"]*)"/gi;
  let m: RegExpExecArray | null;
  while ((m = metaRegex.exec(html)) !== null && queries.length < 15) {
    const u = m[1] || m[2];
    if (u) queries.push(u);
  }

  // Fallback: extract aria-label or track title patterns from embedded initial state
  const nameRegex = /"name":"([^"]{2,60})","type":"track"/g;
  const trackNames: string[] = [];
  while ((m = nameRegex.exec(html)) !== null && trackNames.length < 15) {
    trackNames.push(m[1]);
  }

  const searchTerms = trackNames.length > 0 ? trackNames : [playlistTitle];
  const resolved: TrackItem[] = [];
  const seen = new Set<string>();
  for (const term of searchTerms.slice(0, 10)) {
    try {
      const hits = await searchMusic(term, "songs");
      if (hits[0] && !seen.has(hits[0].id)) {
        seen.add(hits[0].id);
        resolved.push(hits[0]);
      }
    } catch {
      // skip failed track
    }
  }
  return { title: playlistTitle, songs: resolved };
}

export async function getMoodsAndGenres() {
  const data = await ytPost("browse", CLIENTS.WEB_REMIX, {
    browseId: "FEmusic_moods_and_genres",
  });
  const contents =
    data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer
      ?.content?.sectionListRenderer?.contents || [];

  const groups: { title: string; items: { title: string; color?: string; browseId: string; params: string }[] }[] = [];
  for (const content of contents) {
    const grid = content.gridRenderer;
    if (!grid) continue;
    const title = joinRuns(grid.header?.gridHeaderRenderer?.title?.runs) || "Moods & Genres";
    const items = (grid.items || [])
      .map((it: any) => {
        const btn = it.musicNavigationButtonRenderer;
        if (!btn) return null;
        const label = joinRuns(btn.buttonText?.runs);
        const ep = btn.clickCommand?.browseEndpoint;
        if (!label || !ep?.browseId || !ep?.params) return null;
        const stripe = btn.solid?.leftStripeColor;
        const color =
          typeof stripe === "number"
            ? `#${(stripe & 0xffffff).toString(16).padStart(6, "0")}`
            : undefined;
        return { title: label, color, browseId: ep.browseId, params: ep.params };
      })
      .filter(Boolean);
    if (items.length) groups.push({ title, items });
  }
  return groups;
}

export async function browseCategory(browseId: string, params?: string) {
  const data = await ytPost("browse", CLIENTS.WEB_REMIX, {
    browseId,
    ...(params ? { params } : {}),
  });
  const headerTitle =
    joinRuns(data?.header?.musicHeaderRenderer?.title?.runs) || "Browse";
  const contents =
    data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer
      ?.content?.sectionListRenderer?.contents || [];

  const sections: HomeSection[] = [];
  for (const c of contents) {
    if (c.gridRenderer) {
      const items = (c.gridRenderer.items || [])
        .map((i: any) => parseTwoRowItem(i.musicTwoRowItemRenderer))
        .filter(Boolean) as TrackItem[];
      if (items.length) {
        sections.push({
          title: joinRuns(c.gridRenderer.header?.gridHeaderRenderer?.title?.runs) || headerTitle,
          items,
        });
      }
    }
  }
  sections.push(...parseSectionContents(contents));
  return { title: headerTitle, sections };
}

export async function searchMusic(query: string, filter = "songs") {
  const params = SEARCH_FILTER_PARAMS[filter];
  const data = await ytPost("search", CLIENTS.WEB_REMIX, {
    query,
    ...(params ? { params } : {}),
  });

  const contents =
    data?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer
      ?.content?.sectionListRenderer?.contents || [];

  const items: TrackItem[] = [];
  for (const section of contents) {
    const card = section.musicCardShelfRenderer;
    if (card) {
      const topWatch = card.onTap?.watchEndpoint;
      const topTitle = joinRuns(card.title?.runs);
      const topThumb = getThumb(card);
      if (topWatch?.videoId && topTitle && topThumb) {
        items.push({
          id: topWatch.videoId,
          title: topTitle,
          artists: [joinRuns(card.subtitle?.runs) || "Top Result"],
          durationSec: null,
          thumbnail: topThumb,
          kind: "song",
        });
      }
      for (const c of card.contents || []) {
        const parsed = parseResponsiveItem(c.musicResponsiveListItemRenderer);
        if (parsed) items.push(parsed);
      }
    }
    const shelf = section.musicShelfRenderer;
    if (shelf) {
      for (const c of shelf.contents || []) {
        const parsed = parseResponsiveItem(c.musicResponsiveListItemRenderer);
        if (parsed) items.push(parsed);
      }
    }
  }

  // Deduplicate by id
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export async function getSearchSuggestions(input: string) {
  const data = await ytPost("music/get_search_suggestions", CLIENTS.WEB_REMIX, {
    input,
  });
  const queries: string[] = [];
  for (const item of data?.contents?.[0]?.searchSuggestionsSectionRenderer?.contents || []) {
    const text = joinRuns(item?.searchSuggestionRenderer?.suggestion?.runs);
    if (text) queries.push(text);
  }
  return queries;
}

export async function getPlaylistOrAlbum(id: string) {
  const browseId = id.startsWith("PL") || id.startsWith("RD") ? `VL${id}` : id;
  const data = await ytPost("browse", CLIENTS.WEB_REMIX, { browseId });

  const twoCol = data?.contents?.twoColumnBrowseResultsRenderer;
  const headerObj =
    twoCol?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]
      ?.musicResponsiveHeaderRenderer ||
    data?.header?.musicDetailHeaderRenderer ||
    data?.header?.musicResponsiveHeaderRenderer;

  const title = joinRuns(headerObj?.title?.runs) || "Mix";
  const subtitle = joinRuns(headerObj?.subtitle?.runs) || "";
  const description = joinRuns(
    headerObj?.description?.musicDescriptionShelfRenderer?.description?.runs
  );
  const thumbnail = getThumb(headerObj);

  const secondaryContents =
    twoCol?.secondaryContents?.sectionListRenderer?.contents ||
    data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer
      ?.content?.sectionListRenderer?.contents ||
    [];

  const songs: TrackItem[] = [];
  for (const sec of secondaryContents) {
    const list =
      sec.musicPlaylistShelfRenderer?.contents ||
      sec.musicShelfRenderer?.contents ||
      [];
    for (const row of list) {
      const parsed = parseResponsiveItem(row.musicResponsiveListItemRenderer);
      if (parsed && parsed.kind === "song") {
        if (!parsed.thumbnail && thumbnail) parsed.thumbnail = thumbnail;
        songs.push(parsed);
      }
    }
  }

  return {
    id,
    title,
    subtitle,
    description,
    thumbnail: thumbnail || songs[0]?.thumbnail || "",
    songs,
  };
}

export async function getNextAutoMix(videoId: string, playlistId?: string) {
  const data = await ytPost("next", CLIENTS.WEB_REMIX, {
    videoId,
    ...(playlistId ? { playlistId } : {}),
    isAudioOnly: true,
  });

  const tabs =
    data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer
      ?.watchNextTabbedResultsRenderer?.tabs || [];

  const panelContents =
    tabs[0]?.tabRenderer?.content?.musicQueueRenderer?.content
      ?.playlistPanelRenderer?.contents || [];

  const lyricsBrowseId =
    tabs[1]?.tabRenderer?.endpoint?.browseEndpoint?.browseId;

  const songs: TrackItem[] = [];
  for (const item of panelContents) {
    const v = item.playlistPanelVideoRenderer;
    if (!v?.videoId) continue;
    const title = joinRuns(v.title?.runs);
    const shortByline = joinRuns(v.shortBylineText?.runs);
    const artists = shortByline
      ? shortByline.split(" • ")[0].split(/[,&]/).map((s: string) => s.trim()).filter(Boolean)
      : ["Unknown Artist"];
    const durationSec = parseDurationStr(joinRuns(v.lengthText?.runs));
    const thumbnail = getThumb({ thumbnails: v.thumbnail?.thumbnails });
    songs.push({
      id: v.videoId,
      title: title || "Track",
      artists,
      durationSec,
      thumbnail,
      playlistId: v.navigationEndpoint?.watchEndpoint?.playlistId,
      kind: "song",
    });
  }

  return { songs, lyricsBrowseId };
}

export async function getLyrics(videoId: string): Promise<string | null> {
  const nextData = await getNextAutoMix(videoId);
  if (!nextData.lyricsBrowseId) return null;
  const browseData = await ytPost("browse", CLIENTS.WEB_REMIX, {
    browseId: nextData.lyricsBrowseId,
  });
  const contents =
    browseData?.contents?.sectionListRenderer?.contents || [];
  for (const c of contents) {
    const desc = c.musicDescriptionShelfRenderer?.description?.runs;
    if (desc) return joinRuns(desc);
  }
  return null;
}

const streamCache = new Map<string, ResolvedStream>();

export function invalidateStreamCache(videoId: string) {
  streamCache.delete(videoId);
}

export async function resolveAudioStream(
  videoId: string,
  forceRefresh = false
): Promise<ResolvedStream> {
  if (!forceRefresh) {
    const cached = streamCache.get(videoId);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return cached;
    }
  }

  let lastError = "No playable audio stream found";
  for (const client of STREAM_FALLBACK_ORDER) {
    try {
      const data = await ytPost("player", client, { videoId });
      const status = data?.playabilityStatus?.status;
      if (status !== "OK") {
        lastError = `${client.clientName}: ${status || "UNPLAYABLE"}`;
        continue;
      }

      const adaptive: any[] = data?.streamingData?.adaptiveFormats || [];
      const audioFormats = adaptive
        .filter((f) => typeof f.mimeType === "string" && f.mimeType.startsWith("audio/") && f.url)
        .sort((a, b) => {
          // Prefer AAC mp4a (widest Safari/Chrome/Android WebAudio support) then higher bitrate
          const aMp4 = a.mimeType.includes("audio/mp4") ? 1 : 0;
          const bMp4 = b.mimeType.includes("audio/mp4") ? 1 : 0;
          if (aMp4 !== bMp4) return bMp4 - aMp4;
          return (b.bitrate || 0) - (a.bitrate || 0);
        });

      const best = audioFormats[0];
      if (!best?.url) {
        lastError = `${client.clientName}: no direct audio URL`;
        continue;
      }

      const expiresIn = Number(data?.streamingData?.expiresInSeconds || 21600);
      const thumbs = data?.videoDetails?.thumbnail?.thumbnails || [];
      const bestThumb = upscaleThumb(thumbs[thumbs.length - 1]?.url || "");

      const resolved: ResolvedStream = {
        videoId,
        url: best.url,
        mimeType: best.mimeType,
        bitrate: Number(best.bitrate || 128000),
        contentLength: best.contentLength ? Number(best.contentLength) : undefined,
        loudnessDb: data?.playerConfig?.audioConfig?.loudnessDb,
        durationSec: data?.videoDetails?.lengthSeconds
          ? Number(data.videoDetails.lengthSeconds)
          : undefined,
        title: data?.videoDetails?.title || "Unknown Track",
        author: data?.videoDetails?.author || "Unknown Artist",
        thumbnail: bestThumb,
        clientName: client.clientName,
        userAgent: client.userAgent,
        expiresAt: Date.now() + Math.min(expiresIn, 18000) * 1000,
      };

      streamCache.set(videoId, resolved);
      return resolved;
    } catch (err: any) {
      lastError = `${client.clientName}: ${err?.message || "request failed"}`;
    }
  }

  throw new Error(`Failed to resolve stream for ${videoId} (${lastError})`);
}
