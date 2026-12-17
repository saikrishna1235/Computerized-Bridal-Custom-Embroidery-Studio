import { useEffect, useMemo, useState } from "react";
import {
  getAllVisualElementCards,
  getCachedElementThumb,
  type SelectedInquiryItem,
  type VisualElementCardData,
} from "../catalog/showcaseData";
import type { CanvasPaletteGroup } from "../digitizer/CanvasElementLibrary";

interface VisualElementsGalleryProps {
  onEnquireItem: (item: SelectedInquiryItem) => void;
  onAddToBasket: (item: SelectedInquiryItem) => void;
  selectedCodes: Set<string>;
}

const SECTION_TABS: Array<{ id: "all" | CanvasPaletteGroup; label: string }> = [
  { id: "all", label: "All Visual Elements" },
  { id: "blouse_back", label: "Blouse Back" },
  { id: "blouse_front", label: "Blouse Front" },
  { id: "sleeve_left", label: "Left Sleeve" },
  { id: "sleeve_right", label: "Right Sleeve" },
  { id: "symbols", label: "Symbols" },
  { id: "frames", label: "Frames" },
  { id: "decor", label: "Decor" },
  { id: "text", label: "Text & Monograms" },
];

const GROUP_DISPLAY: Record<CanvasPaletteGroup, string> = {
  blouse_back: "Blouse Back Neck",
  blouse_front: "Blouse Front Neck",
  sleeve_left: "Left Sleeve",
  sleeve_right: "Right Sleeve",
  symbols: "Symbol / Motif",
  frames: "Badge / Border Frame",
  decor: "Ornamental Decor",
  text: "Satin Text / Monogram",
};

export function VisualElementsGallery({
  onEnquireItem,
  onAddToBasket,
  selectedCodes,
}: VisualElementsGalleryProps) {
  const allElements = useMemo(() => getAllVisualElementCards(), []);
  const [activeTab, setActiveTab] = useState<"all" | CanvasPaletteGroup>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(24);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [zoomItem, setZoomItem] = useState<VisualElementCardData | null>(null);

  const counts = useMemo(() => {
    const map: Record<CanvasPaletteGroup, number> = {
      blouse_back: 0,
      blouse_front: 0,
      sleeve_left: 0,
      sleeve_right: 0,
      symbols: 0,
      frames: 0,
      decor: 0,
      text: 0,
    };
    for (const el of allElements) map[el.group]++;
    return map;
  }, [allElements]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allElements.filter((el) => {
      if (activeTab !== "all" && el.group !== activeTab) return false;
      if (!q) return true;
      return (
        el.label.toLowerCase().includes(q) ||
        el.code.toLowerCase().includes(q) ||
        GROUP_DISPLAY[el.group].toLowerCase().includes(q)
      );
    });
  }, [allElements, activeTab, query]);

  const visibleCards = useMemo(() => filtered.slice(0, limit), [filtered, limit]);

  // Progressive non-blocking thumbnail generation for currently displayed cards
  useEffect(() => {
    const missing = visibleCards.filter((item) => !thumbs[item.code]);
    if (missing.length === 0) return;

    let cancelled = false;
    let idx = 0;
    const batch = 8;
    let rafId = 0;

    const tick = () => {
      if (cancelled) return;
      const updates: Record<string, string> = {};
      const end = Math.min(idx + batch, missing.length);
      for (; idx < end; idx++) {
        const el = missing[idx];
        const url = getCachedElementThumb(el);
        if (url) updates[el.code] = url;
      }
      setThumbs((prev) => ({ ...prev, ...updates }));
      if (idx < missing.length) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [visibleCards, thumbs]);

  const toInquiry = (el: VisualElementCardData): SelectedInquiryItem => ({
    code: el.code,
    title: el.label,
    category: GROUP_DISPLAY[el.group],
    specs: `${el.defaultW} × ${el.defaultH} mm`,
    thumbUrl: thumbs[el.code] || getCachedElementThumb(el),
  });

  return (
    <section id="visual-elements" className="section-block container">
      <div className="section-header">
        <div>
          <h2 className="section-title">
            Complete Visual Embroidery Elements Library ({allElements.length.toLocaleString()} Designs)
          </h2>
          <p className="section-desc">
            Every blouse part (Back, Front, Left &amp; Right Sleeves), symbol, frame, ornament, and monogram available at Sri Raja Rajeshwara. Pick &amp; mix elements into your custom order!
          </p>
        </div>
        <input
          type="text"
          className="search-box"
          placeholder={`Search all ${allElements.length.toLocaleString()} elements (matka, peacock, mandala, jhumka, lotus, bride)...`}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(24);
          }}
        />
      </div>

      <div className="pill-row" style={{ marginBottom: 18 }}>
        {SECTION_TABS.map((t) => {
          const count = t.id === "all" ? allElements.length : counts[t.id];
          return (
            <button
              key={t.id}
              type="button"
              className={`pill ${activeTab === t.id ? "pill-active" : ""}`}
              onClick={() => {
                setActiveTab(t.id);
                setLimit(24);
              }}
            >
              {t.label} ({count.toLocaleString()})
            </button>
          );
        })}
      </div>

      <div className="modular-grid-4">
        {visibleCards.map((el) => {
          const imgUrl = thumbs[el.code];
          const isSaved = selectedCodes.has(el.code);
          return (
            <article key={el.code} className="modular-card">
              <div
                className="card-media card-media-contain"
                style={{ cursor: "pointer" }}
                onClick={() => setZoomItem(el)}
              >
                {imgUrl ? (
                  <img src={imgUrl} alt={el.label} loading="lazy" />
                ) : (
                  <span style={{ color: "#fde68a", fontSize: 11.5 }}>Loading stitch card…</span>
                )}
                <span className="card-code-badge">{el.code}</span>
              </div>

              <div className="card-body">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--brand-gold)" }}>
                    {GROUP_DISPLAY[el.group]}
                  </span>
                  <span className="card-price-tag">Price: ₹ XXX</span>
                </div>

                <h3 className="card-title" style={{ fontSize: 14 }}>
                  {el.label}
                </h3>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="card-sub">
                    Approx {el.defaultW} × {el.defaultH} mm
                  </span>
                  <div className="swatch-row">
                    {el.defaultColors.map((hx, i) => (
                      <span key={i} className="swatch-dot" style={{ backgroundColor: hx }} />
                    ))}
                  </div>
                </div>

                <div className="card-actions">
                  <button
                    type="button"
                    className={`btn btn-sm ${isSaved ? "btn-gold" : ""}`}
                    onClick={() => onAddToBasket(toInquiry(el))}
                  >
                    {isSaved ? "✓ Saved" : "+ Mix & Save"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onEnquireItem(toInquiry(el))}
                  >
                    Enquire
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {visibleCards.length < filtered.length && (
        <div style={{ textAlign: "center", marginTop: 20, display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setLimit((n) => Math.min(filtered.length, n + 48))}
          >
            Showing {visibleCards.length} of {filtered.length.toLocaleString()} · Load +48 More
          </button>
          {filtered.length <= 260 && (
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => setLimit(filtered.length)}
            >
              View All {filtered.length} in Section
            </button>
          )}
        </div>
      )}

      {zoomItem && (
        <div className="modal-backdrop" onClick={() => setZoomItem(null)}>
          <div className="modal-card" style={{ width: "min(520px, 100%)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
              <div>
                <span className="card-price-tag">{zoomItem.code} · Price: ₹ XXX</span>
                <h3 style={{ margin: "6px 0 2px", color: "var(--brand-primary)" }}>{zoomItem.label}</h3>
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                  {GROUP_DISPLAY[zoomItem.group]} · {zoomItem.defaultW} × {zoomItem.defaultH} mm
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setZoomItem(null)}>
                ✕ Close
              </button>
            </div>
            <div className="card-media card-media-contain" style={{ borderRadius: 12, marginBottom: 14 }}>
              <img
                src={thumbs[zoomItem.code] || getCachedElementThumb(zoomItem)}
                alt={zoomItem.label}
                style={{ maxHeight: 240 }}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => {
                  onAddToBasket(toInquiry(zoomItem));
                  setZoomItem(null);
                }}
              >
                + Add to Custom Mix
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const itm = toInquiry(zoomItem);
                  setZoomItem(null);
                  onEnquireItem(itm);
                }}
              >
                Request Price &amp; Order →
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
