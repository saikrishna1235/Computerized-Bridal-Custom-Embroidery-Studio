/**
 * Unified Internal Embroidery Data Structure
 * ==========================================
 *
 * All seven format parsers (DST, PES, JEF, SEW, EXP, VP3, XXX) output a
 * RawParsedEmbroidery structure which StitchNormalizer converts into this
 * canonical EmbroideryDesign representation consumed by the 3D TrueView renderer,
 * timeline playback, info inspector, and JSON exporter.
 */

export type EmbroideryFormat = "DST" | "PES" | "JEF" | "SEW" | "EXP" | "VP3" | "XXX";

export type UnifiedStitchType = "normal" | "jump" | "trim" | "color_change" | "end";

export type EstimatedStitchKind = "running" | "tatami" | "satin";

export interface UnifiedStitch {
  index: number;
  x: number; // mm, centered around (0, 0), +X right
  y: number; // mm, centered around (0, 0), +Y up
  x0: number; // previous mm X
  y0: number; // previous mm Y
  dx: number; // delta X in mm
  dy: number; // delta Y in mm
  lengthMm: number;
  type: UnifiedStitchType;
  colorIndex: number;
}

export interface UnifiedThreadColor {
  index: number;
  hex: string;
  name: string;
  brand: string;
  catalogNumber: string;
  source: "embedded" | "palette-table" | "default-fallback";
}

export interface UnifiedColorBlock {
  index: number;
  startIndex: number;
  endIndex: number;
  normalCount: number;
  jumpCount: number;
  trimCount: number;
}

export interface DesignBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface UnifiedMetadata {
  fileName: string;
  fileSizeBytes: number;
  detectedBy: "magic" | "structure" | "extension";
  label: string;
  stitchCount: number; // total normal needle penetrations
  commandCount: number; // total normalized commands (normal + jump + trim + color_change + end)
  jumpCount: number;
  trimCount: number;
  colorChangeCount: number;
  colorCount: number;
  width: number; // mm
  height: number; // mm
  bounds: DesignBounds;
  rawBounds: DesignBounds;
  headerStitchCount?: number;
  headerColorCount?: number;
  hasEmbeddedColors: boolean;
  warnings: string[];
  formatDetails: Record<string, string | number | boolean>;
}

/**
 * Typed-array-backed render segments for high-performance Three.js instancing
 * up to 500,000+ stitches with minimal GC pressure.
 */
export interface RenderSegmentBuffers {
  totalSegments: number;
  countsByKind: Record<EstimatedStitchKind, number>;
  /** For each colorBlockIndex: flat Float32Array [x0, y0, x1, y1, ...] */
  blockStartEnd: Float32Array[];
  /** For each colorBlockIndex: flat Float32Array [zBase, zCrown, halfWidth, kindCode, ...] */
  blockMeta: Float32Array[];
  /** Maps any unified stitch command index -> cumulative visible 3D segment count */
  commandToVisibleSegmentEnd: Int32Array;
  /** Maps any unified stitch command index -> cumulative normal stitch count */
  commandToNormalStitchCount: Int32Array;
}

export interface EmbroideryDesign {
  format: EmbroideryFormat;
  stitches: UnifiedStitch[];
  colors: UnifiedThreadColor[];
  colorBlocks: UnifiedColorBlock[];
  metadata: UnifiedMetadata;
  renderBuffers: RenderSegmentBuffers;
}

/**
 * Intermediate structure produced directly by each independent binary parser
 * before centering, color-block verification, and 3D render-buffer packing.
 */
export interface RawCommandInput {
  x: number; // raw uncentered mm (+X right)
  y: number; // raw uncentered mm (+Y up)
  type: UnifiedStitchType;
  colorIndex: number;
}

export interface RawParsedEmbroidery {
  format: EmbroideryFormat;
  label: string;
  commands: RawCommandInput[];
  colors: UnifiedThreadColor[];
  hasEmbeddedColors: boolean;
  headerStitchCount?: number;
  headerColorCount?: number;
  warnings: string[];
  formatDetails: Record<string, string | number | boolean>;
}
