import type {
  DesignBounds,
  EmbroideryDesign,
  EstimatedStitchKind,
  RawParsedEmbroidery,
  RenderSegmentBuffers,
  UnifiedColorBlock,
  UnifiedStitch,
  UnifiedThreadColor,
} from "./EmbroideryDesign";

const DEFAULT_FALLBACK_PALETTE = [
  "#D4A017", // Gold
  "#D81B60", // Pink
  "#1B7F4C", // Green
  "#7B2CBF", // Purple
  "#1E88E5", // Royal Blue
  "#E65100", // Marigold
  "#00897B", // Peacock Teal
  "#C62828", // Crimson
];

const KIND_CODE: Record<EstimatedStitchKind, number> = {
  running: 0.0,
  tatami: 1.0,
  satin: 2.0,
};

function yieldIfNeeded(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Normalizes any RawParsedEmbroidery into the unified EmbroideryDesign structure,
 * centering coordinates around (0,0), verifying color blocks, estimating stitch
 * classifications, and packing Float32Arrays for high-speed WebGL instancing.
 */
export function normalizeEmbroideryDesign(
  raw: RawParsedEmbroidery,
  fileName: string,
  fileSizeBytes: number,
  detectedBy: "magic" | "structure" | "extension",
): EmbroideryDesign {
  const cmds = raw.commands;
  const n = cmds.length;
  if (n === 0) {
    throw new Error(`${raw.format} file contains no stitch commands.`);
  }

  let normalCount = 0;
  let jumpCount = 0;
  let trimCount = 0;
  let colorChangeCount = 0;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  // 1. Compute bounds strictly over actual needle penetrations (normal stitches)
  for (let i = 0; i < n; i++) {
    const c = cmds[i];
    if (c.type === "normal") {
      normalCount++;
      if (c.x < minX) minX = c.x;
      if (c.x > maxX) maxX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.y > maxY) maxY = c.y;
    } else if (c.type === "jump") {
      jumpCount++;
    } else if (c.type === "trim") {
      trimCount++;
    } else if (c.type === "color_change") {
      colorChangeCount++;
    }
  }

  if (normalCount === 0) {
    throw new Error(`${raw.format} file contains 0 normal stitches.`);
  }

  const rawWidth = maxX - minX;
  const rawHeight = maxY - minY;
  const rawCenterX = 0.5 * (minX + maxX);
  const rawCenterY = 0.5 * (minY + maxY);

  const rawBounds: DesignBounds = {
    minX,
    maxX,
    minY,
    maxY,
    width: rawWidth,
    height: rawHeight,
    centerX: rawCenterX,
    centerY: rawCenterY,
  };

  const bounds: DesignBounds = {
    minX: minX - rawCenterX,
    maxX: maxX - rawCenterX,
    minY: minY - rawCenterY,
    maxY: maxY - rawCenterY,
    width: rawWidth,
    height: rawHeight,
    centerX: 0,
    centerY: 0,
  };

  // 2. Build centered UnifiedStitch array & color blocks
  const stitches: UnifiedStitch[] = new Array(n);
  let prevX = -rawCenterX;
  let prevY = -rawCenterY;
  let maxBlockIndex = 0;

  // Pre-track block counters
  const blockMap = new Map<number, UnifiedColorBlock>();

  for (let i = 0; i < n; i++) {
    const c = cmds[i];
    const x = c.x - rawCenterX;
    const y = c.y - rawCenterY;
    const dx = x - prevX;
    const dy = y - prevY;
    const lengthMm = Math.hypot(dx, dy);

    stitches[i] = {
      index: i,
      x,
      y,
      x0: prevX,
      y0: prevY,
      dx,
      dy,
      lengthMm,
      type: c.type,
      colorIndex: c.colorIndex,
    };

    if (c.colorIndex > maxBlockIndex) maxBlockIndex = c.colorIndex;

    if (c.type !== "end") {
      let blk = blockMap.get(c.colorIndex);
      if (!blk) {
        blk = {
          index: c.colorIndex,
          startIndex: i,
          endIndex: i,
          normalCount: 0,
          jumpCount: 0,
          trimCount: 0,
        };
        blockMap.set(c.colorIndex, blk);
      }
      blk.endIndex = i;
      if (c.type === "normal") blk.normalCount++;
      else if (c.type === "jump") blk.jumpCount++;
      else if (c.type === "trim") blk.trimCount++;
    }

    prevX = x;
    prevY = y;
  }

  // Ensure sequential colorBlocks array (filtering any trailing empty color_change block)
  const colorBlocks = Array.from(blockMap.values())
    .filter((b) => b.normalCount > 0 || b.jumpCount > 0 || b.trimCount > 0)
    .sort((a, b) => a.index - b.index);

  // Re-normalize block indices cleanly if empty blocks were pruned
  const blockRemap = new Map<number, number>();
  colorBlocks.forEach((blk, newIdx) => {
    blockRemap.set(blk.index, newIdx);
    blk.index = newIdx;
  });
  for (let i = 0; i < n; i++) {
    const mapped = blockRemap.get(stitches[i].colorIndex);
    if (mapped !== undefined) stitches[i].colorIndex = mapped;
  }

  const totalColors = Math.max(1, colorBlocks.length);
  const colors: UnifiedThreadColor[] = [];
  for (let i = 0; i < totalColors; i++) {
    const provided = raw.colors[i];
    if (provided) {
      colors.push({
        index: i,
        hex: provided.hex,
        name: provided.name || `Thread ${i + 1}`,
        brand: provided.brand || "",
        catalogNumber: provided.catalogNumber || "",
        source: provided.source,
      });
    } else {
      const hex = DEFAULT_FALLBACK_PALETTE[i % DEFAULT_FALLBACK_PALETTE.length];
      colors.push({
        index: i,
        hex,
        name: `Stop ${i + 1}`,
        brand: "Default",
        catalogNumber: "",
        source: "default-fallback",
      });
    }
  }

  // 3. Geometric stitch estimation & fast typed-array packing for Three.js
  const isThreadArt = raw.formatDetails?.Source === "Thread Art Generator";
  const renderBuffers = buildRenderBuffers(stitches, colorBlocks.length, isThreadArt);

  return {
    format: raw.format,
    stitches,
    colors,
    colorBlocks,
    metadata: {
      fileName,
      fileSizeBytes,
      detectedBy,
      label: raw.label || fileName.replace(/\.[^.]+$/, ""),
      stitchCount: normalCount,
      commandCount: n,
      jumpCount,
      trimCount,
      colorChangeCount,
      colorCount: colors.length,
      width: rawWidth,
      height: rawHeight,
      bounds,
      rawBounds,
      headerStitchCount: raw.headerStitchCount,
      headerColorCount: raw.headerColorCount,
      hasEmbeddedColors: raw.hasEmbeddedColors,
      warnings: [...raw.warnings],
      formatDetails: { ...raw.formatDetails },
    },
    renderBuffers,
  };
}

/**
 * Async wrapper that yields around heavy normalization work for 100k-500k stitch files
 * so UI loading spinners stay responsive.
 */
export async function normalizeEmbroideryDesignAsync(
  raw: RawParsedEmbroidery,
  fileName: string,
  fileSizeBytes: number,
  detectedBy: "magic" | "structure" | "extension",
): Promise<EmbroideryDesign> {
  if (raw.commands.length > 40000) {
    await yieldIfNeeded();
  }
  return normalizeEmbroideryDesign(raw, fileName, fileSizeBytes, detectedBy);
}

function unitDot(a: UnifiedStitch, b: UnifiedStitch): number {
  if (a.lengthMm < 1e-5 || b.lengthMm < 1e-5) return 0;
  return (a.dx * b.dx + a.dy * b.dy) / (a.lengthMm * b.lengthMm);
}

/**
 * Classifies stitch segments geometrically (Satin vs Tatami vs Running) and packs
 * compact Float32Arrays per color block. Uses a flat Uint8Array overlap grid (no
 * per-stitch object allocations) so 500,000 stitches process in ~50-90 ms.
 */
export function buildRenderBuffers(
  stitches: UnifiedStitch[],
  blockCount: number,
  isThreadArt = false,
): RenderSegmentBuffers {
  const n = stitches.length;
  // Uint8Array codes: 0=running, 1=tatami, 2=satin
  const kindArr = new Uint8Array(n);

  const isSew = (idx: number): boolean =>
    idx >= 0 && idx < n && stitches[idx].type === "normal" && stitches[idx].lengthMm >= 0.08;

  // Pass 1: Identify Z-zigzag satin, ladder satin, and tatami runs
  for (let i = 0; i < n; i++) {
    if (!isSew(i)) continue;
    const c = stitches[i];
    const dPrev1 = isSew(i - 1) ? unitDot(c, stitches[i - 1]) : 1.0;
    const dNext1 = isSew(i + 1) ? unitDot(c, stitches[i + 1]) : 1.0;

    if (
      ((isSew(i - 1) && dPrev1 < -0.5) || (isSew(i + 1) && dNext1 < -0.5)) &&
      c.lengthMm >= 0.45 &&
      c.lengthMm <= 7.5
    ) {
      kindArr[i] = 2;
      continue;
    }

    const prevRail = isSew(i - 1) && stitches[i - 1].lengthMm <= 1.2 && isSew(i - 2);
    const nextRail = isSew(i + 1) && stitches[i + 1].lengthMm <= 1.2 && isSew(i + 2);
    if (c.lengthMm >= 0.65 && c.lengthMm <= 7.5) {
      if (
        (prevRail && unitDot(c, stitches[i - 2]) < -0.5) ||
        (nextRail && unitDot(c, stitches[i + 2]) < -0.5)
      ) {
        kindArr[i] = 2;
        continue;
      }
    }

    if (
      c.lengthMm >= 1.2 &&
      c.lengthMm <= 4.6 &&
      isSew(i - 1) &&
      isSew(i + 1) &&
      dPrev1 > 0.85 &&
      dNext1 > 0.85
    ) {
      kindArr[i] = 1;
    }
  }

  // Pass 2: Promote short rail steps between satin passes, then smooth 1-stitch outliers
  const smoothed = new Uint8Array(kindArr);
  for (let i = 1; i < n - 1; i++) {
    if (!isSew(i)) continue;
    if (
      kindArr[i] === 0 &&
      stitches[i].lengthMm <= 1.25 &&
      isSew(i - 1) &&
      isSew(i + 1) &&
      kindArr[i - 1] === 2 &&
      kindArr[i + 1] === 2
    ) {
      smoothed[i] = 2;
    }
  }

  const pass2 = new Uint8Array(smoothed);
  for (let i = 1; i < n - 1; i++) {
    if (!isSew(i)) continue;
    if (isSew(i - 1) && isSew(i + 1)) {
      if (smoothed[i - 1] === smoothed[i + 1] && smoothed[i] !== smoothed[i - 1]) {
        pass2[i] = smoothed[i - 1];
      }
    }
  }

  // Promote tatami edge turns
  for (let i = 1; i < n - 1; i++) {
    if (!isSew(i)) continue;
    if (pass2[i] === 0 && stitches[i].lengthMm >= 0.45 && stitches[i].lengthMm <= 3.8) {
      if (pass2[i - 1] === 1 || pass2[i + 1] === 1) {
        pass2[i] = 1;
      }
    }
  }

  // Pass 3: Count visible segments per color block so we allocate exact Float32Arrays
  const blockSegCounts = new Int32Array(Math.max(1, blockCount));
  for (let i = 0; i < n; i++) {
    const s = stitches[i];
    if (s.type === "normal" && s.lengthMm >= 0.08 && s.colorIndex < blockSegCounts.length) {
      blockSegCounts[s.colorIndex]++;
    }
  }

  const blockStartEnd: Float32Array[] = [];
  const blockMeta: Float32Array[] = [];
  const blockCursor = new Int32Array(blockSegCounts.length);

  for (let b = 0; b < blockSegCounts.length; b++) {
    blockStartEnd.push(new Float32Array(blockSegCounts[b] * 4));
    blockMeta.push(new Float32Array(blockSegCounts[b] * 4));
  }

  // Flat 1024x1024 spatial density grid (1 mm resolution centered at 512,512)
  const GRID_DIM = 1024;
  const GRID_HALF = 512;
  const overlapGrid = new Uint8Array(GRID_DIM * GRID_DIM);

  const commandToVisibleSegmentEnd = new Int32Array(n);
  const commandToNormalStitchCount = new Int32Array(n);
  const countsByKind: Record<EstimatedStitchKind, number> = {
    running: 0,
    tatami: 0,
    satin: 0,
  };

  let visibleSoFar = 0;
  let normalSoFar = 0;

  for (let i = 0; i < n; i++) {
    const s = stitches[i];
    if (s.type === "normal") {
      normalSoFar++;
      if (s.lengthMm >= 0.08 && s.colorIndex < blockSegCounts.length) {
        const kCode = pass2[i];
        const kind: EstimatedStitchKind =
          kCode === 2 ? "satin" : kCode === 1 ? "tatami" : "running";
        countsByKind[kind]++;

        const mx = 0.5 * (s.x0 + s.x);
        const my = 0.5 * (s.y0 + s.y);
        const gx = Math.max(0, Math.min(GRID_DIM - 1, Math.floor(mx) + GRID_HALF));
        const gy = Math.max(0, Math.min(GRID_DIM - 1, Math.floor(my) + GRID_HALF));
        const gIdx = gy * GRID_DIM + gx;
        const hits = overlapGrid[gIdx];
        if (hits < 255) overlapGrid[gIdx] = hits + 1;

        const overlapLift = Math.min(0.11, hits * 0.011);
        const colorLift = Math.min(0.06, s.colorIndex * 0.014);

        let zCrown = 0.125;
        let halfWidth = 0.155;
        let kindCode: number = KIND_CODE[kind];
        if (isThreadArt && kCode !== 2) {
          if (s.lengthMm >= 4.2) {
            // Fine stretched string-art chord rendered continuously without needle-hole pinches
            zCrown = 0.045;
            halfWidth = 0.068;
            kindCode = 3.0;
          } else {
            // Fine portrait thread-sketch stitch (prevent fat tatami inflation on dense photo hatching)
            zCrown = 0.095;
            halfWidth = 0.098;
            kindCode = 0.0;
          }
        } else if (kCode === 2) {
          zCrown = 0.27 + Math.min(0.11, s.lengthMm * 0.02);
          halfWidth = isThreadArt ? 0.185 : 0.228;
        } else if (kCode === 1) {
          zCrown = 0.17;
          halfWidth = 0.212;
        }

        const b = s.colorIndex;
        const pos = blockCursor[b]++;
        const p4 = pos * 4;

        const seArr = blockStartEnd[b];
        seArr[p4] = s.x0;
        seArr[p4 + 1] = s.y0;
        seArr[p4 + 2] = s.x;
        seArr[p4 + 3] = s.y;

        const mArr = blockMeta[b];
        mArr[p4] = 0.01 + overlapLift + colorLift;
        mArr[p4 + 1] = zCrown;
        mArr[p4 + 2] = halfWidth;
        mArr[p4 + 3] = kindCode;

        visibleSoFar++;
      }
    }
    commandToVisibleSegmentEnd[i] = visibleSoFar;
    commandToNormalStitchCount[i] = normalSoFar;
  }

  return {
    totalSegments: visibleSoFar,
    countsByKind,
    blockStartEnd,
    blockMeta,
    commandToVisibleSegmentEnd,
    commandToNormalStitchCount,
  };
}
