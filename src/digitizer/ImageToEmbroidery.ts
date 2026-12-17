import type {
  EmbroideryDesign,
  RawCommandInput,
  RawParsedEmbroidery,
  UnifiedThreadColor,
} from "../core/EmbroideryDesign";
import { normalizeEmbroideryDesignAsync } from "../core/StitchNormalizer";
import { generateRunningPath, generateSatinPath, type Pt } from "./StitchPrimitives";

export type DigitizerStitchStyle = "auto" | "photostitch" | "tatami_outline" | "satin_lineart";
export type BackgroundMode = "auto_flood" | "auto_global" | "white_only" | "custom_color" | "none";
export type DetailLevel = "standard" | "high" | "ultra";
export type ImageSourceType = "auto" | "graphic" | "photo_garment";

export interface UploadedImagePreset {
  isFullScenePhoto: boolean;
  isPhotographic: boolean;
  borderUniformRatio: number;
  recommendedStyle: DigitizerStitchStyle;
  recommendedBgMode: BackgroundMode;
  recommendedMaxColors: number;
  recommendedDetailLevel: DetailLevel;
  recommendedRowSpacing: number;
  recommendedWidthMm: number;
}

export interface ImageDigitizeOptions {
  designName: string;
  targetWidthMm: number; // e.g. 120 mm
  maxColors: number; // 2..8
  rowSpacingMm: number; // 0.36..0.75 mm
  stitchLengthMm: number; // 2.2..4.5 mm
  stitchStyle: DigitizerStitchStyle;
  backgroundMode: BackgroundMode;
  bgTolerance: number; // 12..95
  includeUnderlay: boolean;
  includeOutline: boolean;
  mirrorSymmetry: boolean;
  trimThresholdMm: number; // 2.0 mm
  detailLevel?: DetailLevel;
  imageSourceType?: ImageSourceType;
  customBgHex?: string;
  denoisePhoto?: boolean;
  colorOverrides?: Record<number, string>;
  excludedColorIndices?: number[];
}

export const DEFAULT_IMAGE_DIGITIZE_OPTIONS: ImageDigitizeOptions = {
  designName: "Blouse_From_Image",
  targetWidthMm: 120,
  maxColors: 4,
  rowSpacingMm: 0.42,
  stitchLengthMm: 3.2,
  stitchStyle: "auto",
  backgroundMode: "auto_global",
  bgTolerance: 44,
  includeUnderlay: true,
  includeOutline: true,
  mirrorSymmetry: false,
  trimThresholdMm: 2.2,
  detailLevel: "high",
  imageSourceType: "auto",
  denoisePhoto: true,
};

export interface ImageAccuracyMetrics {
  overallMatchPct: number;
  coverageIoU: number;
  colorMatchPct: number;
  satinBranches: number;
  tatamiRegions: number;
  runningBranches: number;
  dotMotifs: number;
  stitchPreviewRgba?: Uint8ClampedArray;
  stitchPreviewW?: number;
  stitchPreviewH?: number;
}

export interface QuantizedPreviewResult {
  width: number;
  height: number;
  previewRgba: Uint8ClampedArray;
  paletteHex: string[];
  colorPixelCounts: number[];
  foregroundPixels: number;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface Lab {
  l: number;
  a: number;
  b: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  const v = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(v)) return { r: 255, g: 255, b: 255 };
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}

function srgbChannelToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function rgbToLab(r: number, g: number, b: number): Lab {
  const lr = srgbChannelToLinear(r);
  const lg = srgbChannelToLinear(g);
  const lb = srgbChannelToLinear(b);

  // sRGB D65 -> XYZ
  const x = (lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375) / 0.95047;
  const y = lr * 0.2126729 + lg * 0.7151522 + lb * 0.072175;
  const z = (lr * 0.0193339 + lg * 0.119192 + lb * 0.9503041) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

function labDist(p: Lab, q: Lab): number {
  const dl = p.l - q.l;
  const da = p.a - q.a;
  const db = p.b - q.b;
  return Math.sqrt(dl * dl + da * da + db * db);
}

function weightedRgbDist(a: RGB, b: RGB): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(0.30 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
}

/**
 * Estimates dominant border background using 3D histogram mode so stray garment edges
 * touching one side of a photo do not corrupt white studio backgrounds into gray.
 */
function estimateModalBorderColor(data: Uint8ClampedArray, w: number, h: number): RGB {
  const buckets = new Map<number, { count: number; sr: number; sg: number; sb: number }>();
  const sample = (x: number, y: number) => {
    const p = (y * w + x) * 4;
    if (data[p + 3] < 95) return;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = buckets.get(key);
    if (cur) {
      cur.count++;
      cur.sr += r;
      cur.sg += g;
      cur.sb += b;
    } else {
      buckets.set(key, { count: 1, sr: r, sg: g, sb: b });
    }
  };

  const rim = Math.min(3, Math.floor(Math.min(w, h) * 0.04) + 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (y < rim || y >= h - rim || x < rim || x >= w - rim) {
        sample(x, y);
      }
    }
  }

  let best: { count: number; sr: number; sg: number; sb: number } | null = null;
  for (const b of buckets.values()) {
    if (!best || b.count > best.count) best = b;
  }
  if (!best || best.count === 0) return { r: 255, g: 255, b: 255 };
  return {
    r: best.sr / best.count,
    g: best.sg / best.count,
    b: best.sb / best.count,
  };
}

/**
 * Lightweight 3x3 edge-preserving bilateral filter: suppresses JPEG compression ringing
 * inside solid/fabric regions while keeping sharp embroidery edges untouched.
 */
function bilateralDenoiseRgb(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 3);
  const invRange2 = 1 / (2 * 22 * 22);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p4 = idx * 4;
      const p3 = idx * 3;
      const cr = data[p4];
      const cg = data[p4 + 1];
      const cb = data[p4 + 2];

      if (x === 0 || x === w - 1 || y === 0 || y === h - 1 || data[p4 + 3] < 95) {
        out[p3] = cr;
        out[p3 + 1] = cg;
        out[p3 + 2] = cb;
        continue;
      }

      let sr = cr;
      let sg = cg;
      let sb = cb;
      let wSum = 1;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const np4 = ((y + dy) * w + (x + dx)) * 4;
          if (data[np4 + 3] < 95) continue;
          const nr = data[np4];
          const ng = data[np4 + 1];
          const nb = data[np4 + 2];
          const d2 = 0.3 * (nr - cr) ** 2 + 0.59 * (ng - cg) ** 2 + 0.11 * (nb - cb) ** 2;
          const wt = (dx === 0 || dy === 0 ? 0.65 : 0.45) * Math.exp(-d2 * invRange2);
          sr += nr * wt;
          sg += ng * wt;
          sb += nb * wt;
          wSum += wt;
        }
      }

      out[p3] = Math.round(sr / wSum);
      out[p3 + 1] = Math.round(sg / wSum);
      out[p3 + 2] = Math.round(sb / wSum);
    }
  }

  return out;
}

export function resolveWorkingMaxDim(detailLevel: DetailLevel = "high"): number {
  if (detailLevel === "ultra") return 640;
  if (detailLevel === "standard") return 320;
  return 480;
}

/**
 * Inspects a newly uploaded image quickly to distinguish full-frame camera portraits/scenes
 * from isolated blouse graphics/motifs on a uniform studio backdrop.
 */
export function analyzeUploadedImagePreset(img: HTMLImageElement): UploadedImagePreset {
  const nw = img.naturalWidth || img.width || 120;
  const nh = img.naturalHeight || img.height || 120;
  const imgData = extractWorkingImageData(img, 140, false);
  const { width: w, height: h, data } = imgData;
  const bgEst = estimateModalBorderColor(data, w, h);

  let rimCount = 0;
  let uniformCount = 0;
  const checkRim = (x: number, y: number) => {
    const p = (y * w + x) * 4;
    rimCount++;
    if (data[p + 3] < 95 || weightedRgbDist({ r: data[p], g: data[p + 1], b: data[p + 2] }, bgEst) <= 38) {
      uniformCount++;
    }
  };
  for (let x = 0; x < w; x++) {
    checkRim(x, 0);
    checkRim(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    checkRim(0, y);
    checkRim(w - 1, y);
  }

  const borderUniformRatio = rimCount > 0 ? uniformCount / rimCount : 1;
  const emptyMask = new Uint8Array(w * h);
  const isPhotographic = detectIsPhotographicImage(data, w, h, emptyMask);
  const isFullScenePhoto = isPhotographic && borderUniformRatio < 0.62;
  const aspect = nw / Math.max(1, nh);

  if (isFullScenePhoto) {
    // Size vertical family portraits cleanly around ~210-240mm hoop height so facial features remain large enough to detail
    const recWidth =
      aspect < 0.75 ? Math.max(115, Math.min(180, Math.round(235 * aspect))) : 165;
    return {
      isFullScenePhoto: true,
      isPhotographic: true,
      borderUniformRatio,
      recommendedStyle: "photostitch",
      recommendedBgMode: "none",
      recommendedMaxColors: 8,
      recommendedDetailLevel: "ultra",
      recommendedRowSpacing: 0.36,
      recommendedWidthMm: recWidth,
    };
  }

  return {
    isFullScenePhoto: false,
    isPhotographic,
    borderUniformRatio,
    recommendedStyle: "auto",
    recommendedBgMode: "auto_global",
    recommendedMaxColors: 4,
    recommendedDetailLevel: "high",
    recommendedRowSpacing: 0.42,
    recommendedWidthMm: 120,
  };
}

/**
 * Downsamples an HTMLImageElement onto an offscreen canvas with optional horizontal
 * left-to-right mirror symmetry (useful for blouse necklines).
 */
export function extractWorkingImageData(
  img: HTMLImageElement,
  maxDim = 480,
  mirrorSymmetry = false,
): ImageData {
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  const scale = Math.min(1, maxDim / Math.max(nw, nh, 1));
  const w = Math.max(16, Math.round(nw * scale));
  const h = Math.max(16, Math.round(nh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);

  if (mirrorSymmetry) {
    const halfW = Math.floor(w / 2);
    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(canvas, 0, 0, halfW, h, 0, 0, halfW, h);
    ctx.restore();
  }

  return ctx.getImageData(0, 0, w, h);
}

/**
 * Removes background, denoises JPEG artifacts while keeping crisp edges,
 * performs perceptual CIE Lab K-Means++ thread separation with outline/accent
 * preservation, cleans anti-aliased edge halos, and orders light fills -> dark outlines.
 */
function detectIsPhotographicImage(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  bgMask: Uint8Array,
): boolean {
  let fgChecked = 0;
  let softGradCount = 0;
  const uniqueRgb = new Set<number>();
  const stride = Math.max(1, Math.floor((w * h) / 14000));
  for (let i = w + 1; i < w * (h - 1) - 1; i += stride) {
    if (bgMask[i] || bgMask[i + 1] || bgMask[i + w]) continue;
    const p = i * 4;
    uniqueRgb.add((data[p] << 16) | (data[p + 1] << 8) | data[p + 2]);
    const d1 = Math.abs(data[p] - data[p + 4]) + Math.abs(data[p + 1] - data[p + 5]) + Math.abs(data[p + 2] - data[p + 6]);
    const pD = (i + w) * 4;
    const d2 = Math.abs(data[p] - data[pD]) + Math.abs(data[p + 1] - data[pD + 1]) + Math.abs(data[p + 2] - data[pD + 2]);
    const g = Math.max(d1, d2);
    fgChecked++;
    if (g >= 6 && g <= 46) softGradCount++;
  }
  return fgChecked > 40 && (softGradCount / fgChecked > 0.14 || uniqueRgb.size > 480);
}

/**
 * Strips JPEG / anti-aliased edge transition halos (pixels sitting on the RGB line
 * between border background color and adjacent solid interior cloth/motif pixels).
 */
function stripBorderAntiAliasHalos(
  smoothRgb: Uint8Array,
  bgMask: Uint8Array,
  w: number,
  h: number,
  targetBg: RGB,
): void {
  const nearBg = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (bgMask[idx]) continue;
      if (
        bgMask[idx - 1] ||
        bgMask[idx + 1] ||
        bgMask[idx - w] ||
        bgMask[idx + w] ||
        (x > 1 && bgMask[idx - 2]) ||
        (x + 2 < w && bgMask[idx + 2]) ||
        (y > 1 && bgMask[idx - 2 * w]) ||
        (y + 2 < h && bgMask[idx + 2 * w])
      ) {
        nearBg[idx] = 1;
      }
    }
  }

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = y * w + x;
      if (!nearBg[idx]) continue;

      const c: RGB = {
        r: smoothRgb[idx * 3],
        g: smoothRgb[idx * 3 + 1],
        b: smoothRgb[idx * 3 + 2],
      };

      // Locate a clean interior pixel (not touching bgMask) within 3-px neighborhood
      let interior: RGB | null = null;
      let minDistBg2 = Infinity;
      for (let dy = -2; dy <= 2 && !interior; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nIdx = (y + dy) * w + (x + dx);
          if (bgMask[nIdx] || nearBg[nIdx]) continue;
          const ic: RGB = {
            r: smoothRgb[nIdx * 3],
            g: smoothRgb[nIdx * 3 + 1],
            b: smoothRgb[nIdx * 3 + 2],
          };
          const d = weightedRgbDist(c, ic);
          if (d < minDistBg2) {
            minDistBg2 = d;
            interior = ic;
          }
        }
      }
      if (!interior) continue;

      const vx = interior.r - targetBg.r;
      const vy = interior.g - targetBg.g;
      const vz = interior.b - targetBg.b;
      const vLen2 = vx * vx + vy * vy + vz * vz;
      if (vLen2 < 1800) continue; // Low contrast edges are valid subtle shades

      const px = c.r - targetBg.r;
      const py = c.g - targetBg.g;
      const pz = c.b - targetBg.b;
      const t = (px * vx + py * vy + pz * vz) / vLen2;
      if (t > 0.04 && t < 0.88) {
        const perp = Math.hypot(px - t * vx, py - t * vy, pz - t * vz);
        if (perp < 36) {
          // Pure linear background-to-foreground blur ramp!
          if (t < 0.56) {
            bgMask[idx] = 1;
          } else {
            smoothRgb[idx * 3] = Math.round(interior.r);
            smoothRgb[idx * 3 + 1] = Math.round(interior.g);
            smoothRgb[idx * 3 + 2] = Math.round(interior.b);
          }
        }
      }
    }
  }
}

export function quantizeImageToThreadMap(
  imgData: ImageData,
  opts: ImageDigitizeOptions,
): {
  width: number;
  height: number;
  labelMap: Int16Array; // -1 = background, 0..k-1 = thread index
  palette: RGB[];
  preview: QuantizedPreviewResult;
  isPhoto: boolean;
} {
  const { width: w, height: h, data } = imgData;
  const total = w * h;

  const bgMask = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (data[i * 4 + 3] < 95) bgMask[i] = 1;
  }

  const isPhotoStitch = opts.stitchStyle === "photostitch";
  const isPhoto =
    opts.imageSourceType === "photo_garment" || isPhotoStitch
      ? true
      : opts.imageSourceType === "graphic"
        ? false
        : detectIsPhotographicImage(data, w, h, bgMask);

  const useDenoise = isPhotoStitch
    ? false
    : opts.denoisePhoto !== undefined
      ? opts.denoisePhoto && (isPhoto || opts.imageSourceType === "photo_garment")
      : isPhoto;
  const smoothRgb = useDenoise
    ? bilateralDenoiseRgb(data, w, h)
    : (() => {
        const raw = new Uint8Array(total * 3);
        for (let i = 0; i < total; i++) {
          raw[i * 3] = data[i * 4];
          raw[i * 3 + 1] = data[i * 4 + 1];
          raw[i * 3 + 2] = data[i * 4 + 2];
        }
        return raw;
      })();

  const getRgb = (idx: number): RGB => ({
    r: smoothRgb[idx * 3],
    g: smoothRgb[idx * 3 + 1],
    b: smoothRgb[idx * 3 + 2],
  });

  if (opts.backgroundMode !== "none") {
    const targetBg: RGB =
      opts.backgroundMode === "white_only"
        ? { r: 255, g: 255, b: 255 }
        : opts.backgroundMode === "custom_color" && opts.customBgHex
          ? hexToRgb(opts.customBgHex)
          : estimateModalBorderColor(data, w, h);

    const tol = opts.bgTolerance;
    if (opts.backgroundMode === "auto_flood") {
      const visited = new Uint8Array(total);
      const queue = new Int32Array(total);
      let head = 0;
      let tail = 0;

      const trySeed = (idx: number) => {
        if (visited[idx]) return;
        visited[idx] = 1;
        const p4 = idx * 4;
        if (data[p4 + 3] < 95 || weightedRgbDist(getRgb(idx), targetBg) <= tol) {
          bgMask[idx] = 1;
          queue[tail++] = idx;
        }
      };

      for (let x = 0; x < w; x++) {
        trySeed(x);
        trySeed((h - 1) * w + x);
      }
      for (let y = 1; y < h - 1; y++) {
        trySeed(y * w);
        trySeed(y * w + (w - 1));
      }

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur / w) | 0;
        if (cx > 0) trySeed(cur - 1);
        if (cx + 1 < w) trySeed(cur + 1);
        if (cy > 0) trySeed(cur - w);
        if (cy + 1 < h) trySeed(cur + w);
      }
    } else {
      for (let i = 0; i < total; i++) {
        if (bgMask[i]) continue;
        if (weightedRgbDist(getRgb(i), targetBg) <= tol) {
          bgMask[i] = 1;
        }
      }
    }

    // Eliminate blended anti-aliased edge halos between backdrop and dark cloth/motifs
    stripBorderAntiAliasHalos(smoothRgb, bgMask, w, h, targetBg);
  }

  const fgIndices: number[] = [];
  for (let i = 0; i < total; i++) {
    if (!bgMask[i]) fgIndices.push(i);
  }
  if (fgIndices.length < 8) {
    throw new Error(
      "No foreground motif pixels detected after background removal. Try lowering background tolerance or changing Background Removal.",
    );
  }

  // Convert foreground colors once to perceptual CIE Lab
  const fgLab = new Map<number, Lab>();
  const labL = new Float32Array(total);
  const labA = new Float32Array(total);
  const labB = new Float32Array(total);
  for (const idx of fgIndices) {
    const rgb = getRgb(idx);
    const lab = rgbToLab(rgb.r, rgb.g, rgb.b);
    labL[idx] = lab.l;
    labA[idx] = lab.a;
    labB[idx] = lab.b;
    fgLab.set(idx, lab);
  }

  // Select centroid candidates: flat interiors + local dark/vivid ridge extrema (rejects linear ramp anti-alias halos)
  const centroidPool: number[] = [];
  for (const idx of fgIndices) {
    const cx = idx % w;
    const cy = (idx / w) | 0;
    if (cx === 0 || cx + 1 >= w || cy === 0 || cy + 1 >= h) continue;
    const lIdx = idx - 1;
    const rIdx = idx + 1;
    const uIdx = idx - w;
    const dIdx = idx + w;
    if (bgMask[lIdx] || bgMask[rIdx] || bgMask[uIdx] || bgMask[dIdx]) continue;

    const curL = labL[idx];
    const maxGradX = Math.abs(labL[lIdx] - labL[rIdx]);
    const maxGradY = Math.abs(labL[uIdx] - labL[dIdx]);
    const localDiff = Math.max(
      Math.hypot(curL - labL[lIdx], labA[idx] - labA[lIdx], labB[idx] - labB[lIdx]),
      Math.hypot(curL - labL[rIdx], labA[idx] - labA[rIdx], labB[idx] - labB[rIdx]),
      Math.hypot(curL - labL[uIdx], labA[idx] - labA[uIdx], labB[idx] - labB[uIdx]),
      Math.hypot(curL - labL[dIdx], labA[idx] - labA[dIdx], labB[idx] - labB[dIdx]),
    );

    const isRampX = (labL[lIdx] < curL && curL < labL[rIdx]) || (labL[lIdx] > curL && curL > labL[rIdx]);
    const isRampY = (labL[uIdx] < curL && curL < labL[dIdx]) || (labL[uIdx] > curL && curL > labL[dIdx]);
    const chroma = Math.hypot(labA[idx], labB[idx]);

    // Keep flat interiors + sharp stroke ridges (non-monotonic valleys/peaks & crisp vivid centers)
    if (localDiff <= 14 || (!isRampX && !isRampY && (curL < 38 || chroma > 34)) || (maxGradX < 6 && maxGradY < 6)) {
      centroidPool.push(idx);
    }
  }
  const pool = centroidPool.length >= 24 ? centroidPool : fgIndices;

  const k = Math.max(1, Math.min(12, opts.maxColors));
  const sampleStride = Math.max(1, Math.floor(pool.length / 11000));
  const sampleIndices: number[] = [];
  for (let i = 0; i < pool.length; i += sampleStride) {
    sampleIndices.push(pool[i]);
  }

  // Deterministic chroma-first K-Means++ initialization in CIE Lab space
  let seedIdx = sampleIndices[0];
  let bestScore = -1;
  for (const idx of sampleIndices) {
    const chroma = Math.hypot(labA[idx], labB[idx]);
    if (chroma > bestScore) {
      bestScore = chroma;
      seedIdx = idx;
    }
  }

  const centroidsLab: Lab[] = [{ l: labL[seedIdx], a: labA[seedIdx], b: labB[seedIdx] }];
  const minDistSq = new Float32Array(sampleIndices.length).fill(Infinity);

  for (let c = 1; c < k; c++) {
    let farthestSamplePos = 0;
    let farthestVal = -1;
    for (let s = 0; s < sampleIndices.length; s++) {
      const idx = sampleIndices[s];
      const cur: Lab = { l: labL[idx], a: labA[idx], b: labB[idx] };
      const d = labDist(cur, centroidsLab[c - 1]);
      // In PhotoStitch, give extra saliency to vivid clothes, skin tones, and dark eye/hair contours in central zone
      const px = idx % w;
      const py = (idx / w) | 0;
      const centerW = isPhotoStitch ? 1.0 + 0.55 * (1 - Math.min(1, Math.hypot(px / w - 0.5, py / h - 0.45) * 1.6)) : 1.0;
      const chromaBoost = (1 + Math.min(0.65, Math.hypot(cur.a, cur.b) / 115)) * centerW;
      if (d < minDistSq[s]) minDistSq[s] = d;
      const weighted = minDistSq[s] * chromaBoost;
      if (weighted > farthestVal) {
        farthestVal = weighted;
        farthestSamplePos = s;
      }
    }
    const chosen = sampleIndices[farthestSamplePos];
    centroidsLab.push({ l: labL[chosen], a: labA[chosen], b: labB[chosen] });
  }

  // 14 K-Means iterations in CIE Lab (PhotoStitch preserves highlights & colors evenly; photo_garment merges zari glare)
  const lumaWeight = isPhotoStitch ? 0.85 : isPhoto ? 0.45 : 1.0;
  const chromaWeight = isPhotoStitch ? 1.25 : isPhoto ? 1.45 : 1.0;

  const sumL = new Float64Array(k);
  const sumA = new Float64Array(k);
  const sumB = new Float64Array(k);
  const sumR = new Float64Array(k);
  const sumG = new Float64Array(k);
  const sumBc = new Float64Array(k);
  const counts = new Int32Array(k);
  const centroidsRgb: RGB[] = centroidsLab.map((_, c) => getRgb(c === 0 ? seedIdx : sampleIndices[0]));

  for (let iter = 0; iter < 14; iter++) {
    sumL.fill(0);
    sumA.fill(0);
    sumB.fill(0);
    sumR.fill(0);
    sumG.fill(0);
    sumBc.fill(0);
    counts.fill(0);

    for (const idx of sampleIndices) {
      const colL = labL[idx];
      const colA = labA[idx];
      const colB = labB[idx];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dl = colL - centroidsLab[c].l;
        const da = colA - centroidsLab[c].a;
        const db = colB - centroidsLab[c].b;
        const d = dl * dl * lumaWeight + (da * da + db * db) * chromaWeight;
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      const rgb = getRgb(idx);
      sumL[bestC] += colL;
      sumA[bestC] += colA;
      sumB[bestC] += colB;
      sumR[bestC] += rgb.r;
      sumG[bestC] += rgb.g;
      sumBc[bestC] += rgb.b;
      counts[bestC]++;
    }

    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        centroidsLab[c] = {
          l: sumL[c] / counts[c],
          a: sumA[c] / counts[c],
          b: sumB[c] / counts[c],
        };
        centroidsRgb[c] = {
          r: sumR[c] / counts[c],
          g: sumG[c] / counts[c],
          b: sumBc[c] / counts[c],
        };
      }
    }
  }

  // Assign every foreground pixel to nearest Lab cluster and refine RGB averages on clean interior assignments
  const rawLabel = new Int16Array(total).fill(-1);
  const refinedR = new Float64Array(k);
  const refinedG = new Float64Array(k);
  const refinedB = new Float64Array(k);
  const refinedCnt = new Int32Array(k);

  for (const idx of fgIndices) {
    const colL = labL[idx];
    const colA = labA[idx];
    const colB = labB[idx];
    let bestC = 0;
    let bestD = Infinity;
    for (let c = 0; c < k; c++) {
      const dl = colL - centroidsLab[c].l;
      const da = colA - centroidsLab[c].a;
      const db = colB - centroidsLab[c].b;
      const d = dl * dl * lumaWeight + (da * da + db * db) * chromaWeight;
      if (d < bestD) {
        bestD = d;
        bestC = c;
      }
    }
    rawLabel[idx] = bestC;
    const rgb = getRgb(idx);
    refinedR[bestC] += rgb.r;
    refinedG[bestC] += rgb.g;
    refinedB[bestC] += rgb.b;
    refinedCnt[bestC]++;
  }

  for (let c = 0; c < k; c++) {
    if (refinedCnt[c] > 0) {
      centroidsRgb[c] = {
        r: refinedR[c] / refinedCnt[c],
        g: refinedG[c] / refinedCnt[c],
        b: refinedB[c] / refinedCnt[c],
      };
    }
  }

  // For PhotoStitch, ensure the darkest cluster stays deep enough for crisp eyes/eyebrows/glasses contours
  if (isPhotoStitch && k >= 4) {
    let minC = 0;
    for (let c = 1; c < k; c++) {
      if (centroidsLab[c].l < centroidsLab[minC].l) minC = c;
    }
    if (centroidsLab[minC].l > 22) {
      centroidsLab[minC] = { l: 11, a: 1, b: -2 };
      centroidsRgb[minC] = { r: 22, g: 24, b: 30 };
    }
  }

  // Optional gentle serpentine Floyd-Steinberg optical dithering for PhotoStitch skin/cloth smoothness
  if (isPhotoStitch && fgIndices.length > 32) {
    const errR = new Float32Array(total);
    const errG = new Float32Array(total);
    const errB = new Float32Array(total);
    const ditherStrength = 0.28;

    for (let y = 0; y < h; y++) {
      const goR = (y & 1) === 0;
      const dir = goR ? 1 : -1;
      for (let step = 0; step < w; step++) {
        const x = goR ? step : w - 1 - step;
        const idx = y * w + x;
        if (bgMask[idx]) continue;

        const base = getRgb(idx);
        const rr = Math.max(0, Math.min(255, base.r + errR[idx]));
        const gg = Math.max(0, Math.min(255, base.g + errG[idx]));
        const bb = Math.max(0, Math.min(255, base.b + errB[idx]));

        let bestC = 0;
        let bestD = Infinity;
        for (let c = 0; c < k; c++) {
          const dr = rr - centroidsRgb[c].r;
          const dg = gg - centroidsRgb[c].g;
          const db = bb - centroidsRgb[c].b;
          const d = 0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db;
          if (d < bestD) {
            bestD = d;
            bestC = c;
          }
        }
        rawLabel[idx] = bestC;

        const qR = (rr - centroidsRgb[bestC].r) * ditherStrength;
        const qG = (gg - centroidsRgb[bestC].g) * ditherStrength;
        const qB = (bb - centroidsRgb[bestC].b) * ditherStrength;

        const pushErr = (nx: number, ny: number, wt: number) => {
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) return;
          const nIdx = ny * w + nx;
          if (bgMask[nIdx]) return;
          errR[nIdx] += qR * wt;
          errG[nIdx] += qG * wt;
          errB[nIdx] += qB * wt;
        };
        pushErr(x + dir, y, 7 / 16);
        pushErr(x - dir, y + 1, 3 / 16);
        pushErr(x, y + 1, 5 / 16);
        pushErr(x + dir, y + 1, 1 / 16);
      }
    }
  }

  // De-halo + 8-neighbor smart despeckle (skip in PhotoStitch so fine optical dithering & eye pupils stay crisp)
  const cleanLabel = new Int16Array(rawLabel);
  if (!isPhotoStitch) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const cur = rawLabel[idx];
        if (cur < 0) continue;

        let sameCount8 = 0;
        const hist = new Map<number, number>();
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nb = rawLabel[(y + dy) * w + (x + dx)];
            if (nb === cur) {
              sameCount8++;
            } else if (nb >= 0) {
              hist.set(nb, (hist.get(nb) ?? 0) + 1);
            }
          }
        }

        if ((sameCount8 <= (isPhoto ? 1 : 0)) && hist.size > 0) {
          let bestC = cur;
          let bestN = 0;
          for (const [nc, cnt] of hist.entries()) {
            if (cnt > bestN) {
              bestN = cnt;
              bestC = nc;
            }
          }
          if (bestN >= (isPhoto ? 3 : 1)) {
            cleanLabel[idx] = bestC;
          }
        }
      }
    }
  }

  // Sort active clusters light fills -> darker outlines/accents
  const clusterCounts = new Int32Array(k);
  for (let i = 0; i < total; i++) {
    if (cleanLabel[i] >= 0) clusterCounts[cleanLabel[i]]++;
  }
  const activeClusters = Array.from({ length: k }, (_, c) => c).filter((c) => clusterCounts[c] > 0);
  activeClusters.sort((a, b) => centroidsLab[b].l - centroidsLab[a].l);

  const remap = new Int16Array(k).fill(-1);
  const finalPalette: RGB[] = [];
  const finalPixelCounts: number[] = [];

  activeClusters.forEach((oldIdx, newIdx) => {
    remap[oldIdx] = newIdx;
    const overrideHex = opts.colorOverrides?.[newIdx];
    finalPalette.push(overrideHex ? hexToRgb(overrideHex) : centroidsRgb[oldIdx]);
    finalPixelCounts.push(clusterCounts[oldIdx]);
  });

  const excludedSet = new Set(opts.excludedColorIndices ?? []);
  const previewRgba = new Uint8ClampedArray(total * 4);
  let activeFgCount = 0;

  for (let i = 0; i < total; i++) {
    const oldL = cleanLabel[i];
    const p4 = i * 4;
    const nl = oldL >= 0 ? remap[oldL] : -1;
    if (nl < 0 || excludedSet.has(nl)) {
      cleanLabel[i] = -1;
      previewRgba[p4] = 240;
      previewRgba[p4 + 1] = 236;
      previewRgba[p4 + 2] = 228;
      previewRgba[p4 + 3] = 255;
    } else {
      cleanLabel[i] = nl;
      activeFgCount++;
      const rgb = finalPalette[nl];
      previewRgba[p4] = Math.round(rgb.r);
      previewRgba[p4 + 1] = Math.round(rgb.g);
      previewRgba[p4 + 2] = Math.round(rgb.b);
      previewRgba[p4 + 3] = 255;
    }
  }

  return {
    width: w,
    height: h,
    labelMap: cleanLabel,
    palette: finalPalette,
    isPhoto,
    preview: {
      width: w,
      height: h,
      previewRgba,
      paletteHex: finalPalette.map((c) => rgbToHex(c.r, c.g, c.b)),
      colorPixelCounts: finalPixelCounts,
      foregroundPixels: activeFgCount,
    },
  };
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Felzenszwalb-Huttenlocher exact O(W*H) 1D parabolic squared Euclidean distance transform.
 * Returns exact Euclidean distances (`Math.sqrt`) over a W x H binary grid for targetVal.
 */
function computeExactEDT(grid: Uint8Array, w: number, h: number, targetVal: 0 | 1): Float32Array {
  const INF = 1e12;
  const f = new Float64Array(Math.max(w, h));
  const v = new Int32Array(Math.max(w, h));
  const z = new Float64Array(Math.max(w, h) + 1);
  const dOut = new Float64Array(w * h);

  // Vertical 1D distance transform
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      f[y] = grid[y * w + x] === targetVal ? INF : 0;
    }
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < h; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < h; q++) {
      while (z[k + 1] < q) k++;
      const dq = q - v[k];
      dOut[q * w + x] = dq * dq + f[v[k]];
    }
  }

  // Horizontal 1D parabolic envelope
  const distOut = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) f[x] = dOut[rowOff + x];

    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < w; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < w; q++) {
      while (z[k + 1] < q) k++;
      const dq = q - v[k];
      distOut[rowOff + q] = Math.sqrt(Math.max(0, dq * dq + f[v[k]]));
    }
  }

  return distOut;
}

function sampleBilinearGrid(grid: Float32Array, w: number, h: number, fx: number, fy: number): number {
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(fy)));
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, fx - x0));
  const ty = Math.max(0, Math.min(1, fy - y0));

  const v00 = grid[y0 * w + x0];
  const v10 = grid[y0 * w + x1];
  const v01 = grid[y1 * w + x0];
  const v11 = grid[y1 * w + x1];
  return v00 * (1 - tx) * (1 - ty) + v10 * tx * (1 - ty) + v01 * (1 - tx) * ty + v11 * tx * ty;
}

/**
 * Zhang-Suen topological thinning algorithm on a 1-px zero-padded binary grid (pw x ph).
 */
function zhangSuenThin(paddedMask: Uint8Array, pw: number, ph: number): Uint8Array {
  const skel = new Uint8Array(paddedMask);
  const toDelete: number[] = [];
  const maxPasses = Math.max(pw, ph) * 2;

  for (let pass = 0; pass < maxPasses; pass++) {
    let anyChanged = false;
    for (let sub = 0; sub < 2; sub++) {
      toDelete.length = 0;
      for (let y = 1; y < ph - 1; y++) {
        for (let x = 1; x < pw - 1; x++) {
          const idx = y * pw + x;
          if (skel[idx] === 0) continue;

          const p2 = skel[(y - 1) * pw + x];
          const p3 = skel[(y - 1) * pw + (x + 1)];
          const p4 = skel[y * pw + (x + 1)];
          const p5 = skel[(y + 1) * pw + (x + 1)];
          const p6 = skel[(y + 1) * pw + x];
          const p7 = skel[(y + 1) * pw + (x - 1)];
          const p8 = skel[y * pw + (x - 1)];
          const p9 = skel[(y - 1) * pw + (x - 1)];

          const nz = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (nz < 2 || nz > 6) continue;

          const ring = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let trans = 0;
          for (let r = 0; r < 8; r++) {
            if (ring[r] === 0 && ring[r + 1] === 1) trans++;
          }
          if (trans !== 1) continue;

          if (sub === 0) {
            if (p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0) {
              toDelete.push(idx);
            }
          } else {
            if (p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0) {
              toDelete.push(idx);
            }
          }
        }
      }
      if (toDelete.length > 0) {
        anyChanged = true;
        for (const d of toDelete) skel[d] = 0;
      }
    }
    if (!anyChanged) break;
  }

  return skel;
}

/**
 * Extracts ordered topological branches (open chains + closed rings) from a Zhang-Suen skeleton.
 */
interface SkeletonBranch {
  pts: Array<{ px: number; py: number }>;
  startIsLeaf: boolean;
  endIsLeaf: boolean;
}

function extractSkeletonBranches(
  skel: Uint8Array,
  pw: number,
  ph: number,
): SkeletonBranch[] {
  const dirs8 = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];

  const neighbors = new Map<number, number[]>();
  for (let y = 1; y < ph - 1; y++) {
    for (let x = 1; x < pw - 1; x++) {
      const u = y * pw + x;
      if (!skel[u]) continue;
      const list: number[] = [];
      for (const [dx, dy] of dirs8) {
        if (dx !== 0 && dy !== 0 && (skel[y * pw + (x + dx)] || skel[(y + dy) * pw + x])) continue;
        const v = (y + dy) * pw + (x + dx);
        if (skel[v]) list.push(v);
      }
      neighbors.set(u, list);
    }
  }

  const visitedEdges = new Set<string>();
  const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const branches: SkeletonBranch[] = [];

  const traceFrom = (start: number, firstNext: number, isClosedLoopMode: boolean) => {
    const chain: number[] = [start, firstNext];
    visitedEdges.add(edgeKey(start, firstNext));
    let prev = start;
    let cur = firstNext;

    for (let guard = 0; guard < pw * ph; guard++) {
      const nbs = neighbors.get(cur) ?? [];
      if (!isClosedLoopMode && nbs.length !== 2) break;
      if (cur === start) break;

      let chosen = -1;
      for (const nxt of nbs) {
        if (nxt === prev) continue;
        if (!visitedEdges.has(edgeKey(cur, nxt))) {
          chosen = nxt;
          break;
        }
      }
      if (chosen < 0) break;
      visitedEdges.add(edgeKey(cur, chosen));
      chain.push(chosen);
      prev = cur;
      cur = chosen;
    }

    const pts = chain.map((idx) => ({
      px: idx % pw,
      py: (idx / pw) | 0,
    }));
    const startDeg = (neighbors.get(chain[0]) ?? []).length;
    const endDeg = (neighbors.get(chain[chain.length - 1]) ?? []).length;
    if (pts.length >= 2) {
      branches.push({
        pts,
        startIsLeaf: !isClosedLoopMode && startDeg === 1,
        endIsLeaf: !isClosedLoopMode && endDeg === 1,
      });
    }
  };

  // Pass 1: Trace all branches starting from endpoints (deg=1) and junctions (deg>=3)
  for (const [u, nbs] of neighbors.entries()) {
    if (nbs.length === 2) continue;
    for (const v of nbs) {
      if (!visitedEdges.has(edgeKey(u, v))) {
        traceFrom(u, v, false);
      }
    }
  }

  // Pass 2: Trace closed loops where all vertices have degree 2 (rings, 'O', neck circles)
  for (const [u, nbs] of neighbors.entries()) {
    for (const v of nbs) {
      if (!visitedEdges.has(edgeKey(u, v))) {
        traceFrom(u, v, true);
      }
    }
  }

  // Collapse tiny 2-px spur whiskers caused by slight corner serrations (< 2.5 px unless isolated)
  return branches.filter((b) => b.pts.length >= 3 || branches.length === 1);
}

/**
 * Extends leaf endpoints of a thinned Zhang-Suen spine outward to the actual
 * sub-pixel SDF boundary (with tapering half-width) so rounded petal tips,
 * collar ends, and pointed leaves never miss semi-circular end caps.
 */
function extendBranchEndpoints(
  branch: SkeletonBranch,
  sdf: Float32Array,
  fgEDT: Float32Array,
  pw: number,
  ph: number,
  pxToMm: number,
): { pts: Array<{ px: number; py: number }>; widthsMm: number[] } {
  const basePts = branch.pts.map((p) => ({ px: p.px, py: p.py }));
  const baseWidths = basePts.map((pt) => {
    const dPx = sampleBilinearGrid(fgEDT, pw, ph, pt.px, pt.py);
    return Math.max(0.55, Math.min(6.0, 2.0 * dPx * pxToMm));
  });

  const marchTip = (anchor: { px: number; py: number }, ref: { px: number; py: number }, startW: number) => {
    const dx = anchor.px - ref.px;
    const dy = anchor.py - ref.py;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return { extraPts: [], extraWidths: [] };
    const ux = dx / len;
    const uy = dy / len;
    const extraPts: Array<{ px: number; py: number }> = [];
    const extraWidths: number[] = [];

    for (let s = 1; s <= 20; s++) {
      const distPx = s * 0.45;
      const nx = anchor.px + ux * distPx;
      const ny = anchor.py + uy * distPx;
      if (nx < 0.5 || nx >= pw - 1.5 || ny < 0.5 || ny >= ph - 1.5) break;
      const sdfVal = sampleBilinearGrid(sdf, pw, ph, nx, ny);
      if (sdfVal < -0.05) break;
      extraPts.push({ px: nx, py: ny });
      // Taper cleanly from existing spine width down toward narrow satin tip at sdfVal -> 0
      const capW = Math.max(0.55, Math.min(startW, 2.0 * Math.max(0.25, sdfVal + 0.45) * pxToMm));
      extraWidths.push(capW);
    }
    return { extraPts, extraWidths };
  };

  let outPts = basePts;
  let outW = baseWidths;

  if (branch.startIsLeaf && basePts.length >= 2) {
    const refIdx = Math.min(basePts.length - 1, 2);
    const front = marchTip(basePts[0], basePts[refIdx], baseWidths[0]);
    if (front.extraPts.length > 0) {
      outPts = [...front.extraPts.reverse(), ...outPts];
      outW = [...front.extraWidths.reverse(), ...outW];
    }
  }

  if (branch.endIsLeaf && basePts.length >= 2) {
    const last = basePts.length - 1;
    const refIdx = Math.max(0, last - 2);
    const tail = marchTip(basePts[last], basePts[refIdx], baseWidths[last]);
    if (tail.extraPts.length > 0) {
      outPts = [...outPts, ...tail.extraPts];
      outW = [...outW, ...tail.extraWidths];
    }
  }

  return { pts: outPts, widthsMm: outW };
}

/**
 * Smooths centerline coordinates lightly while pinning endpoints & junction tips.
 */
function smoothBranchPoints(pts: Pt[], closed = false): Pt[] {
  if (pts.length < 3) return pts;
  let cur = pts.map((p) => ({ ...p }));
  for (let pass = 0; pass < 2; pass++) {
    const nxt = cur.map((p) => ({ ...p }));
    for (let i = 0; i < cur.length; i++) {
      if (!closed && (i === 0 || i === cur.length - 1)) continue;
      const p0 = cur[(i - 1 + cur.length) % cur.length];
      const p1 = cur[i];
      const p2 = cur[(i + 1) % cur.length];
      nxt[i] = {
        x: 0.22 * p0.x + 0.56 * p1.x + 0.22 * p2.x,
        y: 0.22 * p0.y + 0.56 * p1.y + 0.22 * p2.y,
      };
    }
    cur = nxt;
  }
  return cur;
}

/**
 * Extracts sub-pixel smoothed closed contours (outer perimeters + inner holes) via
 * Marching Squares at the zero-level set of the component SDF.
 */
function extractMarchingSquaresContours(
  sdf: Float32Array,
  pw: number,
  ph: number,
  toMm: (localPx: number, localPy: number) => Pt,
): Pt[][] {
  const segs: Array<{ a: Pt; b: Pt }> = [];
  const interp = (v0: number, v1: number) => {
    const dv = v0 - v1;
    if (Math.abs(dv) < 1e-6) return 0.5;
    return Math.max(0.05, Math.min(0.95, v0 / dv));
  };

  for (let y = 0; y < ph - 1; y++) {
    for (let x = 0; x < pw - 1; x++) {
      const sTL = sdf[y * pw + x];
      const sTR = sdf[y * pw + x + 1];
      const sBR = sdf[(y + 1) * pw + x + 1];
      const sBL = sdf[(y + 1) * pw + x];

      const code =
        (sTL >= 0 ? 8 : 0) |
        (sTR >= 0 ? 4 : 0) |
        (sBR >= 0 ? 2 : 0) |
        (sBL >= 0 ? 1 : 0);

      if (code === 0 || code === 15) continue;

      const top: Pt = { x: x + interp(sTL, sTR), y };
      const right: Pt = { x: x + 1, y: y + interp(sTR, sBR) };
      const bottom: Pt = { x: x + interp(sBL, sBR), y: y + 1 };
      const left: Pt = { x, y: y + interp(sTL, sBL) };

      const push = (a: Pt, b: Pt) => segs.push({ a, b });

      switch (code) {
        case 1:
        case 14:
          push(left, bottom);
          break;
        case 2:
        case 13:
          push(bottom, right);
          break;
        case 3:
        case 12:
          push(left, right);
          break;
        case 4:
        case 11:
          push(top, right);
          break;
        case 5: {
          const avg = 0.25 * (sTL + sTR + sBR + sBL);
          if (avg >= 0) {
            push(top, left);
            push(bottom, right);
          } else {
            push(top, right);
            push(left, bottom);
          }
          break;
        }
        case 6:
        case 9:
          push(top, bottom);
          break;
        case 7:
        case 8:
          push(top, left);
          break;
        case 10: {
          const avg = 0.25 * (sTL + sTR + sBR + sBL);
          if (avg >= 0) {
            push(top, right);
            push(left, bottom);
          } else {
            push(top, left);
            push(bottom, right);
          }
          break;
        }
      }
    }
  }

  if (segs.length === 0) return [];

  // Chain segments cleanly by quantized grid key
  const ptKey = (p: Pt) => `${Math.round(p.x * 1024)}_${Math.round(p.y * 1024)}`;
  const adj = new Map<string, number[]>();
  const addAdj = (k: string, idx: number) => {
    const arr = adj.get(k);
    if (arr) arr.push(idx);
    else adj.set(k, [idx]);
  };

  for (let i = 0; i < segs.length; i++) {
    addAdj(ptKey(segs[i].a), i);
    addAdj(ptKey(segs[i].b), i);
  }

  const used = new Uint8Array(segs.length);
  const contours: Pt[][] = [];

  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const loopPx: Pt[] = [segs[i].a, segs[i].b];
    let curPt = segs[i].b;
    const startKey = ptKey(segs[i].a);

    for (let guard = 0; guard < segs.length + 2; guard++) {
      const ck = ptKey(curPt);
      if (ck === startKey) break;
      const cand = adj.get(ck);
      if (!cand) break;
      let nextIdx = -1;
      for (const si of cand) {
        if (!used[si]) {
          nextIdx = si;
          break;
        }
      }
      if (nextIdx < 0) break;
      used[nextIdx] = 1;
      const s = segs[nextIdx];
      const nextPt = ptKey(s.a) === ck ? s.b : s.a;
      loopPx.push(nextPt);
      curPt = nextPt;
    }

    if (loopPx.length < 4) continue;
    // Convert to world mm, smooth corners once, and resample at ~1.4 mm pitch
    const mmPts = smoothBranchPoints(loopPx.map((p) => toMm(p.x, p.y)), true);
    const out = generateRunningPath([...mmPts, mmPts[0]], 1.4);
    if (out.length >= 4) contours.push(out);
  }

  return contours;
}

/**
 * Computes second-moment inertia principal orientation angle (deg) for natural grain alignment.
 */
function computePrincipalAngleDeg(compPixels: number[], imgW: number): number {
  if (compPixels.length < 6) return 45;
  let mx = 0;
  let my = 0;
  for (const idx of compPixels) {
    mx += idx % imgW;
    my += (idx / imgW) | 0;
  }
  mx /= compPixels.length;
  my /= compPixels.length;

  let mu20 = 0;
  let mu02 = 0;
  let mu11 = 0;
  for (const idx of compPixels) {
    const dx = (idx % imgW) - mx;
    const dy = -(((idx / imgW) | 0) - my); // +Y up
    mu20 += dx * dx;
    mu02 += dy * dy;
    mu11 += dx * dy;
  }
  const rad = 0.5 * Math.atan2(2 * mu11, mu20 - mu02);
  return (rad * 180) / Math.PI;
}

/**
 * Generates smooth sub-pixel SDF-clipped Tatami fills (or directional compact satin)
 * with brick stagger and clean split across holes.
 */
function digitizeSdfScanPatch(
  sdf: Float32Array,
  pw: number,
  ph: number,
  toMm: (localPx: number, localPy: number) => Pt,
  pxToMm: number,
  angleDeg: number,
  rowSpacingMm: number,
  stitchLengthMm: number,
  isCompactSatin: boolean,
): Pt[][] {
  const rad = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const corners = [toMm(1, 1), toMm(pw - 2, 1), toMm(1, ph - 2), toMm(pw - 2, ph - 2)];
  let rMinX = Infinity;
  let rMaxX = -Infinity;
  let rMinY = Infinity;
  let rMaxY = -Infinity;
  for (const c of corners) {
    const rx = c.x * cosA + c.y * sinA;
    const ry = -c.x * sinA + c.y * cosA;
    if (rx < rMinX) rMinX = rx;
    if (rx > rMaxX) rMaxX = rx;
    if (ry < rMinY) rMinY = ry;
    if (ry > rMaxY) rMaxY = ry;
  }

  const invPxPerMm = 1 / pxToMm;
  const originMm = toMm(0, 0);
  const stepMm = Math.max(0.14, pxToMm * 0.45);
  const effSpacing = isCompactSatin ? Math.min(rowSpacingMm, 0.39) : rowSpacingMm;
  const numRows = Math.max(1, Math.floor((rMaxY - rMinY) / effSpacing) + 1);

  const rotToWorld = (rx: number, ry: number): Pt => ({
    x: rx * cosA - ry * sinA,
    y: rx * sinA + ry * cosA,
  });

  const patches: Pt[][] = [];
  let activePatch: Pt[] = [];
  let lastPt: Pt | null = null;
  const stagger = [0.0, 0.33, 0.67, 0.17];

  for (let r = 0; r < numRows; r++) {
    const ry = rMinY + (r + 0.5) * effSpacing;
    if (ry > rMaxY) break;

    const runs: Array<{ x0: number; x1: number }> = [];
    let inRun = false;
    let runStart = 0;

    for (let rx = rMinX - stepMm; rx <= rMaxX + stepMm; rx += stepMm) {
      const wp = rotToWorld(rx, ry);
      const lpx = (wp.x - originMm.x) * invPxPerMm;
      const lpy = (originMm.y - wp.y) * invPxPerMm;
      const hit =
        lpx >= 0.5 &&
        lpx < pw - 1.5 &&
        lpy >= 0.5 &&
        lpy < ph - 1.5 &&
        sampleBilinearGrid(sdf, pw, ph, lpx, lpy) >= 0;

      if (hit && !inRun) {
        inRun = true;
        runStart = rx;
      } else if (!hit && inRun) {
        inRun = false;
        if (rx - runStart >= 0.42) {
          runs.push({ x0: runStart, x1: rx - stepMm * 0.5 });
        }
      }
    }
    if (inRun && rMaxX - runStart >= 0.42) {
      runs.push({ x0: runStart, x1: rMaxX });
    }

    if (runs.length === 0) {
      if (activePatch.length >= 2) patches.push(activePatch);
      activePatch = [];
      lastPt = null;
      continue;
    }

    if (runs.length > 1 && lastPt !== null) {
      runs.sort(
        (a, b) =>
          Math.min(Math.abs(a.x0 - lastPt!.x), Math.abs(a.x1 - lastPt!.x)) -
          Math.min(Math.abs(b.x0 - lastPt!.x), Math.abs(b.x1 - lastPt!.x)),
      );
    }

    const phase = stagger[r % stagger.length] * stitchLengthMm;
    for (let ri = 0; ri < runs.length; ri++) {
      const run = runs[ri];
      const goRight =
        lastPt === null ? r % 2 === 0 : Math.abs(run.x0 - lastPt.x) <= Math.abs(run.x1 - lastPt.x);

      const breaks: number[] = [run.x0];
      if (!isCompactSatin || run.x1 - run.x0 > 5.8) {
        let xc = run.x0 + phase;
        while (xc <= run.x0 + 0.45) xc += stitchLengthMm;
        while (xc < run.x1 - 0.45) {
          breaks.push(xc);
          xc += stitchLengthMm;
        }
      }
      breaks.push(run.x1);
      if (!goRight) breaks.reverse();

      const rowPts = breaks.map((bx) => rotToWorld(bx, ry));
      if (lastPt !== null && dist(rotToWorld(lastPt.x, lastPt.y), rowPts[0]) > 2.8) {
        if (activePatch.length >= 2) patches.push(activePatch);
        activePatch = [...rowPts];
      } else {
        activePatch.push(...rowPts);
      }
      lastPt = { x: breaks[breaks.length - 1], y: ry };
    }
  }

  if (activePatch.length >= 2) patches.push(activePatch);
  return patches;
}

function emitLockStitch(
  commands: RawCommandInput[],
  anchor: Pt,
  target: Pt,
  colorIndex: number,
): Pt {
  const d = dist(anchor, target);
  const ux = d > 1e-5 ? (target.x - anchor.x) / d : 1;
  const uy = d > 1e-5 ? (target.y - anchor.y) / d : 0;
  const step = Math.min(0.42, Math.max(0.25, d * 0.35));
  const p1 = { x: anchor.x + ux * step, y: anchor.y + uy * step };
  const p2 = { x: anchor.x + ux * 0.15 * step, y: anchor.y + uy * 0.15 * step };
  const p3 = { x: anchor.x + ux * 0.85 * step, y: anchor.y + uy * 0.85 * step };
  commands.push({ x: p1.x, y: p1.y, type: "normal", colorIndex });
  commands.push({ x: p2.x, y: p2.y, type: "normal", colorIndex });
  commands.push({ x: p3.x, y: p3.y, type: "normal", colorIndex });
  return p3;
}

function emitSafeTravelOrTrim(
  commands: RawCommandInput[],
  from: Pt,
  to: Pt,
  colorIndex: number,
  trimThresholdMm: number,
): void {
  const d = dist(from, to);
  if (d <= 0.15) return;
  if (d > trimThresholdMm) {
    commands.push({ x: from.x, y: from.y, type: "trim", colorIndex });
    commands.push({ x: to.x, y: to.y, type: "jump", colorIndex });
    commands.push({ x: to.x, y: to.y, type: "normal", colorIndex });
  } else {
    commands.push({ x: to.x, y: to.y, type: "normal", colorIndex });
  }
}

/**
 * Evaluates generated DST/Unified stitches against the original quantized map by rasterizing
 * every normal thread stitch back onto pixel space and computing Coverage IoU & Color Fidelity %.
 */
export function evaluateImageStitchAccuracy(
  design: EmbroideryDesign,
  labelMap: Int16Array,
  palette: RGB[],
  imgW: number,
  imgH: number,
  fgCenterX: number,
  fgCenterY: number,
  pxToMm: number,
  stats: { satinBranches: number; tatamiRegions: number; runningBranches: number; dotMotifs: number },
  rawSrcData?: Uint8ClampedArray,
): ImageAccuracyMetrics {
  const total = imgW * imgH;
  const stitchCov = new Uint8Array(total);
  const stR = new Uint8Array(total);
  const stG = new Uint8Array(total);
  const stB = new Uint8Array(total);

  const previewRgba = new Uint8ClampedArray(total * 4);
  for (let i = 0; i < total; i++) {
    const p4 = i * 4;
    previewRgba[p4] = 244;
    previewRgba[p4 + 1] = 241;
    previewRgba[p4 + 2] = 235;
    previewRgba[p4 + 3] = 255;
  }

  const mmToPx = 1 / Math.max(1e-5, pxToMm);
  // Embroidery coordinate origin in StitchNormalizer is centered on stitch bounds,
  // so align stitch bounds centroid to design original center offset smoothly via mm grid:
  let prevX = 0;
  let prevY = 0;
  let hasPrev = false;

  const threadHalfPx = Math.max(0, Math.min(1, Math.round(0.20 * mmToPx)));
  const paintLine = (x0: number, y0: number, x1: number, y1: number, col: RGB) => {
    const px0 = fgCenterX + x0 * mmToPx;
    const py0 = fgCenterY - y0 * mmToPx;
    const px1 = fgCenterX + x1 * mmToPx;
    const py1 = fgCenterY - y1 * mmToPx;
    const steps = Math.max(1, Math.ceil(Math.hypot(px1 - px0, py1 - py0) * 1.4));
    const rr = Math.round(col.r);
    const gg = Math.round(col.g);
    const bb = Math.round(col.b);

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(px0 + (px1 - px0) * t);
      const cy = Math.round(py0 + (py1 - py0) * t);
      for (let dy = -threadHalfPx; dy <= threadHalfPx; dy++) {
        const iy = cy + dy;
        if (iy < 0 || iy >= imgH) continue;
        for (let dx = -threadHalfPx; dx <= threadHalfPx; dx++) {
          if (Math.abs(dx) + Math.abs(dy) > threadHalfPx + 1) continue;
          const ix = cx + dx;
          if (ix < 0 || ix >= imgW) continue;
          const idx = iy * imgW + ix;
          stitchCov[idx] = 1;
          stR[idx] = rr;
          stG[idx] = gg;
          stB[idx] = bb;
          const p4 = idx * 4;
          previewRgba[p4] = rr;
          previewRgba[p4 + 1] = gg;
          previewRgba[p4 + 2] = bb;
        }
      }
    }
  };

  for (const st of design.stitches) {
    if (st.type !== "normal") {
      hasPrev = st.type === "jump";
      prevX = st.x;
      prevY = st.y;
      continue;
    }
    const hex = design.colors[st.colorIndex]?.hex ?? "#222222";
    const rgb = hexToRgb(hex);
    if (hasPrev) {
      paintLine(prevX, prevY, st.x, st.y, rgb);
    }
    prevX = st.x;
    prevY = st.y;
    hasPrev = true;
  }

  // Avoid double-dilation when threadHalfPx already painted physical thread width
  const dilated = new Uint8Array(stitchCov);
  if (threadHalfPx === 0) {
    for (let y = 1; y < imgH - 1; y++) {
      for (let x = 1; x < imgW - 1; x++) {
        const idx = y * imgW + x;
        if (stitchCov[idx]) continue;
        if (stitchCov[idx - 1] || stitchCov[idx + 1] || stitchCov[idx - imgW] || stitchCov[idx + imgW]) {
          dilated[idx] = 1;
        }
      }
    }
  }

  let inter = 0;
  let union = 0;
  let colMatchSum = 0;
  let colMatchCnt = 0;

  for (let i = 0; i < total; i++) {
    const isFg = labelMap[i] >= 0;
    const isSt = dilated[i] === 1;
    if (isFg && isSt) inter++;
    if (isFg || isSt) union++;
    if (isFg && stitchCov[i]) {
      const tgt = rawSrcData
        ? { r: rawSrcData[i * 4], g: rawSrcData[i * 4 + 1], b: rawSrcData[i * 4 + 2] }
        : palette[labelMap[i]];
      const d = weightedRgbDist(tgt, { r: stR[i], g: stG[i], b: stB[i] });
      colMatchSum += Math.max(0, 1 - d / 180);
      colMatchCnt++;
    }
  }

  const coverageIoU = union > 0 ? Math.round((inter / union) * 100) : 0;
  const colorMatchPct = colMatchCnt > 0 ? Math.round((colMatchSum / colMatchCnt) * 100) : coverageIoU;
  const overallMatchPct = Math.max(1, Math.min(99, Math.round(coverageIoU * 0.52 + colorMatchPct * 0.48)));

  return {
    overallMatchPct,
    coverageIoU,
    colorMatchPct,
    satinBranches: stats.satinBranches,
    tatamiRegions: stats.tatamiRegions,
    runningBranches: stats.runningBranches,
    dotMotifs: stats.dotMotifs,
    stitchPreviewRgba: previewRgba,
    stitchPreviewW: imgW,
    stitchPreviewH: imgH,
  };
}

/**
 * High-Detail Color PhotoStitch & Facial Feature Engraving Engine:
 * Produces multi-color tapered silk optical fills across 4..12 spools followed
 * by a precision DoG/Sobel feature contour engraving pass for eyes, glasses,
 * lips, jewelry, saree motifs, and garment seams.
 */
async function digitizePhotoStitchMode(
  imgData: ImageData,
  opts: ImageDigitizeOptions,
  onProgress?: (pct: number, stage: string) => void,
): Promise<{
  design: EmbroideryDesign;
  preview: QuantizedPreviewResult;
  accuracy: ImageAccuracyMetrics;
}> {
  onProgress?.(10, "Extracting salient portrait palette & optical thread map…");
  await new Promise((r) => setTimeout(r, 0));

  const { width: w, height: h, labelMap, palette, preview } = quantizeImageToThreadMap(imgData, {
    ...opts,
    denoisePhoto: false,
  });
  const total = w * h;
  const srcData = imgData.data;

  // Build foreground bounds
  let fgMinX = w;
  let fgMaxX = 0;
  let fgMinY = h;
  let fgMaxY = 0;
  for (let i = 0; i < total; i++) {
    if (labelMap[i] >= 0) {
      const px = i % w;
      const py = (i / w) | 0;
      if (px < fgMinX) fgMinX = px;
      if (px > fgMaxX) fgMaxX = px;
      if (py < fgMinY) fgMinY = py;
      if (py > fgMaxY) fgMaxY = py;
    }
  }
  const fgSpanX = Math.max(8, fgMaxX - fgMinX + 1);
  const fgSpanY = Math.max(8, fgMaxY - fgMinY + 1);
  const pxToMm = opts.targetWidthMm / fgSpanX;
  const fgCenterX = (fgMinX + fgMaxX + 1) * 0.5;
  const fgCenterY = (fgMinY + fgMaxY + 1) * 0.5;
  const spanW = fgSpanX * pxToMm;
  const spanH = fgSpanY * pxToMm;
  const areaMm2 = spanW * spanH;

  // Compute raw luminance & DoG + Sobel feature ridge map for sharp eyes, glasses, lips & motifs
  const luma = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    luma[i] = (0.299 * srcData[p] + 0.587 * srcData[p + 1] + 0.114 * srcData[p + 2]) / 255;
  }

  const boxBlur = (src: Float32Array, rad: number): Float32Array => {
    const tmp = new Float32Array(total);
    const dst = new Float32Array(total);
    const win = rad * 2 + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let dx = -rad; dx <= rad; dx++) sum += src[row + Math.max(0, Math.min(w - 1, dx))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / win;
        const addX = Math.min(w - 1, x + rad + 1);
        const subX = Math.max(0, x - rad);
        sum += src[row + addX] - src[row + subX];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = -rad; dy <= rad; dy++) sum += tmp[Math.max(0, Math.min(h - 1, dy)) * w + x];
      for (let y = 0; y < h; y++) {
        dst[y * w + x] = sum / win;
        const addY = Math.min(h - 1, y + rad + 1);
        const subY = Math.max(0, y - rad);
        sum += tmp[addY * w + x] - tmp[subY * w + x];
      }
    }
    return dst;
  };

  const blur2 = boxBlur(luma, 2);
  const blur5 = boxBlur(luma, 5);
  const featureDark = new Float32Array(total);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (labelMap[idx] < 0) continue;
      const gx = luma[idx + 1] - luma[idx - 1];
      const gy = luma[idx + w] - luma[idx - w];
      const grad = Math.hypot(gx, gy);
      const valley = Math.max(0, blur5[idx] - luma[idx]) * 2.5 + Math.max(0, blur2[idx] - luma[idx]) * 1.6;
      featureDark[idx] = Math.min(1, valley * 1.25 + (luma[idx] < 0.36 ? grad * 0.72 : grad * 0.32));
    }
  }

  const commands: RawCommandInput[] = [];
  const usedColors: UnifiedThreadColor[] = [];
  const photoAngles = [32, 122, 16, 106, 58, 148, 4, 94, 74, 164, 42, 132];
  const effRowSpacing = Math.max(0.32, Math.min(0.62, areaMm2 > 54000 ? Math.max(opts.rowSpacingMm, 0.42) : opts.rowSpacingMm));
  const stepMm = Math.max(0.18, pxToMm * 0.55);
  const safeTrimMm = Math.min(opts.trimThresholdMm, 1.8);

  const halfW = spanW * 0.5;
  const halfH = spanH * 0.5;
  const diag = Math.hypot(halfW, halfH);

  let curPos: Pt = { x: 0, y: 0 };
  let activeColorOutIdx = 0;
  let hasStitchedAnything = false;
  let tapestryRows = 0;
  let runningContours = 0;

  for (let cIdx = 0; cIdx < palette.length; cIdx++) {
    onProgress?.(
      18 + Math.round((cIdx / palette.length) * 62),
      `Stitching PhotoStitch layer ${cIdx + 1} of ${palette.length}…`,
    );
    await new Promise((r) => setTimeout(r, 0));

    const angleDeg = photoAngles[cIdx % photoAngles.length];
    const rad = (angleDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const rotToWorld = (rx: number, ry: number): Pt => ({
      x: rx * cosA - ry * sinA,
      y: rx * sinA + ry * cosA,
    });

    const numRows = Math.max(2, Math.floor((2 * diag) / effRowSpacing) + 1);
    const layerRuns: Pt[][] = [];

    for (let r = 0; r < numRows; r++) {
      const ry = -diag + (r + 0.5) * effRowSpacing;
      const goRight = (r & 1) === 0;
      const dir = goRight ? 1 : -1;
      const xStart = goRight ? -diag : diag;
      const xEnd = goRight ? diag : -diag;

      let activeRun: Pt[] = [];
      let segStartPt: Pt | null = null;
      let prevPt: Pt | null = null;
      let rx = xStart;

      while (goRight ? rx <= xEnd : rx >= xEnd) {
        const wp = rotToWorld(rx, ry);
        const px = Math.floor(fgCenterX + wp.x / pxToMm);
        const py = Math.floor(fgCenterY - wp.y / pxToMm);
        const hit =
          px >= fgMinX &&
          px <= fgMaxX &&
          py >= fgMinY &&
          py <= fgMaxY &&
          labelMap[py * w + px] === cIdx;

        if (hit) {
          const curW = wp;
          if (!segStartPt) {
            segStartPt = curW;
            activeRun.push(curW);
            prevPt = curW;
          } else {
            const fd = featureDark[py * w + px];
            const pitch = fd > 0.22 ? 1.25 : Math.min(2.45, Math.max(1.75, opts.stitchLengthMm * 0.72));
            if (prevPt && dist(prevPt, curW) >= pitch) {
              activeRun.push(curW);
              prevPt = curW;
            }
          }
        } else if (segStartPt) {
          if (prevPt && dist(segStartPt, prevPt) >= 0.25) {
            const endPt = rotToWorld(rx - dir * stepMm * 0.5, ry);
            if (dist(prevPt, endPt) >= 0.15) activeRun.push(endPt);
            if (activeRun.length >= 2) layerRuns.push(activeRun);
          } else if (segStartPt) {
            const endPt = rotToWorld(rx - dir * stepMm * 0.5, ry);
            if (dist(segStartPt, endPt) >= 0.28) {
              layerRuns.push([segStartPt, endPt]);
            }
          }
          activeRun = [];
          segStartPt = null;
          prevPt = null;
        }
        rx += dir * stepMm;
      }

      if (segStartPt && activeRun.length >= 1) {
        const endPt = rotToWorld(xEnd, ry);
        if (dist(segStartPt, endPt) >= 0.28) {
          if (activeRun.length === 1 || dist(activeRun[activeRun.length - 1], endPt) >= 0.15) {
            activeRun.push(endPt);
          }
          layerRuns.push(activeRun);
        }
      }
    }

    const validRuns = layerRuns.filter((run) => run.length >= 2);
    if (validRuns.length === 0) continue;

    // Group adjacent scanline runs into localized contiguous patches so distant subjects/objects do not jump back-and-forth every row
    const finishedPatches: Pt[][] = [];
    const activePatches: Pt[][] = [];
    const linkThresh = Math.max(2.2, effRowSpacing * 3.5);

    for (const run of validRuns) {
      let matchedIdx = -1;
      let bestGap = linkThresh;
      const rStart = run[0];
      const rEnd = run[run.length - 1];
      let flip = false;

      for (let pi = 0; pi < activePatches.length; pi++) {
        const pTail = activePatches[pi][activePatches[pi].length - 1];
        const d1 = dist(pTail, rStart);
        const d2 = dist(pTail, rEnd);
        if (d1 < bestGap) {
          bestGap = d1;
          matchedIdx = pi;
          flip = false;
        }
        if (d2 < bestGap) {
          bestGap = d2;
          matchedIdx = pi;
          flip = true;
        }
      }

      if (matchedIdx >= 0) {
        const seg = flip ? [...run].reverse() : run;
        activePatches[matchedIdx].push(...seg);
      } else {
        activePatches.push([...run]);
      }

      // Close stale patches whose Y/scan-lag exceeds linkThresh
      if (activePatches.length > 18) {
        const flushed = activePatches.shift()!;
        if (flushed.length >= 2) finishedPatches.push(flushed);
      }
    }
    for (const rem of activePatches) {
      if (rem.length >= 2) finishedPatches.push(rem);
    }

    if (finishedPatches.length === 0) continue;

    if (hasStitchedAnything) {
      commands.push({ x: curPos.x, y: curPos.y, type: "color_change", colorIndex: activeColorOutIdx });
      activeColorOutIdx++;
    }
    const rgb = palette[cIdx];
    usedColors.push({
      index: activeColorOutIdx,
      hex: rgbToHex(rgb.r, rgb.g, rgb.b),
      name: cIdx === palette.length - 1 ? `Dark Detail ${cIdx + 1}` : `Photo Thread ${cIdx + 1}`,
      brand: "PhotoStitch",
      catalogNumber: "",
      source: "embedded",
    });

    // Greedy nearest-neighbor patch traversal minimizes jumps across faces
    while (finishedPatches.length > 0) {
      let bestP = 0;
      let bestRev = false;
      let bestD = Infinity;
      for (let pi = 0; pi < finishedPatches.length; pi++) {
        const patch = finishedPatches[pi];
        const ds = dist(curPos, patch[0]);
        const de = dist(curPos, patch[patch.length - 1]);
        if (ds < bestD) { bestD = ds; bestP = pi; bestRev = false; }
        if (de < bestD) { bestD = de; bestP = pi; bestRev = true; }
      }
      let chosenPatch = finishedPatches.splice(bestP, 1)[0];
      if (bestRev) chosenPatch = [...chosenPatch].reverse();

      const startPt = chosenPatch[0];
      if (!hasStitchedAnything) {
        commands.push({ x: startPt.x, y: startPt.y, type: "jump", colorIndex: activeColorOutIdx });
        commands.push({ x: startPt.x, y: startPt.y, type: "normal", colorIndex: activeColorOutIdx });
      } else {
        emitSafeTravelOrTrim(commands, curPos, startPt, activeColorOutIdx, safeTrimMm);
      }
      hasStitchedAnything = true;
      for (let k = 1; k < chosenPatch.length; k++) {
        commands.push({ x: chosenPatch[k].x, y: chosenPatch[k].y, type: "normal", colorIndex: activeColorOutIdx });
      }
      curPos = chosenPatch[chosenPatch.length - 1];
      tapestryRows++;
    }
  }

  // Final pass: Fine Dark Facial / Saree Detail Contour Engraving (on darkest contour thread)
  onProgress?.(84, "Engraving fine eyes, glasses, lips & saree micro-contours…");
  await new Promise((r) => setTimeout(r, 0));

  const ridgeMask = new Uint8Array(total);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = y * w + x;
      if (labelMap[idx] >= 0 && featureDark[idx] >= 0.31) {
        ridgeMask[idx] = 1;
      }
    }
  }

  const thinMask = zhangSuenThin(ridgeMask, w, h);

  const contourBranches = extractSkeletonBranches(thinMask, w, h).filter((b) => b.pts.length >= 3);
  if (contourBranches.length > 0 && hasStitchedAnything) {
    const remainingContours: Pt[][] = contourBranches.map((b) => {
      const mmPts = b.pts.map((pt) => ({
        x: (pt.px + 0.5 - fgCenterX) * pxToMm,
        y: (fgCenterY - (pt.py + 0.5)) * pxToMm,
      }));
      return generateRunningPath(smoothBranchPoints(mmPts, false), 0.95);
    }).filter((p) => p.length >= 2);

    while (remainingContours.length > 0) {
      let bestIdx = 0;
      let bestRev = false;
      let bestD = Infinity;
      for (let i = 0; i < remainingContours.length; i++) {
        const c = remainingContours[i];
        const ds = dist(curPos, c[0]);
        const de = dist(curPos, c[c.length - 1]);
        if (ds < bestD) { bestD = ds; bestIdx = i; bestRev = false; }
        if (de < bestD) { bestD = de; bestIdx = i; bestRev = true; }
      }
      let chosen = remainingContours.splice(bestIdx, 1)[0];
      if (bestRev) chosen = [...chosen].reverse();
      emitSafeTravelOrTrim(commands, curPos, chosen[0], activeColorOutIdx, 1.5);
      for (let k = 1; k < chosen.length; k++) {
        commands.push({ x: chosen[k].x, y: chosen[k].y, type: "normal", colorIndex: activeColorOutIdx });
      }
      curPos = chosen[chosen.length - 1];
      runningContours++;
    }
  }

  if (!hasStitchedAnything) {
    throw new Error("Could not extract PhotoStitch regions from this image.");
  }

  commands.push({ x: curPos.x, y: curPos.y, type: "end", colorIndex: activeColorOutIdx });

  onProgress?.(92, "Normalizing 3D PhotoStitch buffers & computing true match %…");
  const raw: RawParsedEmbroidery = {
    format: "DST",
    label: opts.designName.slice(0, 16),
    commands,
    colors: usedColors,
    hasEmbeddedColors: true,
    warnings: [],
    formatDetails: {
      Source: "HD Color PhotoStitch + Feature Contour Engraving",
      "Thread Spools": usedColors.length,
      "Stitch Strategy": "photostitch",
      "Row Spacing (mm)": effRowSpacing.toFixed(2),
      "Tapestry Passes": tapestryRows,
      "Detail Contours": runningContours,
    },
  };

  const design = await normalizeEmbroideryDesignAsync(
    raw,
    `${opts.designName}.dst`,
    commands.length * 3 + 512,
    "structure",
  );

  const accuracy = evaluateImageStitchAccuracy(
    design,
    labelMap,
    palette,
    w,
    h,
    fgCenterX,
    fgCenterY,
    pxToMm,
    {
      satinBranches: 0,
      tatamiRegions: usedColors.length,
      runningBranches: runningContours,
      dotMotifs: tapestryRows,
    },
    srcData,
  );

  onProgress?.(100, "Complete");
  return { design, preview, accuracy };
}

/**
 * Converts an ImageData into a studio-grade normalized EmbroideryDesign with:
 * - Centered foreground coordinate frame
 * - CIE Lab K-Means++ thread separation
 * - Exact Euclidean Distance Transform width profiling
 * - Zhang-Suen centerline Satin columns for curved borders/petals/serifs
 * - Running stitches for fine veins/stems & Marching-Squares sub-pixel Tatami for wide regions
 */
export async function digitizeImageToEmbroidery(
  imgData: ImageData,
  opts: ImageDigitizeOptions,
  onProgress?: (pct: number, stage: string) => void,
): Promise<{
  design: EmbroideryDesign;
  preview: QuantizedPreviewResult;
  accuracy: ImageAccuracyMetrics;
}> {
  if (opts.stitchStyle === "photostitch") {
    return digitizePhotoStitchMode(imgData, opts, onProgress);
  }

  onProgress?.(8, "Denoising photo & quantizing CIE Lab thread palette…");
  await new Promise((r) => setTimeout(r, 0));

  const { width: w, height: h, labelMap, palette, preview, isPhoto } = quantizeImageToThreadMap(imgData, opts);
  const total = w * h;

  let fgMinX = w;
  let fgMaxX = 0;
  let fgMinY = h;
  let fgMaxY = 0;
  for (let i = 0; i < total; i++) {
    if (labelMap[i] >= 0) {
      const px = i % w;
      const py = (i / w) | 0;
      if (px < fgMinX) fgMinX = px;
      if (px > fgMaxX) fgMaxX = px;
      if (py < fgMinY) fgMinY = py;
      if (py > fgMaxY) fgMaxY = py;
    }
  }
  const fgSpanX = Math.max(8, fgMaxX - fgMinX + 1);
  const pxToMm = opts.targetWidthMm / fgSpanX;
  const fgCenterX = (fgMinX + fgMaxX + 1) * 0.5;
  const fgCenterY = (fgMinY + fgMaxY + 1) * 0.5;

  const commands: RawCommandInput[] = [];
  const colors: UnifiedThreadColor[] = palette.map((c, idx) => ({
    index: idx,
    hex: rgbToHex(c.r, c.g, c.b),
    name: `Image Thread ${idx + 1}`,
    brand: "Digitized",
    catalogNumber: "",
    source: "embedded",
  }));

  const visited = new Uint8Array(total);
  const bfsQueue = new Int32Array(total);
  const dirs8 = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  let curPos: Pt = { x: 0, y: 0 };

  const blockAngles = [45, 135, 15, 75, 0, 90, 30, 120];
  let activeColorOutIdx = 0;
  let hasStitchedAnything = false;
  const usedColors: UnifiedThreadColor[] = [];

  const stats = { satinBranches: 0, tatamiRegions: 0, runningBranches: 0, dotMotifs: 0 };

  for (let cIdx = 0; cIdx < palette.length; cIdx++) {
    onProgress?.(
      18 + Math.round((cIdx / palette.length) * 66),
      `Analyzing EDT & tracing Satin/Tatami thread ${cIdx + 1} of ${palette.length}…`,
    );
    await new Promise((r) => setTimeout(r, 0));

    visited.fill(0);
    const components: Array<{ pixels: number[] }> = [];

    for (let start = 0; start < total; start++) {
      if (labelMap[start] !== cIdx || visited[start]) continue;
      let head = 0;
      let tail = 0;
      bfsQueue[tail++] = start;
      visited[start] = 1;
      const pixels: number[] = [];

      while (head < tail) {
        const cur = bfsQueue[head++];
        pixels.push(cur);
        const cx = cur % w;
        const cy = (cur / w) | 0;

        for (const [dx, dy] of dirs8) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const nIdx = ny * w + nx;
          if (labelMap[nIdx] === cIdx && !visited[nIdx]) {
            visited[nIdx] = 1;
            bfsQueue[tail++] = nIdx;
          }
        }
      }

      const areaMm2 = pixels.length * pxToMm * pxToMm;
      const minAreaMm2 = isPhoto ? 0.80 : 0.25;
      const minPx = isPhoto ? 4 : 2;
      if (areaMm2 >= minAreaMm2 && pixels.length >= minPx) {
        components.push({ pixels });
      }
    }

    if (components.length === 0) continue;

    const patchesForColor: Pt[][] = [];

    for (const comp of components) {
      let minPx = w;
      let maxPx = 0;
      let minPy = h;
      let maxPy = 0;
      for (const idx of comp.pixels) {
        const px = idx % w;
        const py = (idx / w) | 0;
        if (px < minPx) minPx = px;
        if (px > maxPx) maxPx = px;
        if (py < minPy) minPy = py;
        if (py > maxPy) maxPy = py;
      }

      const bw = maxPx - minPx + 1;
      const bh = maxPy - minPy + 1;
      // Pad with 1-px empty border for closed contours, EDT, and Zhang-Suen stability
      const pw = bw + 2;
      const ph = bh + 2;
      const paddedMask = new Uint8Array(pw * ph);

      for (const idx of comp.pixels) {
        const lx = (idx % w) - minPx + 1;
        const ly = ((idx / w) | 0) - minPy + 1;
        paddedMask[ly * pw + lx] = 1;
      }

      const localToMm = (lpx: number, lpy: number): Pt => ({
        x: (lpx - 1 + minPx + 0.5 - fgCenterX) * pxToMm,
        y: (fgCenterY - (lpy - 1 + minPy + 0.5)) * pxToMm,
      });

      const areaMm2 = comp.pixels.length * pxToMm * pxToMm;
      const fgEDT = computeExactEDT(paddedMask, pw, ph, 1);
      const bgEDT = computeExactEDT(paddedMask, pw, ph, 0);

      // Build continuous Signed Distance Field (+ inside, - outside, 0 on exact sub-pixel edge)
      const sdf = new Float32Array(pw * ph);
      let maxDistPx = 0;
      for (let i = 0; i < pw * ph; i++) {
        if (paddedMask[i] === 1) {
          if (fgEDT[i] > maxDistPx) maxDistPx = fgEDT[i];
          sdf[i] = fgEDT[i] - 0.5;
        } else {
          sdf[i] = -(bgEDT[i] - 0.5);
        }
      }

      const maxDiaMm = 2 * maxDistPx * pxToMm;

      // 1. Miniature Jewel / Bindi / Bead Dot (< 3.0 mm^2 and narrow)
      if (areaMm2 < 3.0 && maxDiaMm <= 2.8) {
        let sumX = 0;
        let sumY = 0;
        for (const idx of comp.pixels) {
          sumX += (idx % w) + 0.5;
          sumY += ((idx / w) | 0) + 0.5;
        }
        const cxMm = (sumX / comp.pixels.length - fgCenterX) * pxToMm;
        const cyMm = (fgCenterY - sumY / comp.pixels.length) * pxToMm;
        const span = Math.max(0.55, Math.min(2.2, maxDiaMm * 0.55));
        const angRad = ((computePrincipalAngleDeg(comp.pixels, w) * Math.PI) / 180);
        const ux = Math.cos(angRad);
        const uy = Math.sin(angRad);
        const cl = [
          { x: cxMm - ux * span * 0.55, y: cyMm - uy * span * 0.55 },
          { x: cxMm, y: cyMm },
          { x: cxMm + ux * span * 0.55, y: cyMm + uy * span * 0.55 },
        ];
        patchesForColor.push(generateSatinPath(cl, Math.max(0.75, maxDiaMm * 0.9), 0.36, 0.05, "none"));
        stats.dotMotifs++;
        continue;
      }

      // 2. Thinning skeleton check for directional Satin Columns vs Running Veins vs Tatami Fills
      const trySkeletonMode =
        opts.stitchStyle === "satin_lineart" || (opts.stitchStyle === "auto" && maxDiaMm <= 6.0);

      if (trySkeletonMode) {
        const skel = zhangSuenThin(paddedMask, pw, ph);
        const branches = extractSkeletonBranches(skel, pw, ph);

        // Check total centerline skeleton length to distinguish real columns/curves from compact filled disks
        let skelSpanMm = 0;
        for (const b of branches) {
          for (let k = 1; k < b.pts.length; k++) {
            skelSpanMm += Math.hypot(b.pts[k].px - b.pts[k - 1].px, b.pts[k].py - b.pts[k - 1].py) * pxToMm;
          }
        }

        if (branches.length > 0 && (skelSpanMm >= Math.max(1.6, maxDiaMm * 0.85) || opts.stitchStyle === "satin_lineart")) {
          for (const branch of branches) {
            const isClosed =
              branch.pts.length >= 4 &&
              branch.pts[0].px === branch.pts[branch.pts.length - 1].px &&
              branch.pts[0].py === branch.pts[branch.pts.length - 1].py;

            const extended = isClosed
              ? {
                  pts: branch.pts,
                  widthsMm: branch.pts.map((pt) => {
                    const dPx = sampleBilinearGrid(fgEDT, pw, ph, pt.px, pt.py);
                    return Math.max(0.55, Math.min(6.0, 2.0 * dPx * pxToMm));
                  }),
                }
              : extendBranchEndpoints(branch, sdf, fgEDT, pw, ph, pxToMm);

            const rawMm = extended.pts.map((pt) => localToMm(pt.px, pt.py));
            const smoothMm = smoothBranchPoints(rawMm, isClosed);
            const widthsMm = extended.widthsMm;

            // Smooth width profile so satin rail edges look silk-smooth
            const smoothW = widthsMm.map((wVal, idx) => {
              const w0 = widthsMm[Math.max(0, idx - 1)];
              const w2 = widthsMm[Math.min(widthsMm.length - 1, idx + 1)];
              return 0.25 * w0 + 0.5 * wVal + 0.25 * w2;
            });
            const sortedW = [...smoothW].sort((a, b) => a - b);
            const medW = sortedW[Math.floor(sortedW.length * 0.5)];

            if (medW <= 1.2 && opts.stitchStyle !== "satin_lineart") {
              // Crisp Running / Double-Run stitch for thin stems & delicate veins
              const runPts = generateRunningPath(smoothMm, Math.min(2.1, opts.stitchLengthMm * 0.65));
              if (runPts.length >= 2) {
                patchesForColor.push(runPts);
                stats.runningBranches++;
              }
            } else {
              const underlay = opts.includeUnderlay
                ? medW >= 2.8
                  ? "edge_walk"
                  : "center_walk"
                : "none";
              const satinPts = generateSatinPath(
                smoothMm,
                smoothW,
                Math.min(0.40, opts.rowSpacingMm),
                0.08,
                underlay,
              );
              if (satinPts.length >= 4) {
                patchesForColor.push(satinPts);
                stats.satinBranches++;
              }
            }
          }
          continue;
        }
      }

      // 3. Compact Satin Disks (< 6.2 mm) or Full Sub-Pixel SDF Tatami Fill (broad regions & holes)
      const isCompactSatin =
        opts.stitchStyle !== "tatami_outline" && maxDiaMm <= 6.2;
      const principalDeg = computePrincipalAngleDeg(comp.pixels, w);
      const fillAngle = isCompactSatin
        ? principalDeg + 90 // Perpendicular satin column across compact disk
        : Math.abs(muAngleCheck(comp.pixels, w)) > 15
          ? principalDeg
          : blockAngles[cIdx % blockAngles.length];

      if (opts.includeUnderlay && !isCompactSatin && areaMm2 > 12.0) {
        const underlayPatches = digitizeSdfScanPatch(
          sdf,
          pw,
          ph,
          localToMm,
          pxToMm,
          fillAngle + 90,
          1.70,
          3.2,
          false,
        );
        patchesForColor.push(...underlayPatches);
      }

      const mainPatches = digitizeSdfScanPatch(
        sdf,
        pw,
        ph,
        localToMm,
        pxToMm,
        fillAngle,
        opts.rowSpacingMm,
        opts.stitchLengthMm,
        isCompactSatin,
      );
      if (mainPatches.length > 0) {
        patchesForColor.push(...mainPatches);
        if (isCompactSatin) stats.satinBranches += mainPatches.length;
        else stats.tatamiRegions++;
      }

      // Sub-pixel Marching-Squares perimeter & hole contours for crisp clean edges
      if (opts.includeOutline && areaMm2 >= 3.2) {
        const contours = extractMarchingSquaresContours(sdf, pw, ph, localToMm);
        for (const cLoop of contours) {
          patchesForColor.push(cLoop);
        }
      }
    }

    if (patchesForColor.length === 0) continue;

    if (hasStitchedAnything) {
      commands.push({ x: curPos.x, y: curPos.y, type: "color_change", colorIndex: activeColorOutIdx });
      activeColorOutIdx++;
    }
    usedColors.push({ ...colors[cIdx], index: activeColorOutIdx });

    // Nearest-neighbor ordering across patches minimizes jumps & trims
    const remaining = patchesForColor.filter((p) => p.length >= 2);
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestReverse = false;
      let bestD = Infinity;

      for (let i = 0; i < remaining.length; i++) {
        const p = remaining[i];
        const dStart = dist(curPos, p[0]);
        const dEnd = dist(curPos, p[p.length - 1]);
        if (dStart < bestD) {
          bestD = dStart;
          bestIdx = i;
          bestReverse = false;
        }
        if (dEnd < bestD) {
          bestD = dEnd;
          bestIdx = i;
          bestReverse = true;
        }
      }

      let chosen = remaining.splice(bestIdx, 1)[0];
      if (bestReverse) chosen = [...chosen].reverse();

      const startPt = chosen[0];
      if (!hasStitchedAnything) {
        commands.push({ x: startPt.x, y: startPt.y, type: "jump", colorIndex: activeColorOutIdx });
        commands.push({ x: startPt.x, y: startPt.y, type: "normal", colorIndex: activeColorOutIdx });
      } else {
        emitSafeTravelOrTrim(commands, curPos, startPt, activeColorOutIdx, opts.trimThresholdMm);
      }

      hasStitchedAnything = true;
      let prev = emitLockStitch(commands, startPt, chosen[1] ?? startPt, activeColorOutIdx);

      for (let k = 1; k < chosen.length; k++) {
        const pt = chosen[k];
        const segD = dist(prev, pt);
        if (segD < 0.12) continue;
        if (segD > 6.5) {
          const steps = Math.ceil(segD / 4.5);
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            commands.push({
              x: prev.x + t * (pt.x - prev.x),
              y: prev.y + t * (pt.y - prev.y),
              type: "normal",
              colorIndex: activeColorOutIdx,
            });
          }
        } else {
          commands.push({ x: pt.x, y: pt.y, type: "normal", colorIndex: activeColorOutIdx });
        }
        prev = pt;
      }

      curPos = emitLockStitch(commands, prev, chosen[Math.max(0, chosen.length - 2)], activeColorOutIdx);
    }
  }

  if (!hasStitchedAnything) {
    throw new Error(
      "Could not extract any stitchable regions from this image. Try adjusting background tolerance or target width.",
    );
  }

  commands.push({ x: curPos.x, y: curPos.y, type: "end", colorIndex: activeColorOutIdx });

  onProgress?.(90, "Normalizing DST & checking pixel-match accuracy…");
  const raw: RawParsedEmbroidery = {
    format: "DST",
    label: opts.designName.slice(0, 16),
    commands,
    colors: usedColors,
    hasEmbeddedColors: true,
    warnings: [],
    formatDetails: {
      Source: "HD Skeleton Satin & Sub-Pixel SDF Digitizer",
      "Quantized Colors": usedColors.length,
      "Stitch Strategy": opts.stitchStyle,
      "Row Spacing (mm)": opts.rowSpacingMm.toFixed(2),
      "Satin Columns": stats.satinBranches,
      "Tatami Fills": stats.tatamiRegions,
      "Fine Runs / Dots": stats.runningBranches + stats.dotMotifs,
    },
  };

  const design = await normalizeEmbroideryDesignAsync(
    raw,
    `${opts.designName}.dst`,
    commands.length * 3 + 512,
    "structure",
  );

  // Align design's centered bounds centroid accurately back onto quantized fgCenter for accuracy scoring
  const accuracy = evaluateImageStitchAccuracy(
    design,
    labelMap,
    palette,
    w,
    h,
    fgCenterX,
    fgCenterY,
    pxToMm,
    stats,
  );

  onProgress?.(100, "Complete");
  return { design, preview, accuracy };
}

function muAngleCheck(compPixels: number[], imgW: number): number {
  let mx = 0;
  let my = 0;
  for (const idx of compPixels) {
    mx += idx % imgW;
    my += (idx / imgW) | 0;
  }
  mx /= compPixels.length;
  my /= compPixels.length;

  let mu20 = 0;
  let mu02 = 0;
  for (const idx of compPixels) {
    const dx = (idx % imgW) - mx;
    const dy = ((idx / imgW) | 0) - my;
    mu20 += dx * dx;
    mu02 += dy * dy;
  }
  const mxv = Math.max(mu20, mu02);
  const mnv = Math.min(mu20, mu02);
  return mxv > 1e-3 ? ((mxv - mnv) / mxv) * 100 : 0;
}
