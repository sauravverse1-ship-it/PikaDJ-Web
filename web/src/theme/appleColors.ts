// Ported from PikaMusic AppleColors.kt for adaptive album-art background tinting

export interface AdaptiveThemeColors {
  pageBg: string;
  glowColor: string;
  accentColor: string;
  isLight: boolean;
}

const DEFAULT_COLORS: AdaptiveThemeColors = {
  pageBg: "#121216",
  glowColor: "rgba(250, 45, 72, 0.34)",
  accentColor: "#FA2D48",
  isLight: false,
};

function linear(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

// Mirrors PikaMusic AppleColors.pageBackground
function darkenByLuminance(r: number, g: number, b: number): [number, number, number] {
  const y = luminance(r, g, b);
  if (y <= 0.1) return [r, g, b];
  const d = 165.9 * y;
  return [clampByte(r - d), clampByte(g - d), clampByte(b - d)];
}

function estimateFromPixels(pixels: Uint8ClampedArray, width: number, height: number): [number, number, number] {
  const levels = 32;
  const buckets = levels * levels * levels;
  const mass = new Float64Array(buckets);
  const sr = new Float64Array(buckets);
  const sg = new Float64Array(buckets);
  const sb = new Float64Array(buckets);
  let total = 0;
  let tr = 0;
  let tg = 0;
  let tb = 0;

  const rows = Math.max(1, Math.floor(height / 3));
  const hw = width / 2;
  const hh = height / 2;

  for (let y = 0; y < rows; y++) {
    const ny = (y - hh) / hh;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      const nx = (x - hw) / hw;
      const w = 1 + 0.5 * (nx * nx + ny * ny);
      total += w;
      tr += r * w;
      tg += g * w;
      tb += b * w;

      const qr = r >> 3;
      const qg = g >> 3;
      const qb = b >> 3;
      const bucket = (qr << 10) | (qg << 5) | qb;
      if (bucket === 0) continue;
      mass[bucket] += w;
      sr[bucket] += r * w;
      sg[bucket] += g * w;
      sb[bucket] += b * w;
    }
  }

  let best = -1;
  let bestMass = 0;
  for (let i = 1; i < buckets; i++) {
    if (mass[i] > bestMass) {
      bestMass = mass[i];
      best = i;
    }
  }

  if (best < 0 || bestMass <= 0) {
    return total > 0 ? [tr / total, tg / total, tb / total] : [20, 20, 24];
  }
  return [sr[best] / bestMass, sg[best] / bestMass, sb[best] / bestMass];
}

const colorCache = new Map<string, AdaptiveThemeColors>();

export async function extractArtworkColors(thumbnailUrl?: string): Promise<AdaptiveThemeColors> {
  if (!thumbnailUrl) return DEFAULT_COLORS;
  const cached = colorCache.get(thumbnailUrl);
  if (cached) return cached;

  try {
    const src = thumbnailUrl.startsWith("https://")
      ? `/api/artwork?url=${encodeURIComponent(thumbnailUrl)}`
      : thumbnailUrl;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = src;
    });

    const size = 48;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return DEFAULT_COLORS;

    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    const [r, g, b] = estimateFromPixels(data, size, size);
    let [pr, pg, pb] = darkenByLuminance(r, g, b);

    // Ensure dark-glass legibility on hero surfaces
    let steps = 0;
    while (luminance(pr, pg, pb) > 0.14 && steps++ < 10) {
      pr = Math.round(pr * 0.85);
      pg = Math.round(pg * 0.85);
      pb = Math.round(pb * 0.85);
    }

    // Boost saturation slightly for ambient glow
    const maxC = Math.max(r, g, b, 1);
    const boost = Math.min(1.4, 230 / maxC);
    const gr = clampByte(r * boost);
    const gg = clampByte(g * boost);
    const gb = clampByte(b * boost);

    const result: AdaptiveThemeColors = {
      pageBg: rgbToHex(pr, pg, pb),
      glowColor: `rgba(${gr}, ${gg}, ${gb}, 0.44)`,
      accentColor: luminance(gr, gg, gb) > 0.12 ? rgbToHex(gr, gg, gb) : "#FA2D48",
      isLight: false,
    };
    colorCache.set(thumbnailUrl, result);
    return result;
  } catch {
    return DEFAULT_COLORS;
  }
}
