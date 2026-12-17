import type {
  EmbroideryDesign,
  RawCommandInput,
  RawParsedEmbroidery,
  UnifiedThreadColor,
} from "../core/EmbroideryDesign";
import { normalizeEmbroideryDesignAsync } from "../core/StitchNormalizer";
import { buildBlousePartPaletteSpecs, drawLibraryBlousePart } from "./BlousePartsLibrary";
import {
  addTextDecorAccents,
  buildExtendedPaletteSpecs,
  drawLibraryDecor,
  drawLibraryFrame,
  drawLibrarySymbol,
  type CanvasPaletteGroup,
  type TextDecorMode,
} from "./CanvasElementLibrary";
import {
  DECOR_ACCENT_OPTIONS,
  FRAME_SHAPE_OPTIONS,
  MOTIF_ART_OPTIONS,
  type CommercialTemplateSpec,
  type DecorAccentKind,
  type FrameShapeKind,
  type MotifArtKind,
} from "./CommercialCatalog";
import {
  addCurvedArcTextSatin,
  addVectorTextSatin,
  buildFramePolygon,
  digitizeUploadedLogoLayers,
  drawDecorAccents,
  drawMotifEmblem,
  type ColorBucket,
  type CommercialProductOptions,
  type UploadedLogoLayer,
} from "./CommercialProductsGenerator";
import {
  appendObjectPathsToCommands,
  distPt,
  generateSatinPath,
  generateTatamiPolygonPath,
  type Pt,
} from "./StitchPrimitives";

export type CanvasElementKind = "frame" | "motif" | "decor" | "text" | "uploaded_logo" | "blouse_piece";
export type CanvasTextCurveMode = "straight" | "top_arc" | "bottom_arc";

export interface CanvasElement {
  id: string;
  label: string;
  kind: CanvasElementKind;
  subId: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  text?: string;
  curveMode?: CanvasTextCurveMode;
  textDecor?: TextDecorMode;
  filled?: boolean;
  colors: [string, string, string, string];
  uploadedLogoLayers?: UploadedLogoLayer[];
}

export interface CanvasShapePaletteItem {
  kind: CanvasElementKind;
  subId: string;
  label: string;
  group: CanvasPaletteGroup;
  defaultW: number;
  defaultH: number;
  defaultText?: string;
  defaultCurve?: CanvasTextCurveMode;
  textDecor?: TextDecorMode;
  defaultColors: [string, string, string, string];
}

export interface CompiledColorLayer {
  hex: string;
  paths: Pt[][];
}

let CACHED_PALETTE_ITEMS: CanvasShapePaletteItem[] | null = null;

export function buildAllShapePaletteItems(): CanvasShapePaletteItem[] {
  if (CACHED_PALETTE_ITEMS) return CACHED_PALETTE_ITEMS;
  const items: CanvasShapePaletteItem[] = [];

  // 1. Standalone Symbols & Logos (34 motifs)
  for (const m of MOTIF_ART_OPTIONS) {
    if (m.id === "none" || m.id === "uploaded_logo") continue;
    items.push({
      kind: "motif",
      subId: m.id,
      label: m.label,
      group: "symbols",
      defaultW: 48,
      defaultH: 48,
      defaultColors: ["#E5B828", "#1B2A52", "#E11D48", "#10B981"],
    });
  }

  // 2. Outer Frames & Patches (excluding "none")
  for (const f of FRAME_SHAPE_OPTIONS) {
    if (f.id === "none") continue;
    items.push({
      kind: "frame",
      subId: f.id,
      label: f.label,
      group: "frames",
      defaultW: f.id === "rectangle_tag" || f.id === "wing_emblem" ? 96 : 82,
      defaultH: f.id === "rectangle_tag" || f.id === "wing_emblem" ? 50 : 84,
      defaultColors: ["#D4A017", "#1B2A52", "#D81B60", "#FAF4E8"],
    });
  }

  // 3. Decorative Borders & Florals (6 accents)
  for (const d of DECOR_ACCENT_OPTIONS) {
    if (d.id === "none") continue;
    items.push({
      kind: "decor",
      subId: d.id,
      label: d.label,
      group: "decor",
      defaultW: 78,
      defaultH: 78,
      defaultColors: ["#D4A017", "#1B2A52", "#EC4899", "#15803D"],
    });
  }

  // 4. Quick Text Elements
  items.push(
    {
      kind: "text",
      subId: "straight_text",
      label: "Straight Satin Text",
      group: "text",
      defaultW: 76,
      defaultH: 15,
      defaultText: "SAISILK",
      defaultCurve: "straight",
      defaultColors: ["#E5B828", "#1B2A52", "#E11D48", "#FAF4E8"],
    },
    {
      kind: "text",
      subId: "top_arc_text",
      label: "Top Curved Arc Text",
      group: "text",
      defaultW: 76,
      defaultH: 12,
      defaultText: "ROYAL STUDIO",
      defaultCurve: "top_arc",
      defaultColors: ["#FAF4E8", "#1B2A52", "#E11D48", "#D4A017"],
    },
    {
      kind: "text",
      subId: "bottom_arc_text",
      label: "Bottom Curved Arc Text",
      group: "text",
      defaultW: 76,
      defaultH: 11,
      defaultText: "EST 2026",
      defaultCurve: "bottom_arc",
      defaultColors: ["#D4A017", "#1B2A52", "#E11D48", "#FAF4E8"],
    },
  );

  // Append 210 Symbols + 208 Frames + 216 Decor + 220 Text = 854 extended shapes
  for (const ext of buildExtendedPaletteSpecs()) {
    items.push(ext);
  }

  // Append 220 Blouse Back + 216 Blouse Front + 216 L Sleeve + 216 R Sleeve = 868 blouse part designs
  for (const bp of buildBlousePartPaletteSpecs()) {
    items.push(bp);
  }

  CACHED_PALETTE_ITEMS = items;
  return items;
}

export function mirrorCanvasElementsForRightSleeve(leftElements: CanvasElement[]): CanvasElement[] {
  return leftElements.map((el, idx) => ({
    ...el,
    id: `sr_${Date.now().toString(36)}_${idx}`,
    subId: el.subId.startsWith("bl_sleft:") ? el.subId.replace("bl_sleft:", "bl_sright:") : el.subId,
    label: el.label.replace(/^L-Sleeve /, "R-Sleeve "),
    xMm: Number((-el.xMm).toFixed(1)),
    rotationDeg: -el.rotationDeg,
    colors: [...el.colors] as [string, string, string, string],
  }));
}

/**
 * Generates local (0, 0)-centered stitch paths grouped by color for a single CanvasElement.
 */
export function generateLocalElementLayers(elem: CanvasElement): CompiledColorLayer[] {
  const buckets: ColorBucket[] = [
    { colorIndex: 0, name: "Primary", hex: elem.colors[0], paths: [] },
    { colorIndex: 1, name: "Backing Fill", hex: elem.colors[1], paths: [] },
    { colorIndex: 2, name: "Accent", hex: elem.colors[2], paths: [] },
    { colorIndex: 3, name: "Leaf / Highlight", hex: elem.colors[3], paths: [] },
  ];

  const bw = Math.max(12, elem.widthMm);
  const bh = Math.max(8, elem.heightMm);

  if (elem.kind === "frame") {
    if (!drawLibraryFrame(buckets, elem.subId, bw, bh, elem.filled)) {
      const frameKind = elem.subId as FrameShapeKind;
      if (frameKind !== "none") {
        const outline = buildFramePolygon(frameKind, 0, 0, bw, bh);
        if (elem.filled !== false) {
          buckets[1].paths.push(generateTatamiPolygonPath(outline, 40, 0.48, 2.3));
        }
        buckets[0].paths.push(generateSatinPath([...outline, outline[0]], 2.8, 0.36, 0.08, "edge_walk"));
      }
    }
  } else if (elem.kind === "motif") {
    if (!drawLibrarySymbol(buckets, elem.subId, Math.min(bw, bh))) {
      drawMotifEmblem(buckets, elem.subId as MotifArtKind, { x: 0, y: 0 }, Math.min(bw, bh), 0, 2, 3);
    }
  } else if (elem.kind === "decor") {
    if (!drawLibraryDecor(buckets, elem.subId, bw, bh)) {
      drawDecorAccents(buckets, elem.subId as DecorAccentKind, { x: 0, y: 0 }, bw, bh);
    }
  } else if (elem.kind === "text") {
    const txt = (elem.text ?? "SAISILK").trim() || "TEXT";
    if (elem.curveMode === "top_arc") {
      addCurvedArcTextSatin(buckets, txt, { x: 0, y: 0 }, Math.max(16, bw * 0.42), true, bh, 0, 0.15);
    } else if (elem.curveMode === "bottom_arc") {
      addCurvedArcTextSatin(buckets, txt, { x: 0, y: 0 }, Math.max(16, bw * 0.42), false, bh, 0, 0.15);
    } else {
      addVectorTextSatin(buckets, txt, { x: 0, y: 0 }, bw, bh, 0, 0.15);
    }
    addTextDecorAccents(buckets, elem.textDecor, bw, bh);
  } else if (elem.kind === "blouse_piece") {
    drawLibraryBlousePart(buckets, elem.subId, bw, bh);
  } else if (elem.kind === "uploaded_logo" && elem.uploadedLogoLayers) {
    // Preserve uploaded logo colors directly in natural center alignment
    const logoOut: CompiledColorLayer[] = [];
    const curSpan = Math.max(20, Math.min(bw, bh));
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const l of elem.uploadedLogoLayers) {
      for (const path of l.paths) {
        for (const p of path) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
      }
    }
    const rawSpan = Math.max(4, maxX - minX, maxY - minY);
    const scale = curSpan / rawSpan;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;

    for (const l of elem.uploadedLogoLayers) {
      const scaled = l.paths
        .filter((p) => p.length >= 2)
        .map((p) => p.map((pt) => ({ x: (pt.x - cx) * scale, y: (pt.y - cy) * scale })));
      if (scaled.length > 0) {
        logoOut.push({ hex: l.hex, paths: scaled });
      }
    }
    return logoOut;
  }

  return buckets
    .map((b) => ({ hex: b.hex, paths: b.paths.filter((p) => p.length >= 2) }))
    .filter((b) => b.paths.length > 0);
}

/**
 * Renders a crisp visual thumbnail PNG data URL showing the EXACT embroidered shape.
 */
export function renderShapeThumbnailDataUrl(item: CanvasShapePaletteItem, pxSize = 72): string {
  if (typeof document === "undefined") return "";
  const cvs = document.createElement("canvas");
  cvs.width = pxSize;
  cvs.height = pxSize;
  const ctx = cvs.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#121620";
  ctx.fillRect(0, 0, pxSize, pxSize);

  const previewElem: CanvasElement = {
    id: `thumb_${item.subId}`,
    label: item.label,
    kind: item.kind,
    subId: item.subId,
    xMm: 0,
    yMm: 0,
    widthMm: item.defaultW,
    heightMm: item.defaultH,
    rotationDeg: 0,
    text: item.defaultText,
    curveMode: item.defaultCurve,
    textDecor: item.textDecor,
    filled: item.kind === "frame",
    colors: item.defaultColors,
  };

  const layers = generateLocalElementLayers(previewElem);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const layer of layers) {
    for (const path of layer.paths) {
      for (const p of path) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }
  if (!Number.isFinite(minX)) return cvs.toDataURL();

  const spanX = Math.max(8, maxX - minX);
  const spanY = Math.max(8, maxY - minY);
  const scale = (pxSize - 14) / Math.max(spanX, spanY);
  const ox = pxSize * 0.5 - ((minX + maxX) * 0.5) * scale;
  const oy = pxSize * 0.5 + ((minY + maxY) * 0.5) * scale;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1.2, 0.36 * scale);

  for (const layer of layers) {
    ctx.strokeStyle = layer.hex;
    ctx.beginPath();
    for (const path of layer.paths) {
      ctx.moveTo(ox + path[0].x * scale, oy - path[0].y * scale);
      for (let i = 1; i < path.length; i++) {
        ctx.lineTo(ox + path[i].x * scale, oy - path[i].y * scale);
      }
    }
    ctx.stroke();
  }

  return cvs.toDataURL();
}

export async function createUploadedLogoCanvasElement(
  imgData: ImageData,
  label: string,
  xMm = 0,
  yMm = 0,
  spanMm = 54,
): Promise<CanvasElement> {
  const logoLayers = await digitizeUploadedLogoLayers(imgData, spanMm);
  return {
    id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label,
    kind: "uploaded_logo",
    subId: "uploaded_logo",
    xMm,
    yMm,
    widthMm: spanMm,
    heightMm: spanMm,
    rotationDeg: 0,
    colors: [
      logoLayers[0]?.hex ?? "#EAB308",
      logoLayers[1]?.hex ?? "#1B2A52",
      logoLayers[2]?.hex ?? "#E11D48",
      logoLayers[3]?.hex ?? "#FAF4E8",
    ],
    uploadedLogoLayers: logoLayers,
  };
}

/**
 * Decomposes any pre-built CommercialTemplateSpec into editable independent
 * CanvasElements (Frame, Motif Symbol, Decor, Primary Text, Subtitle).
 */
export function templateToCanvasElements(
  tpl: CommercialTemplateSpec,
  opts?: Partial<CommercialProductOptions>,
): CanvasElement[] {
  const elements: CanvasElement[] = [];
  const colors = (opts?.colors ?? tpl.colors) as [string, string, string, string];
  const w = opts?.widthMm ?? tpl.defW;
  const h = opts?.heightMm ?? tpl.defH;
  const prim = opts?.primaryText ?? tpl.defText;
  const sub = opts?.secondaryText ?? tpl.defSub;
  const frame = opts?.customFrame ?? tpl.frame;
  const motif = opts?.customMotif ?? tpl.motif;
  const decor = opts?.customDecor ?? "none";

  const makeId = (tag: string) => `tpl_${tag}_${Math.random().toString(36).slice(2, 7)}`;

  if (frame !== "none") {
    elements.push({
      id: makeId("frame"),
      label: `${tpl.name} Frame`,
      kind: "frame",
      subId: frame,
      xMm: 0,
      yMm: 0,
      widthMm: w,
      heightMm: h,
      rotationDeg: 0,
      filled: tpl.category !== "kids_keepsake",
      colors,
    });
  }

  if (decor !== "none") {
    elements.push({
      id: makeId("decor"),
      label: "Corner / Side Decor",
      kind: "decor",
      subId: decor,
      xMm: 0,
      yMm: 0,
      widthMm: w,
      heightMm: h,
      rotationDeg: 0,
      colors,
    });
  }

  const hasText = prim.trim().length > 0;
  if (motif !== "none" && motif !== "uploaded_logo") {
    const mScale = hasText ? Math.min(w, h) * 0.42 : Math.min(w, h) * 0.65;
    elements.push({
      id: makeId("motif"),
      label: tpl.name,
      kind: "motif",
      subId: motif,
      xMm: 0,
      yMm: hasText ? h * 0.16 : 0,
      widthMm: mScale,
      heightMm: mScale,
      rotationDeg: 0,
      colors,
    });
  }

  if (hasText) {
    elements.push({
      id: makeId("text1"),
      label: prim,
      kind: "text",
      subId: "straight_text",
      xMm: 0,
      yMm: sub.trim() ? -h * 0.10 : -h * 0.22,
      widthMm: w * 0.72,
      heightMm: Math.min(13, h * 0.16),
      rotationDeg: 0,
      text: prim,
      curveMode: opts?.textCurve === "arc" ? "top_arc" : "straight",
      colors: [colors[3], colors[1], colors[2], colors[0]],
    });
  }

  if (sub.trim()) {
    elements.push({
      id: makeId("text2"),
      label: sub,
      kind: "text",
      subId: "sub_text",
      xMm: 0,
      yMm: -h * 0.32,
      widthMm: w * 0.56,
      heightMm: Math.min(8.5, h * 0.11),
      rotationDeg: 0,
      text: sub,
      curveMode: opts?.textCurve === "arc" ? "bottom_arc" : "straight",
      colors: [colors[0], colors[1], colors[2], colors[3]],
    });
  }

  return elements;
}

/**
 * Compiles arbitrary dragged/positioned/rotated CanvasElements into a real multi-stop Tajima DST / Unified design.
 */
export async function compileCanvasToEmbroidery(
  elements: CanvasElement[],
  designName = "Custom_Canvas_Design",
): Promise<EmbroideryDesign> {
  if (elements.length === 0) {
    throw new Error("Canvas is empty. Drag or click any shape, frame, or text to add stitches.");
  }

  // Merge sequential color runs cleanly while preserving Z-stacking order across overlapping layers
  const colorStops: Array<{ hex: string; paths: Pt[][] }> = [];

  for (const el of elements) {
    const layers = generateLocalElementLayers(el);
    const rad = ((el.rotationDeg || 0) * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);

    const transformPt = (p: Pt): Pt => ({
      x: p.x * cosR - p.y * sinR + el.xMm,
      y: p.x * sinR + p.y * cosR + el.yMm,
    });

    for (const layer of layers) {
      if (layer.paths.length === 0) continue;
      const transformed = layer.paths
        .filter((p) => p.length >= 2)
        .map((p) => p.map(transformPt));
      if (transformed.length === 0) continue;

      const normHex = layer.hex.toUpperCase();
      const last = colorStops[colorStops.length - 1];
      if (last && last.hex === normHex) {
        last.paths.push(...transformed);
      } else {
        colorStops.push({ hex: normHex, paths: transformed });
      }
    }
  }

  if (colorStops.length === 0) {
    throw new Error("No stitchable shapes found on the canvas.");
  }

  const colors: UnifiedThreadColor[] = colorStops.map((s, idx) => ({
    index: idx,
    hex: s.hex,
    name: `Canvas Stop ${idx + 1}`,
    brand: "Canvas Studio",
    catalogNumber: "",
    source: "embedded",
  }));

  const commands: RawCommandInput[] = [];
  let curPos: Pt = { x: 0, y: 0 };
  let hasStarted = false;

  for (let sIdx = 0; sIdx < colorStops.length; sIdx++) {
    const stop = colorStops[sIdx];
    if (sIdx > 0) {
      commands.push({ x: curPos.x, y: curPos.y, type: "color_change", colorIndex: sIdx - 1 });
    }

    const remaining = [...stop.paths];
    const ordered: Pt[][] = [];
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

    const res = appendObjectPathsToCommands(commands, ordered, sIdx, curPos, hasStarted, 2.2);
    curPos = res.curPos;
    hasStarted = res.hasStarted;
  }

  commands.push({ x: curPos.x, y: curPos.y, type: "end", colorIndex: Math.max(0, colorStops.length - 1) });

  const cleanName = designName.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 14) || "Canvas_Custom";
  const raw: RawParsedEmbroidery = {
    format: "DST",
    label: cleanName,
    commands,
    colors,
    hasEmbeddedColors: true,
    warnings: [],
    formatDetails: {
      Source: "Freeform Drag-and-Drop Canvas Studio",
      Elements: elements.length,
      "Color Stops": colors.length,
    },
  };

  return normalizeEmbroideryDesignAsync(raw, `${cleanName}.dst`, commands.length * 3 + 512, "structure");
}
