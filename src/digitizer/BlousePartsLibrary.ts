import type { LibraryPaletteSpec } from "./CanvasElementLibrary";
import type { ColorBucket } from "./CommercialProductsGenerator";
import { generateSatinPath, generateTatamiPolygonPath, type Pt } from "./StitchPrimitives";

const BLOUSE_PALETTES: Array<[string, string, string, string]> = [
  ["#E7B82A", "#EC4899", "#15803D", "#F4EAD5"], // Bridal Gold, Pink & Emerald
  ["#D4A017", "#E11D48", "#10B981", "#FEF3C7"], // Kanjeevaram Ruby & Zari
  ["#F59E0B", "#0EA5E9", "#16A34A", "#F43F5E"], // Peacock Blue & Gold
  ["#FACC15", "#7C3AED", "#EC4899", "#F8FAFC"], // Imperial Purple & Gold
  ["#E2E8F0", "#38BDF8", "#F472B6", "#10B981"], // Platinum Zari & Pastel
  ["#FB923C", "#DC2626", "#15803D", "#FDE047"], // Haldi Kumkum Bridal
  ["#D4A017", "#064E3B", "#FB7185", "#FFFBEB"], // Mehendi Green & Gold
  ["#EAB308", "#1E1B4B", "#F43F5E", "#34D399"], // Royal Navy Velvet Zari
];

function bpal(idx: number): [string, string, string, string] {
  return [...BLOUSE_PALETTES[((idx % BLOUSE_PALETTES.length) + BLOUSE_PALETTES.length) % BLOUSE_PALETTES.length]] as [
    string,
    string,
    string,
    string,
  ];
}

function addOpenSatin(buckets: ColorBucket[], idx: number, pts: Pt[], w = 2.1, step = 0.45) {
  if (pts.length < 2) return;
  buckets[idx].paths.push(generateSatinPath(pts, w, step, 0.06, "center_walk"));
}

function addClosedSatin(buckets: ColorBucket[], idx: number, pts: Pt[], w = 1.6, step = 0.45) {
  if (pts.length < 3) return;
  buckets[idx].paths.push(generateSatinPath([...pts, pts[0]], w, step, 0.06, "edge_walk"));
}

function addFlower(buckets: ColorBucket[], cx: number, cy: number, r: number, petalIdx = 1, coreIdx = 0, petals = 6) {
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    const tipX = cx + Math.cos(a) * r;
    const tipY = cy + Math.sin(a) * r;
    const perpX = -Math.sin(a) * r * 0.28;
    const perpY = Math.cos(a) * r * 0.28;
    addClosedSatin(
      buckets,
      petalIdx,
      [
        { x: cx, y: cy },
        { x: cx + Math.cos(a) * r * 0.5 + perpX, y: cy + Math.sin(a) * r * 0.5 + perpY },
        { x: tipX, y: tipY },
        { x: cx + Math.cos(a) * r * 0.5 - perpX, y: cy + Math.sin(a) * r * 0.5 - perpY },
      ],
      1.3,
      0.48,
    );
  }
  const core: Pt[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    core.push({ x: cx + Math.cos(a) * r * 0.26, y: cy + Math.sin(a) * r * 0.26 });
  }
  addClosedSatin(buckets, coreIdx, core, 1.35, 0.48);
}

function addPaisleyDrop(buckets: ColorBucket[], cx: number, cy: number, scale: number, rot: number, colorIdx = 0, mirror = 1) {
  const pts: Pt[] = [];
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  for (let i = 0; i < 16; i++) {
    const t = (i / 16) * Math.PI * 2;
    const lx = (Math.sin(t) * 0.42 + Math.sin(t * 2) * 0.14) * scale * mirror;
    const ly = Math.cos(t) * 0.56 * scale;
    pts.push({ x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos });
  }
  addClosedSatin(buckets, colorIdx, pts, Math.max(1.25, scale * 0.14), 0.48);
}

function addDiamondBead(buckets: ColorBucket[], idx: number, cx: number, cy: number, rx: number, ry: number) {
  addClosedSatin(
    buckets,
    idx,
    [
      { x: cx, y: cy + ry },
      { x: cx + rx, y: cy },
      { x: cx, y: cy - ry },
      { x: cx - rx, y: cy },
    ],
    1.25,
    0.48,
  );
}

// ============================================================================
// BLOUSE PART SPECIFICATIONS (220 Back + 216 Front + 216 L Sleeve + 216 R Sleeve)
// ============================================================================

const BACK_NECK_CUTS = [
  { id: "u_deep", label: "Deep Bridal U-Neck" },
  { id: "matka_pot", label: "Matka Pot Neck" },
  { id: "sweetheart", label: "Sweetheart Paan Neck" },
  { id: "boat_royal", label: "Royal Boat Neck" },
  { id: "square_heritage", label: "Square Heritage Cut" },
  { id: "v_maggam", label: "Bridal V-Cut Back" },
  { id: "diamond_keyhole", label: "Diamond Keyhole Back" },
  { id: "gopuram_arch", label: "Temple Gopuram Back" },
  { id: "star_paan", label: "Star Paan Back Cut" },
  { id: "lotus_scallop", label: "Lotus Scallop Neck" },
  { id: "asym_vine", label: "Shoulder Vine Trail" },
];

const BACK_ORNAMENTS = [
  "Double Scallop Zari", "Hanging Jhumka Drops", "Side Peacock Blooms", "Lotus Rim Blooms",
  "Center Royal Motif", "Kundan Diamond Jali", "All-Over Zari Butti", "Temple Gopuram Spires",
  "Beaded Pearl Loops", "Floral Vine Creeper", "Festive Kalash Crest", "Sacred Paan Border",
  "Crescent & Starlights", "Twin Rose Clusters", "Mirror Polki Frame", "Cutwork Scallop Edge",
  "Heavy Double Rail", "Mango Kalka Cascade", "Mandap Bridal Arch", "Imperial Crown Back",
];

const FRONT_NECK_CUTS = [
  { id: "u_front", label: "Classic U-Front Neck" },
  { id: "right_trail", label: "Bridal Side-Slope Front" },
  { id: "sweetheart_f", label: "Sweetheart Front Neck" },
  { id: "boat_front", label: "Wide Boat Front" },
  { id: "v_princess", label: "Princess V-Front" },
  { id: "keyhole_drop", label: "Keyhole Tear Front" },
  { id: "square_kurta", label: "Square Collar Front" },
  { id: "mandarin_placket", label: "Mandarin Placket Front" },
  { id: "dual_paisley", label: "Dual Kalka Front" },
  { id: "shoulder_creeper", label: "Shoulder Vine Front" },
  { id: "jewel_pendant", label: "Jewel Rim + Pendant" },
  { id: "split_mirror", label: "Mirror Trim Split Front" },
];

const FRONT_ORNAMENTS = [
  "Zari Scallop Rim", "Lotus Bud Spray", "Mango Paisley Rim", "Kundan Beaded Rail",
  "Jasmine Garland", "Peacock Collar Crest", "Diamond Mirror Chain", "Temple Bell Rim",
  "Emerald Leaf Vine", "Bridal Dual-Rail", "Ruby Studded Line", "Fine French Knot Rim",
  "Gold Butti Accent", "Crisscross Zardozi", "Marigold Cluster", "Pearl Bead Drop",
  "Asymmetric Plume", "Heavy Bridal Zari",
];

const SLEEVE_STRUCTURES = [
  { id: "cuff_scallop", label: "Elbow Cuff Scallop" },
  { id: "full_jali", label: "Full Diamond Jali Mesh" },
  { id: "peacock_dome", label: "Peacock Plume Dome" },
  { id: "jhumka_hang", label: "Hanging Jhumka Cuff" },
  { id: "temple_arch", label: "Temple Pillars Sleeve" },
  { id: "elephant_kalka", label: "Royal Elephant Border" },
  { id: "doli_arch", label: "Bridal Arch Sleeve" },
  { id: "double_butti", label: "Double Zari + Butti" },
  { id: "lotus_pond", label: "Lotus Medallion Sleeve" },
  { id: "checkered_maggam", label: "Checkered Maggam Grid" },
  { id: "diagonal_vine", label: "Diagonal Creeper Cap" },
  { id: "bell_vine_cuff", label: "Floral Vine Bell Cuff" },
];

const SLEEVE_STYLES = [
  "Gold & Pink Silk", "Kundan Pearl Trim", "Peacock Jewel", "Heavy Bridal Zardozi",
  "Scalloped Hem Edge", "Triple Lotus Drop", "Double Mango Paisley", "Sparkle Butti Scatter",
  "Mirror Work Chain", "Temple Gold Spire", "Rich Zari Lace", "Emerald Vine Spray",
  "Marigold Border", "Cutwork Lattice", "Starburst Medallion", "Crown Sleeve Emblem",
  "Kalash & Leaves", "Grand Heritage Sleeve",
];

export function buildBlousePartPaletteSpecs(): LibraryPaletteSpec[] {
  const out: LibraryPaletteSpec[] = [];

  // 1. Blouse Back: 11 x 20 = 220 designs
  let idx = 0;
  for (const cut of BACK_NECK_CUTS) {
    for (let o = 0; o < BACK_ORNAMENTS.length; o++) {
      out.push({
        kind: "blouse_piece",
        subId: `bl_back:${cut.id}:${o}`,
        label: `${cut.label} · ${BACK_ORNAMENTS[o]}`,
        group: "blouse_back",
        defaultW: 150,
        defaultH: 132,
        defaultColors: bpal(idx++),
      });
    }
  }

  // 2. Blouse Front: 12 x 18 = 216 designs
  for (const cut of FRONT_NECK_CUTS) {
    for (let o = 0; o < FRONT_ORNAMENTS.length; o++) {
      out.push({
        kind: "blouse_piece",
        subId: `bl_front:${cut.id}:${o}`,
        label: `${cut.label} · ${FRONT_ORNAMENTS[o]}`,
        group: "blouse_front",
        defaultW: 140,
        defaultH: 115,
        defaultColors: bpal(idx++),
      });
    }
  }

  // 3. Left Sleeve: 12 x 18 = 216 designs
  for (const str of SLEEVE_STRUCTURES) {
    for (let s = 0; s < SLEEVE_STYLES.length; s++) {
      out.push({
        kind: "blouse_piece",
        subId: `bl_sleft:${str.id}:${s}`,
        label: `L-Sleeve ${str.label} (${SLEEVE_STYLES[s]})`,
        group: "sleeve_left",
        defaultW: 165,
        defaultH: 96,
        defaultColors: bpal(idx++),
      });
    }
  }

  // 4. Right Sleeve: 12 x 18 = 216 designs
  for (const str of SLEEVE_STRUCTURES) {
    for (let s = 0; s < SLEEVE_STYLES.length; s++) {
      out.push({
        kind: "blouse_piece",
        subId: `bl_sright:${str.id}:${s}`,
        label: `R-Sleeve ${str.label} (${SLEEVE_STYLES[s]})`,
        group: "sleeve_right",
        defaultW: 165,
        defaultH: 96,
        defaultColors: bpal(idx++),
      });
    }
  }

  return out;
}

// ============================================================================
// BLOUSE PART EMBROIDERY GEOMETRY GENERATORS
// ============================================================================

function buildNeckCurvePoints(cutId: string, hw: number, hh: number, isFront: boolean): Pt[] {
  const pts: Pt[] = [];
  const n = 26;
  const topY = hh * 0.44;
  const botY = isFront ? -hh * 0.36 : -hh * 0.44;

  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = t * 2 - 1; // -1 .. 1 left to right
    const ax = Math.abs(u);
    let x = u * hw * 0.44;
    let y = topY;

    switch (cutId) {
      case "matka_pot": {
        const bulge = Math.sin(Math.PI * ax) * hw * 0.14;
        x = (u >= 0 ? 1 : -1) * (ax * hw * 0.38 + bulge * (u === 0 ? 0 : 1));
        y = botY + (topY - botY) * Math.pow(ax, 1.5);
        break;
      }
      case "sweetheart":
      case "sweetheart_f": {
        y = botY + (topY - botY) * Math.pow(ax, 1.35) + Math.exp(-Math.pow(u * 4, 2)) * hh * 0.14;
        break;
      }
      case "boat_royal":
      case "boat_front": {
        x = u * hw * 0.56;
        y = topY - (1 - ax * ax) * (hh * 0.34);
        break;
      }
      case "square_heritage":
      case "square_kurta": {
        if (ax < 0.72) y = botY * 0.88;
        else y = botY * 0.88 + ((ax - 0.72) / 0.28) * (topY - botY * 0.88);
        break;
      }
      case "v_maggam":
      case "v_princess": {
        y = botY + (topY - botY) * ax;
        break;
      }
      case "diamond_keyhole":
      case "keyhole_drop": {
        y = topY - (1 - Math.pow(ax, 1.8)) * (topY - botY) * 0.55;
        break;
      }
      case "gopuram_arch": {
        y = botY + (topY - botY) * Math.pow(ax, 1.9);
        break;
      }
      case "right_trail":
      case "asym_vine":
      case "shoulder_creeper": {
        x = u * hw * 0.48;
        y = botY + (topY - botY) * Math.pow(ax, 2.0) + (u > 0 ? -u * hh * 0.12 : 0);
        break;
      }
      default: {
        // Deep U-neck / Lotus Scallop / Star Paan
        y = botY + (topY - botY) * Math.pow(ax, 2.3);
        break;
      }
    }
    pts.push({ x, y });
  }
  return pts;
}

function drawNecklineOrnaments(
  buckets: ColorBucket[],
  curve: Pt[],
  variant: number,
  w: number,
  h: number,
  isFront: boolean,
) {
  // Primary and outer concentric Zari satin rails along neckline curve
  addOpenSatin(buckets, 0, curve, 2.8, 0.45);
  const outer: Pt[] = curve.map((p) => {
    const radialScale = 1.12;
    return { x: p.x * radialScale, y: p.y - h * 0.06 };
  });
  addOpenSatin(buckets, variant % 2 === 0 ? 3 : 2, outer, 1.65, 0.48);

  // Scalloped wave border along outer curve on every alternate variant
  if (variant % 3 === 0 || variant % 4 === 1) {
    const scallop: Pt[] = [];
    for (let i = 0; i < curve.length - 1; i++) {
      const p0 = outer[i];
      const p1 = outer[i + 1];
      const mx = (p0.x + p1.x) * 0.5;
      const my = (p0.y + p1.y) * 0.5;
      const len = Math.hypot(mx, my - h * 0.25) || 1;
      scallop.push(p0, { x: mx + (mx / len) * 4.5, y: my + ((my - h * 0.25) / len) * 4.5 });
    }
    scallop.push(outer[outer.length - 1]);
    addOpenSatin(buckets, 0, scallop, 1.4, 0.5);
  }

  // Side flowers / paisleys / jhumkas / pearls distributed along outer curve
  const step = Math.max(3, Math.floor(outer.length / 7));
  for (let i = 2; i < outer.length - 2; i += step) {
    const p = outer[i];
    const dir = Math.sign(p.x) || 1;
    if (variant % 5 === 0) {
      addFlower(buckets, p.x + dir * 4, p.y - 3, 5.5, 1, 0, 6);
    } else if (variant % 5 === 1) {
      addPaisleyDrop(buckets, p.x + dir * 5, p.y - 4, 9.5, dir * 0.35, 2, dir);
    } else if (variant % 5 === 2) {
      addDiamondBead(buckets, 1, p.x + dir * 4, p.y - 3, 3.4, 4.2);
      addDiamondBead(buckets, 0, p.x + dir * 4, p.y - 9, 2.0, 2.6);
    } else if (variant % 5 === 3) {
      addFlower(buckets, p.x + dir * 4.5, p.y - 3.5, 4.8, 2, 3, 5);
    } else {
      addDiamondBead(buckets, 3, p.x + dir * 3.5, p.y - 2.5, 2.8, 2.8);
    }
  }

  // Back center-bottom heavy bridal pendant OR Front bottom chest brooch
  const midP = outer[Math.floor(outer.length / 2)];
  const centerMod = variant % 4;
  if (!isFront) {
    if (centerMod === 0) {
      addFlower(buckets, midP.x, midP.y - 9, 10, 1, 0, 8);
    } else if (centerMod === 1) {
      addDiamondBead(buckets, 0, midP.x, midP.y - 10, 10, 12);
      addFlower(buckets, midP.x, midP.y - 10, 6.5, 1, 3, 6);
    } else if (centerMod === 2) {
      addPaisleyDrop(buckets, midP.x - 7, midP.y - 9, 12, 0.35, 2, 1);
      addPaisleyDrop(buckets, midP.x + 7, midP.y - 9, 12, -0.35, 2, -1);
    } else {
      addFlower(buckets, midP.x, midP.y - 10, 8.5, 2, 0, 6);
      addDiamondBead(buckets, 3, midP.x, midP.y - 21, 3.5, 4.5);
    }
  } else {
    // Front shoulder/chest scattered butti buds
    addFlower(buckets, w * 0.25, h * 0.14, 5.5, 1, 0, 5);
    addFlower(buckets, -w * 0.25, h * 0.14, 5.5, 1, 0, 5);
    if (variant % 2 === 0) {
      addDiamondBead(buckets, 0, midP.x, midP.y - 7, 4.5, 5.5);
    }
  }

  // Optional Kundan Diamond Jali / Butti back fill scatter
  if (!isFront && (variant === 5 || variant === 6 || variant === 14 || variant === 18)) {
    const jaliW = w * 0.26;
    const jaliH = h * 0.26;
    for (let gx = -1; gx <= 1; gx++) {
      for (let gy = -1; gy <= 1; gy++) {
        const bx = gx * jaliW * 0.52;
        const by = h * 0.04 + gy * jaliH * 0.48;
        if (variant === 5 || variant === 14) {
          addDiamondBead(buckets, 3, bx, by, 3.8, 3.8);
        } else {
          addFlower(buckets, bx, by, 4.0, 1, 0, 5);
        }
      }
    }
  }
}

function drawSleeveEmblem(
  buckets: ColorBucket[],
  strId: string,
  styleIdx: number,
  w: number,
  h: number,
  isRight: boolean,
) {
  const hw = w * 0.45;
  const hh = h * 0.42;
  const sign = isRight ? -1 : 1;

  // 1. Cuff Border Band at bottom y = -hh * 0.85 .. -hh * 0.42
  const cuffY0 = -hh * 0.84;
  const cuffY1 = -hh * 0.46;
  addOpenSatin(buckets, 0, [{ x: -hw, y: cuffY0 }, { x: hw, y: cuffY0 }], 2.8, 0.45);
  addOpenSatin(buckets, 0, [{ x: -hw, y: cuffY1 }, { x: hw, y: cuffY1 }], 2.4, 0.45);

  // Cuff scallop wavy lower rim
  const wave: Pt[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const x = -hw + t * hw * 2;
    const y = cuffY0 - 3.5 - Math.abs(Math.sin(t * Math.PI * 6)) * 4.5;
    wave.push({ x, y });
  }
  addOpenSatin(buckets, styleIdx % 2 === 0 ? 1 : 3, wave, 1.5, 0.48);

  // Border row flowers / diamonds inside cuff band
  for (let i = -3; i <= 3; i++) {
    const x = (i / 3.4) * hw;
    const cy = (cuffY0 + cuffY1) * 0.5;
    if (styleIdx % 3 === 0) {
      addFlower(buckets, x, cy, 6.2, 1, 0, 6);
    } else if (styleIdx % 3 === 1) {
      addDiamondBead(buckets, 2, x, cy, 5.2, 4.8);
    } else {
      addPaisleyDrop(buckets, x, cy, 9.5, sign * 0.35, 1, sign);
    }
  }

  // 2. Main Sleeve Body Architecture above cuff (arm cap arch / jali / dome / hanging bells)
  if (strId === "full_jali" || strId === "checkered_maggam") {
    const cols = 4;
    for (let c = -cols; c <= cols; c++) {
      const x0 = (c / cols) * hw * 0.85;
      addOpenSatin(buckets, 2, [{ x: x0 - 16, y: cuffY1 }, { x: x0 + 16, y: hh * 0.85 }], 1.35, 0.52);
      addOpenSatin(buckets, 2, [{ x: x0 + 16, y: cuffY1 }, { x: x0 - 16, y: hh * 0.85 }], 1.35, 0.52);
    }
    addFlower(buckets, 0, hh * 0.25, 11, 1, 0, 8);
  } else if (strId === "peacock_dome" || strId === "doli_arch" || strId === "temple_arch") {
    // Upper Arch over Sleeve Cap
    const arch: Pt[] = [];
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * Math.PI;
      arch.push({ x: -Math.cos(a) * hw * 0.62, y: cuffY1 + Math.sin(a) * (hh * 1.18) });
    }
    addOpenSatin(buckets, 0, arch, 2.6, 0.46);
    if (strId === "temple_arch") {
      // Twin temple pillars & gopuram top
      addOpenSatin(buckets, 2, [{ x: -hw * 0.35, y: cuffY1 }, { x: -hw * 0.35, y: hh * 0.5 }], 2.0, 0.48);
      addOpenSatin(buckets, 2, [{ x: hw * 0.35, y: cuffY1 }, { x: hw * 0.35, y: hh * 0.5 }], 2.0, 0.48);
    }
    addFlower(buckets, 0, hh * 0.14, 12, 1, 0, 8);
    addPaisleyDrop(buckets, -hw * 0.48, hh * 0.08, 12, sign * 0.4, 2, sign);
    addPaisleyDrop(buckets, hw * 0.48, hh * 0.08, 12, -sign * 0.4, 2, -sign);
  } else if (strId === "jhumka_hang" || strId === "bell_vine_cuff") {
    // Hanging Jhumka bell motifs above cuff + upper creeper
    for (const bx of [-hw * 0.45, 0, hw * 0.45]) {
      const dome = generateTatamiPolygonPath(
        [
          { x: bx - 9, y: cuffY1 + 14 },
          { x: bx + 9, y: cuffY1 + 14 },
          { x: bx, y: cuffY1 + 28 },
        ],
        45,
        0.52,
        2.3,
      );
      buckets[1].paths.push(dome);
      addDiamondBead(buckets, 0, bx, cuffY1 + 32, 3.5, 4.2);
    }
  } else if (strId === "diagonal_vine" || strId === "elephant_kalka") {
    const diag: Pt[] = [
      { x: -hw * 0.65 * sign, y: cuffY1 + 4 },
      { x: -hw * 0.1 * sign, y: hh * 0.2 },
      { x: hw * 0.5 * sign, y: hh * 0.72 },
    ];
    addOpenSatin(buckets, 2, diag, 2.0, 0.48);
    for (const p of diag) {
      addFlower(buckets, p.x, p.y, 7.5, 1, 0, 6);
    }
  } else {
    // Central lotus pond medallion + floating sleeve cap butti scatter
    addFlower(buckets, 0, hh * 0.18, 14, 1, 0, 8);
    for (const [bx, by] of [[-hw * 0.55, hh * 0.18], [hw * 0.55, hh * 0.18], [-hw * 0.28, hh * 0.58], [hw * 0.28, hh * 0.58]]) {
      addDiamondBead(buckets, styleIdx % 2 === 0 ? 0 : 2, bx, by, 4.2, 5.2);
    }
  }
}

export function drawLibraryBlousePart(
  buckets: ColorBucket[],
  subId: string,
  w: number,
  h: number,
): boolean {
  if (subId.startsWith("bl_back:")) {
    const [, cutId, vStr] = subId.split(":");
    const v = Number(vStr) || 0;
    const curve = buildNeckCurvePoints(cutId, w, h, false);
    drawNecklineOrnaments(buckets, curve, v, w, h, false);
    return true;
  }
  if (subId.startsWith("bl_front:")) {
    const [, cutId, vStr] = subId.split(":");
    const v = Number(vStr) || 0;
    const curve = buildNeckCurvePoints(cutId, w, h, true);
    drawNecklineOrnaments(buckets, curve, v, w, h, true);
    return true;
  }
  if (subId.startsWith("bl_sleft:") || subId.startsWith("bl_sright:")) {
    const isRight = subId.startsWith("bl_sright:");
    const [, strId, sStr] = subId.split(":");
    const s = Number(sStr) || 0;
    drawSleeveEmblem(buckets, strId, s, w, h, isRight);
    return true;
  }
  return false;
}
