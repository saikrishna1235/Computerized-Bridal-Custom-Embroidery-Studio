import {
  DEFAULT_COMMERCIAL_OPTIONS,
  generateCommercialProductEmbroidery,
} from "../digitizer/CommercialProductsGenerator";
import {
  COMMERCIAL_TEMPLATE_CATALOG,
  type CommercialCategory,
  type CommercialTemplateSpec,
} from "../digitizer/CommercialCatalog";
import {
  buildAllShapePaletteItems,
  renderShapeThumbnailDataUrl,
  type CanvasShapePaletteItem,
} from "../digitizer/CustomCanvasComposer";

export interface SelectedInquiryItem {
  code: string;
  title: string;
  category: string;
  specs: string;
  thumbUrl?: string;
}

export interface CommercialCatalogCardData extends CommercialTemplateSpec {
  code: string;
}

export interface VisualElementCardData extends CanvasShapePaletteItem {
  code: string;
  index: number;
}

export const COMMERCIAL_CARDS: CommercialCatalogCardData[] = COMMERCIAL_TEMPLATE_CATALOG.map(
  (tpl, idx) => ({
    ...tpl,
    code: `SRR-COM-${String(idx + 1).padStart(3, "0")}`,
  }),
);

let CACHED_ELEMENT_CARDS: VisualElementCardData[] | null = null;

export function getAllVisualElementCards(): VisualElementCardData[] {
  if (CACHED_ELEMENT_CARDS) return CACHED_ELEMENT_CARDS;
  const raw = buildAllShapePaletteItems();
  CACHED_ELEMENT_CARDS = raw.map((item, idx) => ({
    ...item,
    index: idx,
    code: `SRR-EL-${String(idx + 1).padStart(4, "0")}`,
  }));
  return CACHED_ELEMENT_CARDS;
}

const COMMERCIAL_THUMB_CACHE = new Map<string, string>();
const ELEMENT_THUMB_CACHE = new Map<string, string>();

export function getCachedElementThumb(item: CanvasShapePaletteItem): string {
  const key = `${item.kind}:${item.subId}`;
  const hit = ELEMENT_THUMB_CACHE.get(key);
  if (hit) return hit;
  const url = renderShapeThumbnailDataUrl(item, 92);
  if (url) ELEMENT_THUMB_CACHE.set(key, url);
  return url;
}

export async function renderCommercialTemplateThumb(
  tpl: CommercialTemplateSpec,
  customText?: string,
  customColors?: [string, string, string, string],
): Promise<string> {
  const textVal = customText !== undefined ? customText : tpl.defText;
  const colorsVal = customColors ?? tpl.colors;
  const cacheKey = `${tpl.id}|${textVal}|${colorsVal.join(",")}`;
  const hit = COMMERCIAL_THUMB_CACHE.get(cacheKey);
  if (hit) return hit;

  const design = await generateCommercialProductEmbroidery({
    ...DEFAULT_COMMERCIAL_OPTIONS,
    category: tpl.category,
    subStyle: tpl.id,
    widthMm: tpl.defW,
    heightMm: tpl.defH,
    primaryText: textVal,
    secondaryText: tpl.defSub,
    colors: colorsVal,
    batchGrid: "1x1",
  });

  if (typeof document === "undefined") return "";
  const w = 260;
  const h = 190;
  const cvs = document.createElement("canvas");
  cvs.width = w;
  cvs.height = h;
  const ctx = cvs.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#191420";
  ctx.fillRect(0, 0, w, h);

  // Subtle silk weave lines
  ctx.strokeStyle = "rgba(255, 240, 210, 0.04)";
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const dw = Math.max(design.metadata.width, 16);
  const dh = Math.max(design.metadata.height, 16);
  const scale = Math.min((w - 28) / dw, (h - 28) / dh);
  const cx = w * 0.5;
  const cy = h * 0.5;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1.1, 0.36 * scale);
  let curC = -1;
  let open = false;
  for (const s of design.stitches) {
    if (s.type === "normal") {
      if (!open || s.colorIndex !== curC) {
        if (open) ctx.stroke();
        curC = s.colorIndex;
        ctx.strokeStyle = design.colors[curC]?.hex ?? "#E5B828";
        ctx.beginPath();
        ctx.moveTo(cx + s.x0 * scale, cy - s.y0 * scale);
        ctx.lineTo(cx + s.x * scale, cy - s.y * scale);
        open = true;
      } else {
        ctx.lineTo(cx + s.x * scale, cy - s.y * scale);
      }
    } else if (open) {
      ctx.stroke();
      open = false;
    }
  }
  if (open) ctx.stroke();

  const url = cvs.toDataURL("image/png");
  COMMERCIAL_THUMB_CACHE.set(cacheKey, url);
  return url;
}

export const COMMERCIAL_CATEGORY_LABELS: Record<CommercialCategory, string> = {
  corporate_badge: "Badges & Uniforms",
  repeat_border: "Saree & Dupatta Borders",
  mens_ethnic: "Men's Kurta & Sherwani",
  kids_keepsake: "Kids & Baby Hoops",
  home_decor: "Home, Cushions & Car",
  boutique_addons: "Caps, Bags & Boutiques",
};
