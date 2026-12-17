import { useEffect, useMemo, useRef, useState } from "react";
import {
  COMMERCIAL_CARDS,
  COMMERCIAL_CATEGORY_LABELS,
  renderCommercialTemplateThumb,
  type CommercialCatalogCardData,
  type SelectedInquiryItem,
} from "../catalog/showcaseData";
import { CATEGORY_META, type CommercialCategory } from "../digitizer/CommercialCatalog";

interface CommercialDesignGridProps {
  onEnquireItem: (item: SelectedInquiryItem) => void;
  onAddToBasket: (item: SelectedInquiryItem) => void;
}

export function CommercialDesignGrid({ onEnquireItem, onAddToBasket }: CommercialDesignGridProps) {
  const [cat, setCat] = useState<"all" | CommercialCategory>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(12);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [quickCard, setQuickCard] = useState<CommercialCatalogCardData | null>(null);
  const [previewText, setPreviewText] = useState("");
  const [customThumb, setCustomThumb] = useState("");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return COMMERCIAL_CARDS.filter((c) => {
      if (cat !== "all" && c.category !== cat) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.subtitleTag.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.defText.toLowerCase().includes(q)
      );
    });
  }, [cat, query]);

  const windowItems = useMemo(() => filtered.slice(0, limit), [filtered, limit]);

  useEffect(() => {
    let cancelled = false;
    const missing = windowItems.filter((item) => !thumbs[item.id]);
    if (missing.length === 0) return;

    (async () => {
      for (const item of missing) {
        if (cancelled) return;
        try {
          const url = await renderCommercialTemplateThumb(item);
          if (!cancelled && mountedRef.current && url) {
            setThumbs((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: url }));
          }
        } catch {
          // Ignore individual preview errors cleanly
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [windowItems, thumbs]);

  useEffect(() => {
    if (!quickCard) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const url = await renderCommercialTemplateThumb(quickCard, previewText);
      if (!cancelled) setCustomThumb(url);
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [quickCard, previewText]);

  const toInquiry = (c: CommercialCatalogCardData, customName?: string): SelectedInquiryItem => ({
    code: c.code,
    title: c.name,
    category: COMMERCIAL_CATEGORY_LABELS[c.category],
    specs: `${c.defW}×${c.defH} mm · ${c.subtitleTag}${customName ? ` · Custom Name: ${customName}` : ""}`,
    thumbUrl: thumbs[c.id],
  });

  return (
    <section id="business-designs" className="section-block container">
      <div className="section-header">
        <div>
          <h2 className="section-title">Custom Apparel, Saree Borders &amp; Business Designs ({COMMERCIAL_CARDS.length} Collections)</h2>
          <p className="section-desc">
            School &amp; corporate uniform badges, running saree borders, men&apos;s sherwani collars, kids gifts, home cushions &amp; boutique caps.
          </p>
        </div>
        <input
          type="text"
          className="search-box"
          placeholder="Search 120 ready styles (e.g. peacock, school, kurta, lotus, chef, bag)..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(12);
          }}
        />
      </div>

      <div className="pill-row" style={{ marginBottom: 18 }}>
        <button
          type="button"
          className={`pill ${cat === "all" ? "pill-active" : ""}`}
          onClick={() => {
            setCat("all");
            setLimit(12);
          }}
        >
          All ({COMMERCIAL_CARDS.length})
        </button>
        {CATEGORY_META.map((m) => {
          const count = COMMERCIAL_CARDS.filter((x) => x.category === m.id).length;
          return (
            <button
              key={m.id}
              type="button"
              className={`pill ${cat === m.id ? "pill-active" : ""}`}
              onClick={() => {
                setCat(m.id);
                setLimit(12);
              }}
            >
              {m.shortLabel} ({count})
            </button>
          );
        })}
      </div>

      <div className="modular-grid-4">
        {windowItems.map((card) => (
          <article key={card.id} className="modular-card">
            <div className="card-media card-media-contain">
              {thumbs[card.id] ? (
                <img src={thumbs[card.id]} alt={card.name} loading="lazy" />
              ) : (
                <span style={{ color: "#fde68a", fontSize: 12 }}>Rendering embroidery preview…</span>
              )}
              <span className="card-code-badge">{card.code}</span>
            </div>
            <div className="card-body">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--brand-gold)" }}>
                  {card.defW} × {card.defH} mm
                </span>
                <span className="card-price-tag">Price: ₹ XXX</span>
              </div>
              <h3 className="card-title">{card.name}</h3>
              <div className="card-sub">
                {COMMERCIAL_CATEGORY_LABELS[card.category]} · {card.subtitleTag}
              </div>
              <div className="swatch-row">
                {card.colors.map((hex, i) => (
                  <span key={i} className="swatch-dot" style={{ backgroundColor: hex }} />
                ))}
              </div>
              <div className="card-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setQuickCard(card);
                    setPreviewText(card.defText);
                    setCustomThumb(thumbs[card.id] ?? "");
                  }}
                >
                  Customize
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onEnquireItem(toInquiry(card))}
                >
                  Enquire
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {windowItems.length < filtered.length && (
        <div style={{ textAlign: "center", marginTop: 18, display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-gold" onClick={() => setLimit((n) => n + 24)}>
            Showing {windowItems.length} of {filtered.length} · Load +24 More
          </button>
          <button type="button" className="btn" onClick={() => setLimit(filtered.length)}>
            Show All {filtered.length} Collections
          </button>
        </div>
      )}

      {quickCard && (
        <div className="modal-backdrop" onClick={() => setQuickCard(null)}>
          <div className="modal-card" style={{ width: "min(620px, 100%)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
              <div>
                <span className="card-price-tag">{quickCard.code} · Price: ₹ XXX</span>
                <h3 style={{ margin: "6px 0 2px", color: "var(--brand-primary)" }}>{quickCard.name}</h3>
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                  {COMMERCIAL_CATEGORY_LABELS[quickCard.category]} · Standard Size {quickCard.defW} × {quickCard.defH} mm
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setQuickCard(null)}>
                ✕ Close
              </button>
            </div>

            <div className="card-media card-media-contain" style={{ borderRadius: 12, marginBottom: 14 }}>
              {customThumb ? (
                <img src={customThumb} alt={quickCard.name} style={{ maxHeight: 230 }} />
              ) : (
                <span style={{ color: "#fde68a" }}>Updating preview…</span>
              )}
            </div>

            {quickCard.category !== "repeat_border" && (
              <div style={{ marginBottom: 14 }}>
                <label className="field-label">Test Your Own Name / School / Brand Text</label>
                <input
                  type="text"
                  className="field-input"
                  maxLength={18}
                  value={previewText}
                  onChange={(e) => setPreviewText(e.target.value)}
                  placeholder="Enter custom embroidery text..."
                />
              </div>
            )}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onAddToBasket(toInquiry(quickCard, previewText));
                  setQuickCard(null);
                }}
              >
                + Save to Inquiry List
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const itm = toInquiry(quickCard, previewText);
                  setQuickCard(null);
                  onEnquireItem(itm);
                }}
              >
                Order This Design →
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
