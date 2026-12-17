import type {
  EmbroideryDesign,
  RawCommandInput,
  RawParsedEmbroidery,
  UnifiedThreadColor,
} from "../core/EmbroideryDesign";
import { normalizeEmbroideryDesignAsync } from "../core/StitchNormalizer";
import {
  findCommercialTemplate,
  type CommercialCategory,
  type CommercialTemplateSpec,
  type DecorAccentKind,
  type FrameShapeKind,
  type MotifArtKind,
} from "./CommercialCatalog";
import {
  DEFAULT_IMAGE_DIGITIZE_OPTIONS,
  digitizeImageToEmbroidery,
} from "./ImageToEmbroidery";
import {
  appendObjectPathsToCommands,
  distPt,
  generateRunningPath,
  generateSatinPath,
  generateTatamiPolygonPath,
  type Pt,
} from "./StitchPrimitives";
import { VECTOR_GLYPHS } from "./VectorFontData";

export type { CommercialCategory } from "./CommercialCatalog";
export {
  CATEGORY_META,
  COMMERCIAL_TEMPLATE_CATALOG,
  COMMERCIAL_THREAD_PRESETS,
  DECOR_ACCENT_OPTIONS,
  FRAME_SHAPE_OPTIONS,
  MOTIF_ART_OPTIONS,
  findCommercialTemplate,
  type DecorAccentKind,
  type FrameShapeKind,
  type MotifArtKind,
} from "./CommercialCatalog";

export type BatchGridPreset = "1x1" | "2x2" | "3x2" | "3x3" | "4x3" | "5x3" | "4x4";

export interface CommercialProductOptions {
  category: CommercialCategory;
  subStyle: string;
  primaryText: string;
  secondaryText: string;
  widthMm: number;
  heightMm: number;
  batchGrid: BatchGridPreset;
  includeMerrowBorder: boolean;
  includeRegistrationMarks: boolean;
  colors: [string, string, string, string];
  customFrame?: FrameShapeKind;
  customMotif?: MotifArtKind | "none" | "uploaded_logo";
  customDecor?: DecorAccentKind;
  textCurve?: "straight" | "arc";
  motifScalePct?: number;
  uploadedLogoImage?: ImageData;
}

export const DEFAULT_COMMERCIAL_OPTIONS: CommercialProductOptions = {
  category: "corporate_badge",
  subStyle: "shield_crest",
  primaryText: "SAISILK",
  secondaryText: "EST 2026",
  widthMm: 82,
  heightMm: 88,
  batchGrid: "2x2",
  includeMerrowBorder: true,
  includeRegistrationMarks: true,
  colors: ["#D4A017", "#1B2A52", "#D81B60", "#FAF4E8"],
};

export interface ColorBucket {
  colorIndex: number;
  name: string;
  hex: string;
  paths: Pt[][];
}

function addPetalFlower(
  buckets: ColorBucket[],
  center: Pt,
  petals: number,
  innerR: number,
  outerR: number,
  maxW: number,
  petalColorIdx: number,
  centerColorIdx: number,
): void {
  const ring: Pt[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    ring.push({ x: center.x + innerR * 0.6 * Math.cos(a), y: center.y + innerR * 0.6 * Math.sin(a) });
  }
  buckets[centerColorIdx].paths.push(generateSatinPath(ring, Math.max(1.0, innerR * 0.8), 0.38, 0.05, "center_walk"));

  for (let p = 0; p < petals; p++) {
    const a = (p / petals) * Math.PI * 2 - Math.PI * 0.5;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const cl: Pt[] = [];
    const ws: number[] = [];
    for (let s = 0; s <= 5; s++) {
      const t = s / 5;
      const r = innerR + (outerR - innerR) * t;
      cl.push({ x: center.x + ux * r, y: center.y + uy * r });
      ws.push(Math.max(0.65, maxW * Math.sin(Math.PI * (0.2 + 0.72 * t))));
    }
    buckets[petalColorIdx].paths.push(generateSatinPath(cl, ws, 0.38, 0.08, "center_walk"));
  }
}

function addLeafShape(
  buckets: ColorBucket[],
  base: Pt,
  angleDeg: number,
  len: number,
  w: number,
  colorIdx: number,
  tatami = true,
): void {
  const rad = (angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const nx = -uy;
  const ny = ux;
  if (tatami) {
    const poly: Pt[] = [];
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const hw = 0.5 * w * Math.sin(Math.PI * t);
      poly.push({ x: base.x + t * len * ux + hw * nx, y: base.y + t * len * uy + hw * ny });
    }
    for (let i = steps - 1; i >= 1; i--) {
      const t = i / steps;
      const hw = 0.5 * w * Math.sin(Math.PI * t);
      poly.push({ x: base.x + t * len * ux - hw * nx, y: base.y + t * len * uy - hw * ny });
    }
    buckets[colorIdx].paths.push(generateTatamiPolygonPath(poly, angleDeg + 35, 0.44, 2.2));
  } else {
    const cl: Pt[] = [];
    const ws: number[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      cl.push({ x: base.x + t * len * ux, y: base.y + t * len * uy });
      ws.push(Math.max(0.6, w * Math.sin(Math.PI * t)));
    }
    buckets[colorIdx].paths.push(generateSatinPath(cl, ws, 0.38, 0.06, "center_walk"));
  }
}

function addPaisleyShape(
  buckets: ColorBucket[],
  base: Pt,
  angleDeg: number,
  len: number,
  maxW: number,
  curlDir: number,
  colorIdx: number,
): void {
  const rad = (angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const nx = -uy;
  const ny = ux;
  const cl: Pt[] = [];
  const ws: number[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const s = t * len * (1 - 0.12 * t * t);
    const hk = curlDir * len * 0.25 * (t * t);
    cl.push({ x: base.x + s * ux + hk * nx, y: base.y + s * uy + hk * ny });
    ws.push(Math.max(0.6, maxW * Math.pow(1 - t, 0.52) * Math.sin(Math.PI * (0.2 + 0.8 * (1 - t)))));
  }
  buckets[colorIdx].paths.push(generateSatinPath(cl, ws, 0.38, 0.08, "edge_walk"));
}

export function addVectorTextSatin(
  buckets: ColorBucket[],
  rawText: string,
  center: Pt,
  maxWidthMm: number,
  letterHeightMm: number,
  colorIdx: number,
  strokeScale = 0.14,
): void {
  const clean = (rawText || "").toUpperCase().replace(/[^A-Z0-9 .\-&]/g, "").slice(0, 18);
  if (!clean) return;
  const glyphs = [...clean].map((ch) => VECTOR_GLYPHS[ch] ?? VECTOR_GLYPHS[" "]);
  const gap = 0.16;
  const totalU = glyphs.reduce((acc, g, i) => acc + g.advance + (i < glyphs.length - 1 ? gap : 0), 0);
  if (totalU <= 0.1) return;

  const hEff = Math.min(letterHeightMm, maxWidthMm / totalU);
  const strokeW = Math.max(1.1, Math.min(3.2, hEff * strokeScale));
  let curU = -totalU * 0.5;

  for (const g of glyphs) {
    for (const stroke of g.strokes) {
      if (stroke.length < 2) continue;
      const pts = stroke.map((p) => ({
        x: center.x + (curU + p.x) * hEff,
        y: center.y + (p.y - 0.5) * hEff,
      }));
      buckets[colorIdx].paths.push(generateSatinPath(pts, strokeW, 0.38, 0.07, "center_walk"));
    }
    curU += g.advance + gap;
  }
}

export function addCurvedArcTextSatin(
  buckets: ColorBucket[],
  rawText: string,
  center: Pt,
  radiusMm: number,
  isTopArc: boolean,
  letterHeightMm: number,
  colorIdx: number,
  strokeScale = 0.14,
): void {
  const clean = (rawText || "").toUpperCase().replace(/[^A-Z0-9 .\-&]/g, "").slice(0, 18);
  if (!clean) return;
  const glyphs = [...clean].map((ch) => VECTOR_GLYPHS[ch] ?? VECTOR_GLYPHS[" "]);
  const gap = 0.18;
  const totalU = glyphs.reduce((acc, g, i) => acc + g.advance + (i < glyphs.length - 1 ? gap : 0), 0);
  if (totalU <= 0.1) return;

  const r = Math.max(12, radiusMm);
  const maxArcRad = 2.25; // keep sweep readable within ~130 degrees
  const hEff = Math.min(letterHeightMm, (r * maxArcRad) / totalU);
  const strokeW = Math.max(1.05, Math.min(2.8, hEff * strokeScale));

  let curU = 0;
  const startOffset = -totalU * 0.5;

  for (const g of glyphs) {
    const uMid = startOffset + curU + g.advance * 0.5;
    const ang = isTopArc ? Math.PI * 0.5 - (uMid * hEff) / r : -Math.PI * 0.5 + (uMid * hEff) / r;
    const anchor = { x: center.x + r * Math.cos(ang), y: center.y + r * Math.sin(ang) };

    const tx = isTopArc ? Math.sin(ang) : -Math.sin(ang);
    const ty = isTopArc ? -Math.cos(ang) : Math.cos(ang);
    const rx = isTopArc ? Math.cos(ang) : -Math.cos(ang);
    const ry = isTopArc ? Math.sin(ang) : -Math.sin(ang);

    for (const stroke of g.strokes) {
      if (stroke.length < 2) continue;
      const pts = stroke.map((p) => {
        const dx = (p.x - g.advance * 0.5) * hEff;
        const dy = (p.y - 0.5) * hEff;
        return {
          x: anchor.x + dx * tx + dy * rx,
          y: anchor.y + dx * ty + dy * ry,
        };
      });
      buckets[colorIdx].paths.push(generateSatinPath(pts, strokeW, 0.38, 0.07, "center_walk"));
    }
    curU += g.advance + gap;
  }
}

export function drawDecorAccents(
  buckets: ColorBucket[],
  decor: DecorAccentKind,
  c: Pt,
  bw: number,
  bh: number,
): void {
  if (decor === "none") return;
  const hw = bw * 0.5;
  const hh = bh * 0.5;
  const m = Math.min(hw, hh);

  if (decor === "side_laurel") {
    for (const sgn of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const a = -0.6 + (k / 3) * 1.2;
        addLeafShape(
          buckets,
          { x: c.x + sgn * hw * 0.72, y: c.y + hh * 0.45 * Math.sin(a) },
          sgn > 0 ? 55 - k * 14 : 125 + k * 14,
          Math.max(6, m * 0.28),
          Math.max(2.4, m * 0.11),
          0,
          false,
        );
      }
    }
  } else if (decor === "corner_flowers") {
    const spots = [
      { x: c.x - hw * 0.62, y: c.y + hh * 0.62 },
      { x: c.x + hw * 0.62, y: c.y + hh * 0.62 },
      { x: c.x - hw * 0.62, y: c.y - hh * 0.62 },
      { x: c.x + hw * 0.62, y: c.y - hh * 0.62 },
    ];
    for (const pt of spots) {
      addPetalFlower(buckets, pt, 5, 1.1, Math.max(3.6, m * 0.14), 1.6, 2, 0);
    }
  } else if (decor === "star_accents") {
    for (const sgn of [-1, 1]) {
      addPetalFlower(buckets, { x: c.x + sgn * hw * 0.72, y: c.y }, 4, 1.1, Math.max(4.0, m * 0.17), 1.7, 0, 2);
    }
  } else if (decor === "twin_paisley") {
    addPaisleyShape(buckets, { x: c.x - hw * 0.54, y: c.y - hh * 0.12 }, 70, Math.max(10, m * 0.42), 4.6, 1, 0);
    addPaisleyShape(buckets, { x: c.x + hw * 0.54, y: c.y - hh * 0.12 }, 110, Math.max(10, m * 0.42), 4.6, -1, 0);
  } else if (decor === "ring_dots") {
    const dots = 12;
    for (let i = 0; i < dots; i++) {
      const a = (i / dots) * Math.PI * 2;
      const px = c.x + hw * 0.76 * Math.cos(a);
      const py = c.y + hh * 0.76 * Math.sin(a);
      buckets[0].paths.push(
        generateSatinPath([{ x: px - 0.8, y: py }, { x: px + 0.8, y: py }], 1.6, 0.36, 0.04, "none"),
      );
    }
  } else if (decor === "bottom_ribbon") {
    const yR = c.y - hh * 0.68;
    const pts = [
      { x: c.x - hw * 0.58, y: yR + 2.2 },
      { x: c.x, y: yR },
      { x: c.x + hw * 0.58, y: yR + 2.2 },
    ];
    buckets[2].paths.push(generateSatinPath(pts, Math.max(2.6, bh * 0.08), 0.38, 0.06, "edge_walk"));
  }
}

function addRegistrationCross(buckets: ColorBucket[], pt: Pt, colorIdx: number): void {
  buckets[colorIdx].paths.push(generateRunningPath([{ x: pt.x - 4, y: pt.y }, { x: pt.x + 4, y: pt.y }], 1.3));
  buckets[colorIdx].paths.push(generateRunningPath([{ x: pt.x, y: pt.y - 4 }, { x: pt.x, y: pt.y + 4 }], 1.3));
}

export function buildFramePolygon(kind: FrameShapeKind, ox: number, oy: number, bw: number, bh: number): Pt[] {
  const hw = bw * 0.5;
  const hh = bh * 0.5;
  const r = Math.min(hw, hh);

  switch (kind) {
    case "circle_seal": {
      const pts: Pt[] = [];
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        pts.push({ x: ox + r * Math.cos(a), y: oy + r * Math.sin(a) });
      }
      return pts;
    }
    case "oval_medallion": {
      const pts: Pt[] = [];
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        pts.push({ x: ox + hw * Math.cos(a), y: oy + hh * Math.sin(a) });
      }
      return pts;
    }
    case "hexagon_tech": {
      const pts: Pt[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI * 0.5;
        pts.push({ x: ox + hw * Math.cos(a), y: oy + hh * Math.sin(a) });
      }
      return pts;
    }
    case "octagonal_guard": {
      const pts: Pt[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        pts.push({ x: ox + r * Math.cos(a), y: oy + r * Math.sin(a) });
      }
      return pts;
    }
    case "diamond_heritage":
      return [
        { x: ox, y: oy + hh },
        { x: ox + hw, y: oy },
        { x: ox, y: oy - hh },
        { x: ox - hw, y: oy },
      ];
    case "scallop_rosette": {
      const pts: Pt[] = [];
      const lobes = 12;
      for (let i = 0; i < lobes * 4; i++) {
        const a = (i / (lobes * 4)) * Math.PI * 2;
        const rad = r * (0.91 + 0.09 * Math.abs(Math.sin(lobes * 0.5 * a)));
        pts.push({ x: ox + rad * Math.cos(a), y: oy + rad * Math.sin(a) });
      }
      return pts;
    }
    case "starburst_seal": {
      const pts: Pt[] = [];
      const ptsN = 16;
      for (let i = 0; i < ptsN; i++) {
        const a = (i / ptsN) * Math.PI * 2;
        const rad = i % 2 === 0 ? r : r * 0.78;
        pts.push({ x: ox + rad * Math.cos(a), y: oy + rad * Math.sin(a) });
      }
      return pts;
    }
    case "wing_emblem":
      return [
        { x: ox - hw, y: oy + hh * 0.78 },
        { x: ox + hw, y: oy + hh * 0.78 },
        { x: ox + hw * 0.78, y: oy + hh * 0.15 },
        { x: ox + hw * 0.62, y: oy - hh * 0.35 },
        { x: ox + hw * 0.42, y: oy - hh * 0.86 },
        { x: ox, y: oy - hh },
        { x: ox - hw * 0.42, y: oy - hh * 0.86 },
        { x: ox - hw * 0.62, y: oy - hh * 0.35 },
        { x: ox - hw * 0.78, y: oy + hh * 0.15 },
      ];
    case "arched_club":
      return [
        { x: ox - hw * 0.72, y: oy + hh * 0.96 },
        { x: ox, y: oy + hh },
        { x: ox + hw * 0.72, y: oy + hh * 0.96 },
        { x: ox + hw, y: oy + hh * 0.42 },
        { x: ox + hw * 0.86, y: oy - hh * 0.45 },
        { x: ox, y: oy - hh },
        { x: ox - hw * 0.86, y: oy - hh * 0.45 },
        { x: ox - hw, y: oy + hh * 0.42 },
      ];
    case "leaf_crest":
      return [
        { x: ox, y: oy + hh },
        { x: ox + hw * 0.88, y: oy + hh * 0.42 },
        { x: ox + hw, y: oy - hh * 0.3 },
        { x: ox, y: oy - hh },
        { x: ox - hw, y: oy - hh * 0.3 },
        { x: ox - hw * 0.88, y: oy + hh * 0.42 },
      ];
    case "crown_shield":
      return [
        { x: ox - hw, y: oy + hh * 0.72 },
        { x: ox - hw * 0.45, y: oy + hh },
        { x: ox, y: oy + hh * 0.84 },
        { x: ox + hw * 0.45, y: oy + hh },
        { x: ox + hw, y: oy + hh * 0.72 },
        { x: ox + hw, y: oy - hh * 0.15 },
        { x: ox + hw * 0.68, y: oy - hh * 0.72 },
        { x: ox, y: oy - hh },
        { x: ox - hw * 0.68, y: oy - hh * 0.72 },
        { x: ox - hw, y: oy - hh * 0.15 },
      ];
    case "rectangle_tag":
      return [
        { x: ox - hw, y: oy + hh },
        { x: ox + hw, y: oy + hh },
        { x: ox + hw, y: oy - hh },
        { x: ox - hw, y: oy - hh },
      ];
    case "shield_classic":
    default:
      return [
        { x: ox - hw, y: oy + hh * 0.85 },
        { x: ox + hw, y: oy + hh * 0.85 },
        { x: ox + hw, y: oy - hh * 0.12 },
        { x: ox + hw * 0.68, y: oy - hh * 0.68 },
        { x: ox, y: oy - hh },
        { x: ox - hw * 0.68, y: oy - hh * 0.68 },
        { x: ox - hw, y: oy - hh * 0.12 },
      ];
  }
}

/**
 * Renders 22 distinct vector-to-stitch motifs parameterized smoothly to (center, scale).
 */
export function drawMotifEmblem(
  buckets: ColorBucket[],
  motif: MotifArtKind,
  c: Pt,
  scaleMm: number,
  primaryIdx = 0,
  accentIdx = 2,
  leafIdx = 3,
): void {
  const s = Math.max(8, scaleMm);
  switch (motif) {
    case "lotus_bloom": {
      addPetalFlower(buckets, c, 9, s * 0.16, s * 0.56, Math.max(2.1, s * 0.17), accentIdx, primaryIdx);
      addLeafShape(buckets, { x: c.x - s * 0.25, y: c.y - s * 0.28 }, 150, s * 0.34, s * 0.14, leafIdx, false);
      addLeafShape(buckets, { x: c.x + s * 0.25, y: c.y - s * 0.28 }, 30, s * 0.34, s * 0.14, leafIdx, false);
      break;
    }
    case "royal_crown": {
      const crown = [
        { x: c.x - s * 0.42, y: c.y - s * 0.18 },
        { x: c.x - s * 0.52, y: c.y + s * 0.32 },
        { x: c.x - s * 0.22, y: c.y + s * 0.06 },
        { x: c.x, y: c.y + s * 0.46 },
        { x: c.x + s * 0.22, y: c.y + s * 0.06 },
        { x: c.x + s * 0.52, y: c.y + s * 0.32 },
        { x: c.x + s * 0.42, y: c.y - s * 0.18 },
      ];
      buckets[primaryIdx].paths.push(generateTatamiPolygonPath(crown, 45, 0.44, 2.2));
      buckets[accentIdx].paths.push(generateSatinPath([...crown, crown[0]], 1.6, 0.38, 0.06, "center_walk"));
      addPetalFlower(buckets, { x: c.x, y: c.y - s * 0.02 }, 5, s * 0.08, s * 0.18, 1.8, accentIdx, leafIdx);
      break;
    }
    case "cross_wings":
    case "speed_chevrons": {
      for (const sgn of [-1, 1]) {
        for (let tier = 0; tier < 3; tier++) {
          const yy = c.y + (tier - 1) * s * 0.18;
          const spanX = s * (0.62 - tier * 0.11);
          const pts = [
            { x: c.x + sgn * s * 0.12, y: yy },
            { x: c.x + sgn * spanX * 0.6, y: yy + s * 0.10 },
            { x: c.x + sgn * spanX, y: yy + s * 0.20 },
          ];
          buckets[tier === 1 ? accentIdx : primaryIdx].paths.push(
            generateSatinPath(pts, Math.max(1.5, s * 0.11), 0.38, 0.06, "center_walk"),
          );
        }
      }
      break;
    }
    case "laurel_wreath": {
      for (const sgn of [-1, 1]) {
        for (let k = 0; k < 5; k++) {
          const a = -0.9 + (k / 4) * 1.9;
          const bx = c.x + sgn * s * 0.46 * Math.cos(a * 0.55);
          const by = c.y + s * 0.42 * Math.sin(a) - s * 0.04;
          addLeafShape(buckets, { x: bx, y: by }, sgn > 0 ? 55 - k * 14 : 125 + k * 14, s * 0.28, s * 0.12, primaryIdx, false);
        }
      }
      break;
    }
    case "sunburst_star": {
      addPetalFlower(buckets, c, 8, s * 0.15, s * 0.48, Math.max(1.8, s * 0.14), primaryIdx, accentIdx);
      break;
    }
    case "temple_gopuram": {
      const tiers = 3;
      for (let t = 0; t < tiers; t++) {
        const wT = s * (0.76 - t * 0.20);
        const yB = c.y - s * 0.35 + t * s * 0.22;
        const poly = [
          { x: c.x - wT * 0.5, y: yB },
          { x: c.x + wT * 0.5, y: yB },
          { x: c.x + wT * 0.32, y: yB + s * 0.20 },
          { x: c.x - wT * 0.32, y: yB + s * 0.20 },
        ];
        buckets[t % 2 === 0 ? primaryIdx : accentIdx].paths.push(generateTatamiPolygonPath(poly, 0, 0.44, 2.2));
      }
      buckets[primaryIdx].paths.push(
        generateSatinPath([{ x: c.x, y: c.y + s * 0.28 }, { x: c.x, y: c.y + s * 0.52 }], 1.8, 0.38, 0.05, "center_walk"),
      );
      break;
    }
    case "mango_paisley": {
      addPaisleyShape(buckets, { x: c.x - s * 0.18, y: c.y - s * 0.28 }, 48, s * 0.62, s * 0.24, 1, primaryIdx);
      addPetalFlower(buckets, { x: c.x + s * 0.14, y: c.y + s * 0.04 }, 5, s * 0.08, s * 0.22, 1.8, accentIdx, leafIdx);
      break;
    }
    case "kalash_festive": {
      const pot = [
        { x: c.x - s * 0.18, y: c.y - s * 0.34 },
        { x: c.x + s * 0.18, y: c.y - s * 0.34 },
        { x: c.x + s * 0.32, y: c.y - s * 0.08 },
        { x: c.x + s * 0.16, y: c.y + s * 0.12 },
        { x: c.x - s * 0.16, y: c.y + s * 0.12 },
        { x: c.x - s * 0.32, y: c.y - s * 0.08 },
      ];
      buckets[primaryIdx].paths.push(generateTatamiPolygonPath(pot, 30, 0.44, 2.2));
      buckets[accentIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.12, y: c.y + s * 0.18 }, { x: c.x, y: c.y + s * 0.34 }, { x: c.x + s * 0.12, y: c.y + s * 0.18 }], s * 0.18, 0.38, 0.06, "center_walk"),
      );
      addLeafShape(buckets, { x: c.x - s * 0.18, y: c.y + s * 0.12 }, 135, s * 0.32, s * 0.13, leafIdx, false);
      addLeafShape(buckets, { x: c.x + s * 0.18, y: c.y + s * 0.12 }, 45, s * 0.32, s * 0.13, leafIdx, false);
      break;
    }
    case "peacock_plume": {
      for (let f = -3; f <= 3; f++) {
        const a = 90 + f * 18;
        const rad = (a * Math.PI) / 180;
        const len = s * (0.48 - Math.abs(f) * 0.04);
        const end = { x: c.x + Math.cos(rad) * len, y: c.y - s * 0.18 + Math.sin(rad) * len };
        buckets[f % 2 === 0 ? primaryIdx : accentIdx].paths.push(
          generateSatinPath([{ x: c.x, y: c.y - s * 0.18 }, end], Math.max(1.3, s * 0.08), 0.38, 0.05, "center_walk"),
        );
        if (Math.abs(f) <= 2) {
          addPetalFlower(buckets, end, 4, s * 0.04, s * 0.11, 1.3, leafIdx, primaryIdx);
        }
      }
      break;
    }
    case "medical_cross": {
      const arm = s * 0.36;
      const wArm = Math.max(2.6, s * 0.22);
      buckets[accentIdx].paths.push(generateSatinPath([{ x: c.x - arm, y: c.y }, { x: c.x + arm, y: c.y }], wArm, 0.38, 0.06, "edge_walk"));
      buckets[accentIdx].paths.push(generateSatinPath([{ x: c.x, y: c.y - arm }, { x: c.x, y: c.y + arm }], wArm, 0.38, 0.06, "edge_walk"));
      break;
    }
    case "chef_emblem": {
      // Poofy toque + crossed utensils bars
      for (let b = -1; b <= 1; b++) {
        addPetalFlower(buckets, { x: c.x + b * s * 0.16, y: c.y + s * 0.18 }, 6, s * 0.06, s * 0.15, 1.6, leafIdx, primaryIdx);
      }
      buckets[primaryIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.30, y: c.y - s * 0.18 }, { x: c.x + s * 0.30, y: c.y + s * 0.02 }], 1.8, 0.38, 0.05, "center_walk"),
      );
      buckets[primaryIdx].paths.push(
        generateSatinPath([{ x: c.x + s * 0.30, y: c.y - s * 0.18 }, { x: c.x - s * 0.30, y: c.y + s * 0.02 }], 1.8, 0.38, 0.05, "center_walk"),
      );
      break;
    }
    case "book_torch": {
      const leftPg = [
        { x: c.x - s * 0.42, y: c.y + s * 0.12 },
        { x: c.x, y: c.y + s * 0.02 },
        { x: c.x, y: c.y - s * 0.26 },
        { x: c.x - s * 0.42, y: c.y - s * 0.16 },
      ];
      const rightPg = [
        { x: c.x, y: c.y + s * 0.02 },
        { x: c.x + s * 0.42, y: c.y + s * 0.12 },
        { x: c.x + s * 0.42, y: c.y - s * 0.16 },
        { x: c.x, y: c.y - s * 0.26 },
      ];
      buckets[leafIdx].paths.push(generateTatamiPolygonPath(leftPg, 25, 0.44, 2.2));
      buckets[leafIdx].paths.push(generateTatamiPolygonPath(rightPg, -25, 0.44, 2.2));
      buckets[accentIdx].paths.push(
        generateSatinPath([{ x: c.x, y: c.y + s * 0.06 }, { x: c.x, y: c.y + s * 0.42 }], s * 0.16, 0.38, 0.05, "center_walk"),
      );
      break;
    }
    case "gear_cog": {
      const ring: Pt[] = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const rad = i % 3 === 0 ? s * 0.44 : s * 0.34;
        ring.push({ x: c.x + rad * Math.cos(a), y: c.y + rad * Math.sin(a) });
      }
      buckets[primaryIdx].paths.push(generateSatinPath(ring, Math.max(1.8, s * 0.14), 0.38, 0.06, "center_walk"));
      break;
    }
    case "teddy_bear": {
      // Cute Bear Head & Twin Ears + Smile Bowtie
      for (const sgn of [-1, 1]) {
        const ear: Pt[] = [];
        for (let i = 0; i <= 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          ear.push({ x: c.x + sgn * s * 0.26 + s * 0.12 * Math.cos(a), y: c.y + s * 0.24 + s * 0.12 * Math.sin(a) });
        }
        buckets[primaryIdx].paths.push(generateTatamiPolygonPath(ear, 35, 0.42, 2.1));
      }
      const head: Pt[] = [];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        head.push({ x: c.x + s * 0.28 * Math.cos(a), y: c.y + s * 0.25 * Math.sin(a) });
      }
      buckets[primaryIdx].paths.push(generateTatamiPolygonPath(head, 0, 0.42, 2.2));
      addPetalFlower(buckets, { x: c.x, y: c.y - s * 0.26 }, 4, s * 0.05, s * 0.16, 2.0, accentIdx, leafIdx);
      break;
    }
    case "moon_stars": {
      const arc: Pt[] = [];
      const ws: number[] = [];
      for (let i = 0; i <= 14; i++) {
        const u = i / 14;
        const a = -0.6 + u * 2.9;
        arc.push({ x: c.x - s * 0.10 + s * 0.34 * Math.cos(a), y: c.y + s * 0.34 * Math.sin(a) });
        ws.push(Math.max(0.8, s * 0.18 * Math.sin(Math.PI * u)));
      }
      buckets[primaryIdx].paths.push(generateSatinPath(arc, ws, 0.38, 0.06, "center_walk"));
      addPetalFlower(buckets, { x: c.x + s * 0.26, y: c.y + s * 0.18 }, 5, s * 0.05, s * 0.16, 1.5, accentIdx, leafIdx);
      break;
    }
    case "butterfly_garden": {
      for (const sgn of [-1, 1]) {
        const upperWing = [
          { x: c.x, y: c.y },
          { x: c.x + sgn * s * 0.44, y: c.y + s * 0.36 },
          { x: c.x + sgn * s * 0.48, y: c.y + s * 0.04 },
        ];
        const lowerWing = [
          { x: c.x, y: c.y - s * 0.04 },
          { x: c.x + sgn * s * 0.36, y: c.y - s * 0.10 },
          { x: c.x + sgn * s * 0.26, y: c.y - s * 0.36 },
        ];
        buckets[accentIdx].paths.push(generateTatamiPolygonPath(upperWing, sgn * 30, 0.42, 2.2));
        buckets[primaryIdx].paths.push(generateTatamiPolygonPath(lowerWing, sgn * -30, 0.42, 2.2));
      }
      buckets[leafIdx].paths.push(generateSatinPath([{ x: c.x, y: c.y - s * 0.30 }, { x: c.x, y: c.y + s * 0.24 }], 2.0, 0.38, 0.05, "center_walk"));
      break;
    }
    case "sports_trophy": {
      const cup = [
        { x: c.x - s * 0.34, y: c.y + s * 0.32 },
        { x: c.x + s * 0.34, y: c.y + s * 0.32 },
        { x: c.x + s * 0.22, y: c.y - s * 0.08 },
        { x: c.x - s * 0.22, y: c.y - s * 0.08 },
      ];
      buckets[primaryIdx].paths.push(generateTatamiPolygonPath(cup, 45, 0.44, 2.2));
      buckets[primaryIdx].paths.push(generateSatinPath([{ x: c.x, y: c.y - s * 0.08 }, { x: c.x, y: c.y - s * 0.34 }], s * 0.16, 0.38, 0.05, "center_walk"));
      buckets[accentIdx].paths.push(generateSatinPath([{ x: c.x - s * 0.24, y: c.y - s * 0.36 }, { x: c.x + s * 0.24, y: c.y - s * 0.36 }], 2.6, 0.38, 0.05, "center_walk"));
      break;
    }
    case "diya_lamp": {
      const bowl = [
        { x: c.x - s * 0.42, y: c.y },
        { x: c.x + s * 0.42, y: c.y },
        { x: c.x + s * 0.22, y: c.y - s * 0.24 },
        { x: c.x - s * 0.22, y: c.y - s * 0.24 },
      ];
      buckets[primaryIdx].paths.push(generateTatamiPolygonPath(bowl, 15, 0.44, 2.2));
      const flame = [
        { x: c.x, y: c.y + s * 0.04 },
        { x: c.x + s * 0.14, y: c.y + s * 0.22 },
        { x: c.x, y: c.y + s * 0.44 },
        { x: c.x - s * 0.14, y: c.y + s * 0.22 },
      ];
      buckets[accentIdx].paths.push(generateTatamiPolygonPath(flame, 90, 0.40, 2.0));
      break;
    }
    case "kundan_lattice": {
      for (const sgn of [-1, 1]) {
        buckets[primaryIdx].paths.push(
          generateSatinPath([{ x: c.x - s * 0.38, y: c.y - sgn * s * 0.38 }, { x: c.x + s * 0.38, y: c.y + sgn * s * 0.38 }], 1.8, 0.38, 0.05, "center_walk"),
        );
      }
      const dmd = [
        { x: c.x, y: c.y + s * 0.34 },
        { x: c.x + s * 0.34, y: c.y },
        { x: c.x, y: c.y - s * 0.34 },
        { x: c.x - s * 0.34, y: c.y },
      ];
      buckets[accentIdx].paths.push(generateSatinPath([...dmd, dmd[0]], 1.8, 0.38, 0.05, "edge_walk"));
      break;
    }
    case "double_heart": {
      for (const ox of [-s * 0.14, s * 0.14]) {
        const hPts: Pt[] = [];
        for (let i = 0; i <= 24; i++) {
          const t = (i / 24) * Math.PI * 2;
          const hx = 16 * Math.pow(Math.sin(t), 3);
          const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
          hPts.push({ x: c.x + ox + hx * s * 0.015, y: c.y + hy * s * 0.015 });
        }
        buckets[ox < 0 ? accentIdx : primaryIdx].paths.push(
          generateSatinPath(hPts, Math.max(1.4, s * 0.09), 0.38, 0.06, "center_walk"),
        );
      }
      break;
    }
    case "scissors_tailor": {
      for (const sgn of [-1, 1]) {
        buckets[primaryIdx].paths.push(
          generateSatinPath([{ x: c.x - sgn * s * 0.28, y: c.y - s * 0.24 }, { x: c.x + sgn * s * 0.36, y: c.y + s * 0.34 }], 1.8, 0.38, 0.05, "center_walk"),
        );
        const loop: Pt[] = [];
        for (let i = 0; i <= 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          loop.push({ x: c.x - sgn * s * 0.28 + s * 0.12 * Math.cos(a), y: c.y - s * 0.28 + s * 0.12 * Math.sin(a) });
        }
        buckets[accentIdx].paths.push(generateSatinPath(loop, 1.8, 0.38, 0.05, "center_walk"));
      }
      break;
    }
    case "coffee_cup": {
      const mug = [
        { x: c.x - s * 0.28, y: c.y + s * 0.12 },
        { x: c.x + s * 0.28, y: c.y + s * 0.12 },
        { x: c.x + s * 0.20, y: c.y - s * 0.24 },
        { x: c.x - s * 0.20, y: c.y - s * 0.24 },
      ];
      buckets[primaryIdx].paths.push(generateTatamiPolygonPath(mug, 25, 0.44, 2.2));
      buckets[accentIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.34, y: c.y - s * 0.30 }, { x: c.x + s * 0.34, y: c.y - s * 0.30 }], 2.4, 0.38, 0.05, "edge_walk"),
      );
      const handle: Pt[] = [];
      for (let i = 0; i <= 10; i++) {
        const a = -Math.PI * 0.45 + (i / 10) * Math.PI * 0.9;
        handle.push({ x: c.x + s * 0.24 + s * 0.14 * Math.cos(a), y: c.y - s * 0.04 + s * 0.14 * Math.sin(a) });
      }
      buckets[primaryIdx].paths.push(generateSatinPath(handle, 1.8, 0.38, 0.05, "center_walk"));
      for (const sx of [-s * 0.10, s * 0.10]) {
        buckets[leafIdx].paths.push(
          generateSatinPath(
            [{ x: c.x + sx, y: c.y + s * 0.18 }, { x: c.x + sx - s * 0.05, y: c.y + s * 0.30 }, { x: c.x + sx + s * 0.04, y: c.y + s * 0.42 }],
            1.4,
            0.38,
            0.05,
            "center_walk",
          ),
        );
      }
      break;
    }
    case "dumbbell_fitness": {
      buckets[primaryIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.42, y: c.y }, { x: c.x + s * 0.42, y: c.y }], 2.2, 0.38, 0.05, "edge_walk"),
      );
      for (const sgn of [-1, 1]) {
        buckets[accentIdx].paths.push(
          generateSatinPath([{ x: c.x + sgn * s * 0.28, y: c.y - s * 0.28 }, { x: c.x + sgn * s * 0.28, y: c.y + s * 0.28 }], Math.max(2.2, s * 0.11), 0.38, 0.06, "edge_walk"),
        );
        buckets[primaryIdx].paths.push(
          generateSatinPath([{ x: c.x + sgn * s * 0.40, y: c.y - s * 0.20 }, { x: c.x + sgn * s * 0.40, y: c.y + s * 0.20 }], Math.max(2.0, s * 0.09), 0.38, 0.05, "center_walk"),
        );
      }
      break;
    }
    case "shield_key": {
      const roof = [{ x: c.x - s * 0.38, y: c.y + s * 0.14 }, { x: c.x, y: c.y + s * 0.42 }, { x: c.x + s * 0.38, y: c.y + s * 0.14 }];
      buckets[primaryIdx].paths.push(generateSatinPath(roof, 2.4, 0.38, 0.06, "edge_walk"));
      const keyBow: Pt[] = [];
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        keyBow.push({ x: c.x - s * 0.18 + s * 0.12 * Math.cos(a), y: c.y - s * 0.12 + s * 0.12 * Math.sin(a) });
      }
      buckets[accentIdx].paths.push(generateSatinPath(keyBow, 1.9, 0.38, 0.05, "center_walk"));
      buckets[accentIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.06, y: c.y - s * 0.12 }, { x: c.x + s * 0.34, y: c.y - s * 0.12 }], 2.0, 0.38, 0.05, "center_walk"),
      );
      break;
    }
    case "elephant_royal": {
      const body = [
        { x: c.x - s * 0.30, y: c.y - s * 0.14 },
        { x: c.x - s * 0.30, y: c.y + s * 0.16 },
        { x: c.x + s * 0.14, y: c.y + s * 0.24 },
        { x: c.x + s * 0.28, y: c.y + s * 0.06 },
        { x: c.x + s * 0.18, y: c.y - s * 0.14 },
      ];
      buckets[primaryIdx].paths.push(generateTatamiPolygonPath(body, 20, 0.44, 2.2));
      // Front & Back Pillar Legs
      for (const lx of [-s * 0.22, -s * 0.08, s * 0.08, s * 0.16]) {
        buckets[primaryIdx].paths.push(
          generateSatinPath([{ x: c.x + lx, y: c.y - s * 0.10 }, { x: c.x + lx, y: c.y - s * 0.34 }], Math.max(2.2, s * 0.09), 0.38, 0.05, "center_walk"),
        );
      }
      // Tail
      buckets[primaryIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.30, y: c.y + s * 0.08 }, { x: c.x - s * 0.38, y: c.y - s * 0.14 }], 1.3, 0.38, 0.04, "center_walk"),
      );
      const blanket = [
        { x: c.x - s * 0.20, y: c.y + s * 0.18 },
        { x: c.x + s * 0.06, y: c.y + s * 0.22 },
        { x: c.x + s * 0.04, y: c.y - s * 0.02 },
        { x: c.x - s * 0.22, y: c.y - s * 0.02 },
      ];
      buckets[accentIdx].paths.push(generateTatamiPolygonPath(blanket, 45, 0.42, 2.0));
      const trunk: Pt[] = [
        { x: c.x + s * 0.22, y: c.y + s * 0.10 },
        { x: c.x + s * 0.38, y: c.y - s * 0.06 },
        { x: c.x + s * 0.42, y: c.y - s * 0.26 },
        { x: c.x + s * 0.32, y: c.y - s * 0.32 },
      ];
      buckets[primaryIdx].paths.push(generateSatinPath(trunk, [2.4, 2.0, 1.5, 1.1], 0.38, 0.06, "center_walk"));
      // Ivory Tusk
      buckets[leafIdx].paths.push(
        generateSatinPath([{ x: c.x + s * 0.22, y: c.y - s * 0.04 }, { x: c.x + s * 0.36, y: c.y - s * 0.12 }], 1.4, 0.36, 0.04, "none"),
      );
      break;
    }
    case "flute_feather": {
      buckets[primaryIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.40, y: c.y - s * 0.18 }, { x: c.x + s * 0.40, y: c.y + s * 0.16 }], Math.max(2.0, s * 0.11), 0.38, 0.06, "edge_walk"),
      );
      addPetalFlower(buckets, { x: c.x + s * 0.22, y: c.y + s * 0.26 }, 5, s * 0.04, s * 0.15, 1.4, accentIdx, leafIdx);
      break;
    }
    case "music_lyre": {
      const lyrePts: Pt[] = [];
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI * 0.15 + (i / 14) * Math.PI * 0.7;
        lyrePts.push({ x: c.x - s * 0.28 * Math.cos(a), y: c.y + s * 0.32 - s * 0.56 * Math.sin(a) });
      }
      buckets[primaryIdx].paths.push(generateSatinPath(lyrePts, 2.2, 0.38, 0.06, "center_walk"));
      for (const sx of [-s * 0.10, 0, s * 0.10]) {
        buckets[accentIdx].paths.push(
          generateRunningPath([{ x: c.x + sx, y: c.y - s * 0.20 }, { x: c.x + sx, y: c.y + s * 0.26 }], 1.4),
        );
      }
      break;
    }
    case "anchor_nautical": {
      buckets[primaryIdx].paths.push(
        generateSatinPath([{ x: c.x, y: c.y - s * 0.32 }, { x: c.x, y: c.y + s * 0.36 }], 2.3, 0.38, 0.06, "edge_walk"),
      );
      buckets[primaryIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.22, y: c.y + s * 0.16 }, { x: c.x + s * 0.22, y: c.y + s * 0.16 }], 2.0, 0.38, 0.05, "center_walk"),
      );
      const fluke: Pt[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = -Math.PI * 0.85 + (i / 12) * Math.PI * 0.7;
        fluke.push({ x: c.x + s * 0.34 * Math.cos(a), y: c.y + s * 0.04 + s * 0.36 * Math.sin(a) });
      }
      buckets[accentIdx].paths.push(generateSatinPath(fluke, 2.2, 0.38, 0.06, "center_walk"));
      break;
    }
    case "leaf_spa_lotus": {
      addLeafShape(buckets, { x: c.x, y: c.y - s * 0.16 }, 90, s * 0.56, s * 0.22, leafIdx, true);
      addLeafShape(buckets, { x: c.x - s * 0.08, y: c.y - s * 0.18 }, 132, s * 0.48, s * 0.18, primaryIdx, false);
      addLeafShape(buckets, { x: c.x + s * 0.08, y: c.y - s * 0.18 }, 48, s * 0.48, s * 0.18, primaryIdx, false);
      break;
    }
    case "mortar_pharmacy": {
      const bowl = [
        { x: c.x - s * 0.30, y: c.y + s * 0.08 },
        { x: c.x + s * 0.30, y: c.y + s * 0.08 },
        { x: c.x + s * 0.16, y: c.y - s * 0.26 },
        { x: c.x - s * 0.16, y: c.y - s * 0.26 },
      ];
      buckets[primaryIdx].paths.push(generateTatamiPolygonPath(bowl, 35, 0.44, 2.2));
      buckets[accentIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.04, y: c.y + s * 0.06 }, { x: c.x + s * 0.28, y: c.y + s * 0.36 }], 2.1, 0.38, 0.05, "center_walk"),
      );
      break;
    }
    case "camera_studio": {
      const cam = [
        { x: c.x - s * 0.38, y: c.y + s * 0.18 },
        { x: c.x + s * 0.38, y: c.y + s * 0.18 },
        { x: c.x + s * 0.38, y: c.y - s * 0.24 },
        { x: c.x - s * 0.38, y: c.y - s * 0.24 },
      ];
      buckets[primaryIdx].paths.push(generateTatamiPolygonPath(cam, 0, 0.44, 2.2));
      const lens: Pt[] = [];
      for (let i = 0; i <= 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        lens.push({ x: c.x + s * 0.16 * Math.cos(a), y: c.y - s * 0.03 + s * 0.16 * Math.sin(a) });
      }
      buckets[accentIdx].paths.push(generateSatinPath(lens, 2.0, 0.38, 0.06, "edge_walk"));
      break;
    }
    case "plane_travel": {
      buckets[primaryIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.40, y: c.y }, { x: c.x + s * 0.42, y: c.y }], [1.4, 2.4, 1.8], 0.38, 0.06, "center_walk"),
      );
      buckets[accentIdx].paths.push(
        generateSatinPath([{ x: c.x - s * 0.16, y: c.y + s * 0.34 }, { x: c.x + s * 0.08, y: c.y }, { x: c.x - s * 0.16, y: c.y - s * 0.34 }], 2.4, 0.38, 0.06, "edge_walk"),
      );
      break;
    }
    case "floral_vine":
    default: {
      addPetalFlower(buckets, c, 7, s * 0.12, s * 0.42, Math.max(1.8, s * 0.14), accentIdx, primaryIdx);
      addLeafShape(buckets, { x: c.x + s * 0.24, y: c.y }, 30, s * 0.34, s * 0.14, leafIdx, false);
      addLeafShape(buckets, { x: c.x - s * 0.24, y: c.y }, 150, s * 0.34, s * 0.14, leafIdx, false);
      break;
    }
  }
}

function buildRepeatBorder(
  buckets: ColorBucket[],
  opts: CommercialProductOptions,
  tpl: CommercialTemplateSpec,
  effMotif: MotifArtKind | "none" | "uploaded_logo",
  effDecor: DecorAccentKind,
  logoLayers: UploadedLogoLayer[] | null,
): void {
  const w = Math.max(120, Math.min(350, opts.widthMm));
  const h = Math.max(36, Math.min(90, opts.heightMm));
  const hw = w * 0.5;
  const hh = h * 0.5;
  const scaleMult = (opts.motifScalePct ?? 100) / 100;

  // Dual Silk/Zari Borders Top & Bottom
  buckets[0].paths.push(generateSatinPath([{ x: -hw, y: -hh + 3 }, { x: hw, y: -hh + 3 }], 2.6, 0.38, 0.08, "edge_walk"));
  buckets[0].paths.push(generateSatinPath([{ x: -hw, y: hh - 3 }, { x: hw, y: hh - 3 }], 2.6, 0.38, 0.08, "edge_walk"));

  // Bottom Scalloped Piping
  const scallopPts: Pt[] = [];
  const scCnt = Math.max(16, Math.round(w / 9));
  for (let i = 0; i <= scCnt * 6; i++) {
    const u = i / (scCnt * 6);
    const phase = Math.abs(Math.sin(Math.PI * scCnt * u));
    scallopPts.push({ x: -hw + u * w, y: -hh + 6 + 2.4 * Math.pow(phase, 0.75) });
  }
  buckets[0].paths.push(generateSatinPath(scallopPts, 1.4, 0.42, 0.05, "center_walk"));

  const motifCount = Math.max(4, Math.round(w / 32));
  const pat = tpl.borderPattern ?? "temple";
  const hasCustomMotif = opts.customMotif !== undefined && opts.customMotif !== tpl.motif;

  for (let i = 0; i < motifCount; i++) {
    const cx = -hw + ((i + 0.5) / motifCount) * w;
    if (!hasCustomMotif && (pat === "diamond" || pat === "lattice")) {
      drawCenterArt(buckets, "kundan_lattice", null, { x: cx, y: 0 }, Math.min(26, h * 0.56) * scaleMult);
    } else if (!hasCustomMotif && pat === "scallop") {
      addPetalFlower(buckets, { x: cx, y: i % 2 === 0 ? 4 : -4 }, 6, 2.0, 6.8, 2.4, 2, 0);
      addLeafShape(buckets, { x: cx + 10, y: 0 }, 35, 9, 3.6, 3, false);
    } else if (!hasCustomMotif && pat === "coin") {
      const coin: Pt[] = [];
      for (let a = 0; a <= 18; a++) {
        const ang = (a / 18) * Math.PI * 2;
        coin.push({ x: cx + 6.5 * Math.cos(ang), y: 6.5 * Math.sin(ang) });
      }
      buckets[0].paths.push(generateTatamiPolygonPath(coin, 45, 0.42, 2.1));
      addPetalFlower(buckets, { x: cx, y: 0 }, 6, 1.4, 4.4, 1.6, 2, 3);
    } else {
      drawCenterArt(buckets, effMotif, logoLayers, { x: cx, y: 1 }, Math.min(26, h * 0.58) * scaleMult);
    }
  }

  // Flowing center vine cord
  const vinePts: Pt[] = [];
  for (let i = 0; i <= 80; i++) {
    const u = i / 80;
    vinePts.push({ x: -hw + u * w, y: Math.sin(u * Math.PI * motifCount) * (hh * 0.24) });
  }
  buckets[1].paths.push(generateSatinPath(vinePts, 1.3, 0.42, 0.05, "center_walk"));
  drawDecorAccents(buckets, effDecor, { x: 0, y: 0 }, w * 0.72, h * 0.85);

  if (opts.includeRegistrationMarks) {
    addRegistrationCross(buckets, { x: -hw - 4, y: 0 }, 3);
    addRegistrationCross(buckets, { x: hw + 4, y: 0 }, 3);
  }
}

export interface UploadedLogoLayer {
  hex: string;
  name: string;
  paths: Pt[][];
}

export async function digitizeUploadedLogoLayers(logoImg: ImageData, targetSpanMm: number): Promise<UploadedLogoLayer[]> {
  const { design: logoDesign } = await digitizeImageToEmbroidery(logoImg, {
    ...DEFAULT_IMAGE_DIGITIZE_OPTIONS,
    designName: "CustomLogo",
    targetWidthMm: Math.max(18, Math.min(90, targetSpanMm)),
    maxColors: 4,
    backgroundMode: "auto_global",
    includeUnderlay: false,
    includeOutline: true,
    detailLevel: "high",
    denoisePhoto: true,
  });

  const layers = new Map<number, UploadedLogoLayer>();
  let curRun: Pt[] = [];
  let curC = -1;

  const flush = () => {
    if (curRun.length >= 2 && curC >= 0) {
      let layer = layers.get(curC);
      if (!layer) {
        const cInfo = logoDesign.colors[curC];
        layer = {
          hex: cInfo?.hex ?? "#EAB308",
          name: `Custom Logo ${curC + 1}`,
          paths: [],
        };
        layers.set(curC, layer);
      }
      layer.paths.push(curRun);
    }
    curRun = [];
  };

  for (const st of logoDesign.stitches) {
    if (st.type === "normal") {
      if (curC !== st.colorIndex) {
        flush();
        curC = st.colorIndex;
      }
      if (curRun.length === 0) {
        curRun.push({ x: st.x0, y: st.y0 });
      }
      curRun.push({ x: st.x, y: st.y });
    } else {
      flush();
    }
  }
  flush();

  return [...layers.values()].slice(0, 4);
}

function drawCenterArt(
  buckets: ColorBucket[],
  motif: MotifArtKind | "none" | "uploaded_logo",
  logoLayers: UploadedLogoLayer[] | null,
  center: Pt,
  scaleMm: number,
): void {
  if (motif === "none") return;
  if (motif === "uploaded_logo" && logoLayers && logoLayers.length > 0) {
    for (let li = 0; li < logoLayers.length; li++) {
      const targetBucket = buckets[4 + li];
      if (!targetBucket) continue;
      for (const path of logoLayers[li].paths) {
        targetBucket.paths.push(path.map((p) => ({ x: p.x + center.x, y: p.y + center.y })));
      }
    }
    return;
  }
  const fallback: MotifArtKind = motif === "uploaded_logo" ? "lotus_bloom" : motif;
  drawMotifEmblem(buckets, fallback, center, scaleMm, 0, 2, 3);
}

function buildFramedBadgeOrCrest(
  buckets: ColorBucket[],
  opts: CommercialProductOptions,
  _tpl: CommercialTemplateSpec,
  effFrame: FrameShapeKind,
  effMotif: MotifArtKind | "none" | "uploaded_logo",
  effDecor: DecorAccentKind,
  logoLayers: UploadedLogoLayer[] | null,
  ox = 0,
  oy = 0,
  bwOverride?: number,
  bhOverride?: number,
): void {
  const bw = bwOverride ?? Math.max(46, Math.min(180, opts.widthMm));
  const bh = bhOverride ?? Math.max(38, Math.min(180, opts.heightMm));
  const hh = bh * 0.5;
  const scaleMult = (opts.motifScalePct ?? 100) / 100;

  if (effFrame !== "none") {
    const outline = buildFramePolygon(effFrame, ox, oy, bw, bh);
    buckets[1].paths.push(generateTatamiPolygonPath(outline, 40, 0.48, 2.3));
    const merrowW = opts.includeMerrowBorder ? 3.1 : 1.85;
    buckets[0].paths.push(generateSatinPath([...outline, outline[0]], merrowW, 0.36, 0.08, "edge_walk"));
  }

  drawDecorAccents(buckets, effDecor, { x: ox, y: oy }, bw, bh);

  const hasText = opts.primaryText.trim().length > 0;
  const hasSub = opts.secondaryText.trim().length > 0;
  const isArc = opts.textCurve === "arc";

  if (isArc && (hasText || hasSub)) {
    const arcR = Math.min(bw, bh) * 0.34;
    if (hasText) {
      addCurvedArcTextSatin(buckets, opts.primaryText, { x: ox, y: oy }, arcR, true, Math.min(10.5, bh * 0.14), 3, 0.14);
    }
    if (hasSub) {
      addCurvedArcTextSatin(buckets, opts.secondaryText, { x: ox, y: oy }, arcR, false, Math.min(8.2, bh * 0.11), 0, 0.14);
    }
    const baseMotifScale = effFrame === "none" ? Math.min(bw, bh) * 0.44 : Math.min(bw, bh) * 0.38;
    drawCenterArt(buckets, effMotif, logoLayers, { x: ox, y: oy }, baseMotifScale * scaleMult);
    return;
  }

  const motifY = hasText ? (effMotif === "none" ? oy : oy + hh * 0.32) : oy;
  const baseScale = !hasText && !hasSub && effFrame === "none"
    ? Math.min(bw, bh) * 0.82
    : hasText
      ? Math.min(bw, bh) * 0.36
      : Math.min(bw, bh) * 0.56;

  drawCenterArt(buckets, effMotif, logoLayers, { x: ox, y: motifY }, baseScale * scaleMult);

  if (hasText) {
    const ty = effMotif === "none" ? oy + (hasSub ? hh * 0.12 : 0) : oy - (hasSub ? hh * 0.10 : hh * 0.24);
    addVectorTextSatin(
      buckets,
      opts.primaryText,
      { x: ox, y: ty },
      bw * 0.72,
      Math.min(12.5, bh * 0.16),
      3,
      0.15,
    );
  }
  if (hasSub) {
    addVectorTextSatin(
      buckets,
      opts.secondaryText,
      { x: ox, y: oy - hh * 0.44 },
      bw * 0.58,
      Math.min(7.8, bh * 0.11),
      0,
      0.14,
    );
  }
}

function buildMensEthnicLayout(
  buckets: ColorBucket[],
  opts: CommercialProductOptions,
  tpl: CommercialTemplateSpec,
  effFrame: FrameShapeKind,
  effMotif: MotifArtKind | "none" | "uploaded_logo",
  effDecor: DecorAccentKind,
  logoLayers: UploadedLogoLayer[] | null,
): void {
  const variant = tpl.layoutVariant ?? "crest";
  const scaleMult = (opts.motifScalePct ?? 100) / 100;

  if (variant === "placket" && opts.customFrame === undefined) {
    const pw = Math.min(60, Math.max(32, opts.widthMm * 0.65));
    const ph = Math.min(230, Math.max(120, opts.heightMm));
    const hw = pw * 0.5;
    const hh = ph * 0.5;
    const framePoly = [
      { x: -hw, y: hh },
      { x: hw, y: hh },
      { x: hw, y: -hh + 14 },
      { x: 0, y: -hh },
      { x: -hw, y: -hh + 14 },
    ];
    buckets[1].paths.push(generateTatamiPolygonPath(framePoly, 45, 0.48, 2.3));
    buckets[0].paths.push(generateSatinPath([...framePoly, framePoly[0]], 2.3, 0.38, 0.08, "edge_walk"));

    for (let k = 0; k < 5; k++) {
      const yy = hh - 22 - k * ((ph - 48) / 4);
      drawCenterArt(buckets, effMotif, logoLayers, { x: 0, y: yy }, Math.min(24, pw * 0.56) * scaleMult);
    }
    drawDecorAccents(buckets, effDecor, { x: 0, y: 0 }, pw, ph * 0.88);
    if (opts.primaryText.trim()) {
      addVectorTextSatin(buckets, opts.primaryText.slice(0, 5), { x: 0, y: -hh + 22 }, pw * 0.72, 8.2, 3, 0.15);
    }
    return;
  }

  if (variant === "collar" || variant === "cuff") {
    buildRepeatBorder(
      buckets,
      { ...opts, widthMm: Math.max(160, opts.widthMm), heightMm: Math.max(40, opts.heightMm) },
      tpl,
      effMotif,
      effDecor,
      logoLayers,
    );
    return;
  }

  if (variant === "scatter_multi") {
    const cols = 4;
    const rows = 2;
    const stepX = Math.max(42, opts.widthMm) + 12;
    const stepY = Math.max(42, opts.heightMm) + 12;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        buildFramedBadgeOrCrest(
          buckets,
          { ...opts, primaryText: "", secondaryText: "" },
          tpl,
          effFrame,
          effMotif,
          effDecor,
          logoLayers,
          -((cols - 1) * stepX) * 0.5 + c * stepX,
          ((rows - 1) * stepY) * 0.5 - r * stepY,
          opts.widthMm,
          opts.heightMm,
        );
      }
    }
    return;
  }

  buildFramedBadgeOrCrest(buckets, opts, tpl, effFrame, effMotif, effDecor, logoLayers);
}

function buildKidsKeepsakeLayout(
  buckets: ColorBucket[],
  opts: CommercialProductOptions,
  effFrame: FrameShapeKind,
  effMotif: MotifArtKind | "none" | "uploaded_logo",
  effDecor: DecorAccentKind,
  logoLayers: UploadedLogoLayer[] | null,
): void {
  const rad = Math.max(46, Math.min(95, opts.widthMm * 0.5));
  const scaleMult = (opts.motifScalePct ?? 100) / 100;
  if (effFrame !== "none") {
    const framePoly = buildFramePolygon(effFrame, 0, 0, rad * 2, rad * 2);
    buckets[0].paths.push(generateSatinPath([...framePoly, framePoly[0]], 2.7, 0.38, 0.08, "edge_walk"));
  }

  for (const sgn of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI * 0.5 + sgn * (0.34 + k * 0.24);
      addLeafShape(buckets, { x: (rad - 6) * Math.cos(a), y: (rad - 6) * Math.sin(a) }, (a * 180) / Math.PI + sgn * 72, 10, 4.0, 1, false);
    }
  }
  drawDecorAccents(buckets, effDecor, { x: 0, y: 0 }, rad * 1.85, rad * 1.85);
  drawCenterArt(buckets, effMotif, logoLayers, { x: 0, y: rad * 0.42 }, rad * 0.44 * scaleMult);

  if (opts.textCurve === "arc") {
    if (opts.primaryText.trim()) addCurvedArcTextSatin(buckets, opts.primaryText, { x: 0, y: 0 }, rad * 0.72, false, 12.5, 2, 0.15);
    if (opts.secondaryText.trim()) addCurvedArcTextSatin(buckets, opts.secondaryText, { x: 0, y: 0 }, rad * 0.54, false, 8.2, 1, 0.14);
  } else {
    if (opts.primaryText.trim()) addVectorTextSatin(buckets, opts.primaryText, { x: 0, y: 0 }, rad * 1.42, 15.5, 2, 0.15);
    if (opts.secondaryText.trim()) addVectorTextSatin(buckets, opts.secondaryText, { x: 0, y: -22 }, rad * 1.25, 9.0, 1, 0.14);
  }
}

function buildHomeOrAddonLayout(
  buckets: ColorBucket[],
  opts: CommercialProductOptions,
  tpl: CommercialTemplateSpec,
  effFrame: FrameShapeKind,
  effMotif: MotifArtKind | "none" | "uploaded_logo",
  effDecor: DecorAccentKind,
  logoLayers: UploadedLogoLayer[] | null,
): void {
  const v = tpl.layoutVariant ?? "crest";
  const scaleMult = (opts.motifScalePct ?? 100) / 100;

  if (v === "mandala") {
    const rad = Math.max(60, Math.min(115, opts.widthMm * 0.48));
    addPetalFlower(buckets, { x: 0, y: 0 }, 12, 8, rad * 0.36, 7.5, 2, 0);
    addPetalFlower(buckets, { x: 0, y: 0 }, 12, rad * 0.38, rad * 0.72, 9.0, 0, 1);
    drawCenterArt(buckets, effMotif, logoLayers, { x: 0, y: 0 }, rad * 0.42 * scaleMult);

    if (effFrame !== "none" || opts.customFrame === undefined) {
      const outerRing = buildFramePolygon(effFrame === "none" ? "circle_seal" : effFrame, 0, 0, rad * 1.76, rad * 1.76);
      buckets[0].paths.push(generateSatinPath([...outerRing, outerRing[0]], 3.0, 0.38, 0.08, "edge_walk"));
    }

    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      addLeafShape(buckets, { x: rad * 0.76 * Math.cos(a), y: rad * 0.76 * Math.sin(a) }, (a * 180) / Math.PI, rad * 0.22, 6.4, 3, true);
    }
    drawDecorAccents(buckets, effDecor, { x: 0, y: 0 }, rad * 1.7, rad * 1.7);
    return;
  }

  if (v === "l_corner") {
    const s = Math.max(70, Math.min(150, opts.widthMm));
    const hs = s * 0.44;
    buckets[0].paths.push(generateSatinPath([{ x: -hs, y: -hs }, { x: hs, y: -hs }], 2.4, 0.38, 0.08, "edge_walk"));
    buckets[0].paths.push(generateSatinPath([{ x: -hs, y: -hs }, { x: -hs, y: hs }], 2.4, 0.38, 0.08, "edge_walk"));
    drawCenterArt(buckets, effMotif, logoLayers, { x: -hs * 0.25, y: -hs * 0.25 }, hs * 0.85 * scaleMult);
    addPetalFlower(buckets, { x: hs * 0.45, y: -hs * 0.65 }, 6, 1.8, 6.0, 2.2, 2, 0);
    addPetalFlower(buckets, { x: -hs * 0.65, y: hs * 0.45 }, 6, 1.8, 6.0, 2.2, 2, 0);
    drawDecorAccents(buckets, effDecor, { x: 0, y: 0 }, s * 0.85, s * 0.85);
    if (opts.primaryText.trim()) {
      addVectorTextSatin(buckets, opts.primaryText, { x: hs * 0.25, y: hs * 0.15 }, hs * 0.9, 10, 1, 0.14);
    }
    return;
  }

  if (v === "scatter_multi") {
    const cols = 3;
    const rows = 2;
    const stepX = Math.max(42, opts.widthMm) + 12;
    const stepY = Math.max(42, opts.heightMm) + 12;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ox = -((cols - 1) * stepX) * 0.5 + c * stepX;
        const oy = ((rows - 1) * stepY) * 0.5 - r * stepY;
        if (effFrame !== "none") {
          buildFramedBadgeOrCrest(
            buckets,
            { ...opts, primaryText: "", secondaryText: "" },
            tpl,
            effFrame,
            effMotif,
            effDecor,
            logoLayers,
            ox,
            oy,
            opts.widthMm,
            opts.heightMm,
          );
        } else {
          drawCenterArt(buckets, effMotif, logoLayers, { x: ox, y: oy }, Math.min(opts.widthMm, opts.heightMm) * 0.72 * scaleMult);
          drawDecorAccents(buckets, effDecor, { x: ox, y: oy }, opts.widthMm, opts.heightMm);
        }
      }
    }
    return;
  }

  if (v === "tote") {
    const s = Math.max(90, Math.min(180, opts.widthMm));
    if (effFrame !== "none") {
      const outline = buildFramePolygon(effFrame, 0, 0, s, opts.heightMm);
      buckets[0].paths.push(generateSatinPath([...outline, outline[0]], 2.6, 0.36, 0.08, "edge_walk"));
    }
    drawDecorAccents(buckets, effDecor, { x: 0, y: 0 }, s, opts.heightMm);
    drawCenterArt(buckets, effMotif, logoLayers, { x: 0, y: s * 0.12 }, s * 0.58 * scaleMult);
    addLeafShape(buckets, { x: -s * 0.16, y: -s * 0.08 }, 140, s * 0.26, s * 0.10, 1, true);
    addLeafShape(buckets, { x: s * 0.16, y: -s * 0.08 }, 40, s * 0.26, s * 0.10, 1, true);
    if (opts.primaryText.trim()) {
      addVectorTextSatin(buckets, opts.primaryText, { x: 0, y: -s * 0.28 }, s * 0.78, 16, 2, 0.15);
    }
    return;
  }

  buildFramedBadgeOrCrest(buckets, opts, tpl, effFrame, effMotif, effDecor, logoLayers);
}

export async function generateCommercialProductEmbroidery(
  opts: CommercialProductOptions,
): Promise<EmbroideryDesign> {
  const tpl = findCommercialTemplate(opts.subStyle, opts.category);
  const effFrame: FrameShapeKind = opts.customFrame ?? tpl.frame;
  const effMotif: MotifArtKind | "none" | "uploaded_logo" = opts.customMotif ?? tpl.motif;
  const effDecor: DecorAccentKind = opts.customDecor ?? "none";

  let logoLayers: UploadedLogoLayer[] | null = null;
  if (effMotif === "uploaded_logo" && opts.uploadedLogoImage) {
    const hasTxt = opts.primaryText.trim().length > 0;
    const baseLogoSpan = Math.min(opts.widthMm, opts.heightMm) * (effFrame === "none" && !hasTxt ? 0.80 : hasTxt ? 0.42 : 0.62);
    logoLayers = await digitizeUploadedLogoLayers(opts.uploadedLogoImage, baseLogoSpan * ((opts.motifScalePct ?? 100) / 100));
  }

  const buckets: ColorBucket[] = [
    { colorIndex: 0, name: "Zari Gold / Primary Trim", hex: opts.colors[0], paths: [] },
    { colorIndex: 1, name: "Base Fill / Royal Contrast", hex: opts.colors[1], paths: [] },
    { colorIndex: 2, name: "Floral / Crest Accent", hex: opts.colors[2], paths: [] },
    { colorIndex: 3, name: "Foliage / Crisp Lettering", hex: opts.colors[3], paths: [] },
  ];

  if (logoLayers) {
    logoLayers.forEach((l, li) => {
      buckets.push({ colorIndex: 4 + li, name: l.name, hex: l.hex, paths: [] });
    });
  }

  let labelSuffix = tpl.id.slice(0, 10);
  let batchTotalCount = 1;

  if (opts.category === "repeat_border" && opts.customFrame === undefined) {
    buildRepeatBorder(buckets, opts, tpl, effMotif, effDecor, logoLayers);
  } else if (opts.category === "mens_ethnic" && opts.customFrame === undefined) {
    buildMensEthnicLayout(buckets, opts, tpl, effFrame, effMotif, effDecor, logoLayers);
  } else if (opts.category === "corporate_badge") {
    const gridMap: Record<BatchGridPreset, [number, number]> = {
      "1x1": [1, 1],
      "2x2": [2, 2],
      "3x2": [3, 2],
      "3x3": [3, 3],
      "4x3": [4, 3],
      "5x3": [5, 3],
      "4x4": [4, 4],
    };
    const [cols, rows] = gridMap[opts.batchGrid] ?? [1, 1];
    batchTotalCount = cols * rows;
    const gapMm = 10.0;
    const stepX = Math.max(46, Math.min(130, opts.widthMm)) + gapMm;
    const stepY = Math.max(36, Math.min(130, opts.heightMm)) + gapMm;
    const x0 = -((cols - 1) * stepX) * 0.5;
    const y0 = ((rows - 1) * stepY) * 0.5;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        buildFramedBadgeOrCrest(buckets, opts, tpl, effFrame, effMotif, effDecor, logoLayers, x0 + c * stepX, y0 - r * stepY);
      }
    }
    labelSuffix = `${tpl.id.slice(0, 8)}_${cols}x${rows}`;
  } else if (opts.category === "kids_keepsake" && opts.customFrame === undefined) {
    buildKidsKeepsakeLayout(buckets, opts, effFrame, effMotif, effDecor, logoLayers);
  } else if (opts.customFrame !== undefined) {
    buildFramedBadgeOrCrest(buckets, opts, tpl, effFrame, effMotif, effDecor, logoLayers);
  } else {
    buildHomeOrAddonLayout(buckets, opts, tpl, effFrame, effMotif, effDecor, logoLayers);
  }

  const nonEmpty = buckets
    .map((b) => ({ ...b, paths: b.paths.filter((p) => p.length >= 2) }))
    .filter((b) => b.paths.length > 0);
  if (nonEmpty.length === 0) {
    throw new Error("Generated commercial product contains no stitches.");
  }

  const colors: UnifiedThreadColor[] = nonEmpty.map((b, idx) => ({
    index: idx,
    hex: b.hex,
    name: b.name,
    brand: "Commercial Studio",
    catalogNumber: "",
    source: "embedded",
  }));

  const commands: RawCommandInput[] = [];
  let curPos: Pt = { x: 0, y: 0 };
  let hasStarted = false;

  for (let bIdx = 0; bIdx < nonEmpty.length; bIdx++) {
    const bucket = nonEmpty[bIdx];
    if (bIdx > 0) {
      commands.push({ x: curPos.x, y: curPos.y, type: "color_change", colorIndex: bIdx - 1 });
    }
    const ordered: Pt[][] = [];
    const remaining = [...bucket.paths];
    let probe = curPos;
    while (remaining.length > 0) {
      let bestI = 0;
      let bestD = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = distPt(probe, remaining[i][0]);
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      }
      const nextP = remaining.splice(bestI, 1)[0];
      ordered.push(nextP);
      probe = nextP[nextP.length - 1];
    }

    const res = appendObjectPathsToCommands(commands, ordered, bIdx, curPos, hasStarted, 2.2);
    curPos = res.curPos;
    hasStarted = res.hasStarted;
  }

  commands.push({ x: curPos.x, y: curPos.y, type: "end", colorIndex: Math.max(0, nonEmpty.length - 1) });

  const baseName =
    (opts.primaryText || opts.category).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 12) || "Studio";

  const raw: RawParsedEmbroidery = {
    format: "DST",
    label: `${baseName}_${labelSuffix}`.slice(0, 16),
    commands,
    colors,
    hasEmbeddedColors: true,
    warnings: [],
    formatDetails: {
      Source: "Business Product Studio",
      Category: opts.category,
      Template: tpl.name,
      BatchPieces: batchTotalCount,
    },
  };

  return normalizeEmbroideryDesignAsync(raw, `${baseName}_${labelSuffix}.dst`, commands.length * 3 + 512, "structure");
}
