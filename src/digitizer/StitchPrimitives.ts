import type { RawCommandInput } from "../core/EmbroideryDesign";

export interface Pt {
  x: number;
  y: number;
}

export function distPt(a: Pt, b: Pt): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function polylineLength(pts: Pt[]): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    sum += distPt(pts[i - 1], pts[i]);
  }
  return sum;
}

export function resampleByCount(pts: Pt[], segments: number): Pt[] {
  if (pts.length < 2 || segments <= 0) return [...pts];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + distPt(pts[i - 1], pts[i]));
  }
  const total = cum[cum.length - 1];
  if (total < 1e-6) return Array.from({ length: segments + 1 }, () => ({ ...pts[0] }));

  const out: Pt[] = [];
  let segIdx = 0;
  for (let k = 0; k <= segments; k++) {
    const target = (total * k) / segments;
    while (segIdx < cum.length - 2 && cum[segIdx + 1] < target) segIdx++;
    const s0 = cum[segIdx];
    const s1 = cum[segIdx + 1];
    const len = s1 - s0;
    if (len < 1e-9) {
      out.push({ ...pts[segIdx] });
    } else {
      const t = (target - s0) / len;
      out.push({
        x: pts[segIdx].x + t * (pts[segIdx + 1].x - pts[segIdx].x),
        y: pts[segIdx].y + t * (pts[segIdx + 1].y - pts[segIdx].y),
      });
    }
  }
  return out;
}

export function resamplePolyline(pts: Pt[], stepMm: number): Pt[] {
  if (pts.length < 2) return [...pts];
  const clean: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (distPt(clean[clean.length - 1], pts[i]) > 1e-5) clean.push(pts[i]);
  }
  if (clean.length < 2) return clean;
  const total = polylineLength(clean);
  if (total < 1e-5) return [clean[0]];
  const count = Math.max(1, Math.ceil(total / Math.max(stepMm, 0.08)));
  return resampleByCount(clean, count);
}

export function computeSmoothNormals(pts: Pt[], windowSize = 2): Pt[] {
  const n = pts.length;
  if (n === 0) return [];
  if (n === 1) return [{ x: 0, y: 1 }];

  const rawT: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    const dx = pts[i1].x - pts[i0].x;
    const dy = pts[i1].y - pts[i0].y;
    const len = Math.hypot(dx, dy);
    rawT.push(len < 1e-8 ? { x: 1, y: 0 } : { x: dx / len, y: dy / len });
  }

  const norms: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - windowSize);
    const hi = Math.min(n - 1, i + windowSize);
    let tx = 0;
    let ty = 0;
    for (let j = lo; j <= hi; j++) {
      tx += rawT[j].x;
      ty += rawT[j].y;
    }
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    norms.push({ x: -ty, y: tx });
  }
  return norms;
}

export function generateRunningPath(pts: Pt[], stitchLenMm = 1.5): Pt[] {
  if (pts.length < 2) return [...pts];
  return resamplePolyline(pts, stitchLenMm);
}

/**
 * Generates a realistic variable-width Satin column with center-walk/edge-walk
 * underlay, pull compensation, curve fanning, and inner-curve short-stitch relief.
 */
export function generateSatinPath(
  centerline: Pt[],
  widthsMm: number[] | number,
  stepMm = 0.38,
  pullCompMm = 0.08,
  underlayMode: "center_walk" | "edge_walk" | "none" = "center_walk",
): Pt[] {
  if (centerline.length < 2) return [];
  const clean: Pt[] = [centerline[0]];
  for (let i = 1; i < centerline.length; i++) {
    if (distPt(clean[clean.length - 1], centerline[i]) > 1e-4) {
      clean.push(centerline[i]);
    }
  }
  if (clean.length < 2) return [];

  const rawW =
    typeof widthsMm === "number"
      ? clean.map(() => widthsMm)
      : widthsMm.length === clean.length
        ? widthsMm
        : clean.map((_, idx) => {
            const t = idx / Math.max(1, clean.length - 1);
            const fIdx = t * (widthsMm.length - 1);
            const i0 = Math.floor(fIdx);
            const i1 = Math.min(widthsMm.length - 1, i0 + 1);
            return widthsMm[i0] + (fIdx - i0) * (widthsMm[i1] - widthsMm[i0]);
          });

  const clLen = polylineLength(clean);
  const fineCount = Math.max(6, Math.ceil(clLen / Math.max(stepMm * 0.5, 0.16)));
  const fineCl = resampleByCount(clean, fineCount);
  const normals = computeSmoothNormals(fineCl, 2);

  const railL: Pt[] = [];
  const railR: Pt[] = [];
  for (let i = 0; i < fineCl.length; i++) {
    const t = i / Math.max(1, fineCl.length - 1);
    const fIdx = t * (rawW.length - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(rawW.length - 1, i0 + 1);
    const w = Math.min(5.8, Math.max(0.55, rawW[i0] + (fIdx - i0) * (rawW[i1] - rawW[i0])));
    const pc = pullCompMm * Math.min(1, w / 2);
    const hw = 0.5 * (w + 2 * pc);
    railL.push({ x: fineCl[i].x + hw * normals[i].x, y: fineCl[i].y + hw * normals[i].y });
    railR.push({ x: fineCl[i].x - hw * normals[i].x, y: fineCl[i].y - hw * normals[i].y });
  }

  const maxRailLen = Math.max(polylineLength(railL), polylineLength(railR), clLen);
  const cycles = Math.max(3, Math.ceil(maxRailLen / Math.max(stepMm, 0.22)));
  const sL = resampleByCount(railL, cycles);
  const sR = resampleByCount(railR, cycles);
  const sC = resampleByCount(fineCl, cycles);

  const out: Pt[] = [];

  if (underlayMode === "center_walk") {
    // Walk end -> start so satin starts seamlessly at sC[0]
    const rev = [...sC].reverse();
    out.push(...resamplePolyline(rev, 1.8));
  } else if (underlayMode === "edge_walk") {
    const inL = sL.map((pl, idx) => ({
      x: pl.x + 0.28 * (sR[idx].x - pl.x),
      y: pl.y + 0.28 * (sR[idx].y - pl.y),
    }));
    const inR = sR.map((pr, idx) => ({
      x: pr.x + 0.28 * (sL[idx].x - pr.x),
      y: pr.y + 0.28 * (sL[idx].y - pr.y),
    }));
    out.push(...resamplePolyline(inL, 1.8));
    out.push(...resamplePolyline([...inR].reverse(), 1.8));
  }

  let prevL: Pt | null = null;
  let prevR: Pt | null = null;
  for (let i = 0; i < sL.length; i++) {
    let pl = sL[i];
    let pr = sR[i];
    const pc = sC[i];

    if (prevL && distPt(prevL, pl) < 0.20 && i % 2 === 1) {
      pl = { x: pl.x + 0.28 * (pc.x - pl.x), y: pl.y + 0.28 * (pc.y - pl.y) };
    }
    if (prevR && distPt(prevR, pr) < 0.20 && i % 2 === 1) {
      pr = { x: pr.x + 0.28 * (pc.x - pr.x), y: pr.y + 0.28 * (pc.y - pr.y) };
    }
    if (i % 2 === 0) {
      out.push(pl, pr);
    } else {
      out.push(pr, pl);
    }
    prevL = sL[i];
    prevR = sR[i];
  }

  return out;
}

/**
 * Generates a rotated brick-staggered Tatami fill + sparse underlay + running outline
 * for any closed 2D polygon in millimetres.
 */
export function generateTatamiPolygonPath(
  polygon: Pt[],
  angleDeg = 45,
  rowSpacingMm = 0.42,
  stitchLenMm = 3.0,
  includeUnderlay = true,
  includeOutline = true,
): Pt[] {
  if (polygon.length < 3) return [];

  let cx = 0;
  let cy = 0;
  for (const p of polygon) {
    cx += p.x;
    cy += p.y;
  }
  cx /= polygon.length;
  cy /= polygon.length;

  const rotPoly = (pts: Pt[], deg: number): Pt[] => {
    const r = (deg * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    return pts.map((p) => {
      const dx = p.x - cx;
      const dy = p.y - cy;
      return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
    });
  };

  const scanFill = (poly: Pt[], deg: number, rSpace: number): Pt[] => {
    const rot = rotPoly(poly, -deg);
    let yMin = Infinity;
    let yMax = -Infinity;
    for (const p of rot) {
      if (p.y < yMin) yMin = p.y;
      if (p.y > yMax) yMax = p.y;
    }
    yMin += rSpace * 0.5;
    yMax -= rSpace * 0.5;
    if (yMax <= yMin) return [];

    const numRows = Math.max(1, Math.floor((yMax - yMin) / rSpace) + 1);
    const stagger = [0.0, 0.33, 0.67, 0.17];
    const outRot: Pt[] = [];
    let lastX: number | null = null;

    for (let r = 0; r < numRows; r++) {
      const y = yMin + r * rSpace;
      const xs: number[] = [];
      for (let i = 0; i < rot.length; i++) {
        const a = rot[i];
        const b = rot[(i + 1) % rot.length];
        if ((a.y <= y && y < b.y) || (b.y <= y && y < a.y)) {
          const t = (y - a.y) / (b.y - a.y);
          xs.push(a.x + t * (b.x - a.x));
        }
      }
      xs.sort((u, v) => u - v);
      if (xs.length < 2) continue;

      const phase = stagger[r % stagger.length] * stitchLenMm;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = xs[k];
        const xb = xs[k + 1];
        if (xb - xa < 0.5) continue;
        const goRight = lastX === null ? r % 2 === 0 : Math.abs(xa - lastX) <= Math.abs(xb - lastX);
        const breaks = [xa];
        let xc = xa + phase;
        while (xc <= xa + 0.45) xc += stitchLenMm;
        while (xc < xb - 0.45) {
          breaks.push(xc);
          xc += stitchLenMm;
        }
        breaks.push(xb);
        if (!goRight) breaks.reverse();
        for (const bx of breaks) outRot.push({ x: bx, y });
        lastX = breaks[breaks.length - 1];
      }
    }
    return rotPoly(outRot, deg);
  };

  const result: Pt[] = [];
  if (includeUnderlay) {
    result.push(...scanFill(polygon, angleDeg + 90, 1.8));
  }
  const mainFill = scanFill(polygon, angleDeg, rowSpacingMm);
  if (result.length > 0 && mainFill.length > 1) {
    if (distPt(result[result.length - 1], mainFill[mainFill.length - 1]) < distPt(result[result.length - 1], mainFill[0])) {
      mainFill.reverse();
    }
  }
  result.push(...mainFill);

  if (includeOutline && result.length > 0) {
    const anchor = result[result.length - 1];
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < polygon.length; i++) {
      const d = distPt(anchor, polygon[i]);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    const ordered = [...polygon.slice(bestI), ...polygon.slice(0, bestI), polygon[bestI]];
    result.push(...generateRunningPath(ordered, 1.5));
  }

  return result;
}

/**
 * Emits a sequence of stitch paths belonging to one color block into RawCommandInput[],
 * automatically adding tie-in/tie-off lock stitches and safe trims/split jumps.
 */
export function appendObjectPathsToCommands(
  commands: RawCommandInput[],
  paths: Pt[][],
  colorIndex: number,
  curPos: Pt,
  hasStartedDesign: boolean,
  trimThresholdMm = 2.0,
): { curPos: Pt; hasStarted: boolean } {
  let pos = { ...curPos };
  let started = hasStartedDesign;

  const lockPts = (anchor: Pt, toward: Pt): Pt[] => {
    const d = distPt(anchor, toward);
    const ux = d > 1e-5 ? (toward.x - anchor.x) / d : 1;
    const uy = d > 1e-5 ? (toward.y - anchor.y) / d : 0;
    const step = Math.min(0.42, Math.max(0.25, d * 0.4));
    return [
      { x: anchor.x + ux * step, y: anchor.y + uy * step },
      { x: anchor.x + ux * 0.2 * step, y: anchor.y + uy * 0.2 * step },
      { x: anchor.x + ux * 0.85 * step, y: anchor.y + uy * 0.85 * step },
    ];
  };

  for (const rawPath of paths) {
    if (rawPath.length < 2) continue;
    const path: Pt[] = [rawPath[0]];
    for (let i = 1; i < rawPath.length; i++) {
      if (distPt(path[path.length - 1], rawPath[i]) >= 0.12) {
        path.push(rawPath[i]);
      }
    }
    if (path.length < 2) continue;

    const startPt = path[0];
    const jumpD = distPt(pos, startPt);

    if (!started || jumpD > trimThresholdMm) {
      if (started) {
        commands.push({ x: pos.x, y: pos.y, type: "trim", colorIndex });
      }
      // Split long jumps <= 10 mm
      const steps = Math.max(1, Math.ceil(jumpD / 10.0));
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        commands.push({
          x: pos.x + t * (startPt.x - pos.x),
          y: pos.y + t * (startPt.y - pos.y),
          type: "jump",
          colorIndex,
        });
      }
      commands.push({ x: startPt.x, y: startPt.y, type: "normal", colorIndex });
    } else if (jumpD > 0.15) {
      commands.push({ x: startPt.x, y: startPt.y, type: "normal", colorIndex });
    }

    started = true;
    // Tie-in
    const tieIn = lockPts(startPt, path[1]);
    for (const tp of tieIn) {
      commands.push({ x: tp.x, y: tp.y, type: "normal", colorIndex });
    }

    let prev = tieIn[tieIn.length - 1];
    for (let i = 1; i < path.length; i++) {
      const nxt = path[i];
      const segD = distPt(prev, nxt);
      if (segD < 0.10) continue;
      if (segD > 6.5) {
        const steps = Math.ceil(segD / 4.5);
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          commands.push({
            x: prev.x + t * (nxt.x - prev.x),
            y: prev.y + t * (nxt.y - prev.y),
            type: "normal",
            colorIndex,
          });
        }
      } else {
        commands.push({ x: nxt.x, y: nxt.y, type: "normal", colorIndex });
      }
      prev = nxt;
    }

    // Tie-off
    const tieOff = lockPts(prev, path[path.length - 2]);
    for (const tp of tieOff) {
      commands.push({ x: tp.x, y: tp.y, type: "normal", colorIndex });
    }
    pos = tieOff[tieOff.length - 1];
  }

  return { curPos: pos, hasStarted: started };
}
