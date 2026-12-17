import { useState } from "react";
import { LUXURY_BLOUSE_COLLECTIONS, type LuxuryBlouseCollection } from "../core/blouseCollections";
import type { SelectedInquiryItem } from "../catalog/showcaseData";

interface BridalBlouseGalleryProps {
  onEnquireItem: (item: SelectedInquiryItem) => void;
  onAddToBasket: (item: SelectedInquiryItem) => void;
}

const PIECE_TABS = [
  { id: "Back_Neck", label: "Back Neck" },
  { id: "Front_Neck", label: "Front Neck" },
  { id: "Sleeve_Left", label: "Left Sleeve" },
  { id: "Sleeve_Right", label: "Right Sleeve" },
] as const;

export function BridalBlouseGallery({ onEnquireItem, onAddToBasket }: BridalBlouseGalleryProps) {
  const [quickView, setQuickView] = useState<LuxuryBlouseCollection | null>(null);
  const [activePieces, setActivePieces] = useState<Record<string, string>>({});
  const [neckFilter, setNeckFilter] = useState<string>("all");

  const neckOptions = ["all", "U-Neck", "Round Neck", "V-Neck", "Square Neck", "Boat-Round", "Jharokha Keyhole"];
  const visible = LUXURY_BLOUSE_COLLECTIONS.filter(
    (c) => neckFilter === "all" || c.neckShape.toLowerCase().includes(neckFilter.toLowerCase()),
  );

  const toInquiry = (col: LuxuryBlouseCollection): SelectedInquiryItem => ({
    code: `SRR-BRIDAL-${col.id.slice(0, 2)}`,
    title: col.shortTitle.replace(/^\d+\s*·\s*/, ""),
    category: "4-Piece Bridal Silk Blouse",
    specs: `${col.neckShape} · ${col.fabricName} · ${col.subtitle}`,
    thumbUrl: `${col.sampleBasePath}/Back_Neck.png`,
  });

  return (
    <section id="bridal-blouses" className="section-block container">
      <div className="section-header">
        <div>
          <h2 className="section-title">Signature Bridal &amp; Silk Blouse Collections ({LUXURY_BLOUSE_COLLECTIONS.length} Sets)</h2>
          <p className="section-desc">
            Full 4-piece computerized Zari &amp; Maggam-style sets (Back Neck, Front Neck, Left &amp; Right Sleeves). Custom stitched to your saree color.
          </p>
        </div>
        <div className="pill-row">
          {neckOptions.map((n) => (
            <button
              key={n}
              type="button"
              className={`pill ${neckFilter === n ? "pill-active" : ""}`}
              onClick={() => setNeckFilter(n)}
            >
              {n === "all" ? `All (${LUXURY_BLOUSE_COLLECTIONS.length})` : n}
            </button>
          ))}
        </div>
      </div>

      <div className="modular-grid-3">
        {visible.map((col, idx) => {
          const pieceKey = activePieces[col.id] ?? "Back_Neck";
          const code = `SRR-BRIDAL-${String(idx + 1).padStart(2, "0")}`;
          return (
            <article key={col.id} className="modular-card">
              <div className="card-media card-media-contain" style={{ backgroundColor: col.fabricHex }}>
                <img
                  src={`${col.sampleBasePath}/${pieceKey}.png`}
                  alt={`${col.shortTitle} ${pieceKey}`}
                  loading="lazy"
                />
                <span className="card-code-badge">{code}</span>
              </div>
              <div className="card-body">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--brand-gold)" }}>
                    {col.neckShape} · 4-Piece Set
                  </span>
                  <span className="card-price-tag">Price: ₹ XXX</span>
                </div>

                <h3 className="card-title">{col.shortTitle}</h3>
                <div className="card-sub">{col.subtitle}</div>
                <div className="card-sub">
                  Fabric Shade: <strong>{col.fabricName}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 2 }}>
                  <div className="swatch-row" title="Recommended Zari & Resham Threads">
                    {col.threadColors.map((hex, i) => (
                      <span key={i} className="swatch-dot" style={{ backgroundColor: hex }} />
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 4 }}>
                    {PIECE_TABS.map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => setActivePieces((prev) => ({ ...prev, [col.id]: pt.id }))}
                        style={{
                          padding: "2px 6px",
                          fontSize: 10.5,
                          fontWeight: 600,
                          borderRadius: 5,
                          border: pieceKey === pt.id ? "1px solid var(--brand-primary)" : "1px solid var(--border-card)",
                          background: pieceKey === pt.id ? "var(--brand-primary)" : "var(--bg-page)",
                          color: pieceKey === pt.id ? "#fff" : "var(--text-muted)",
                          cursor: "pointer",
                        }}
                      >
                        {pt.id === "Back_Neck" ? "Back" : pt.id === "Front_Neck" ? "Front" : pt.id === "Sleeve_Left" ? "L Slv" : "R Slv"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="card-actions">
                  <button type="button" className="btn btn-sm" onClick={() => setQuickView(col)}>
                    View 4 Pieces
                  </button>
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    onClick={() => onAddToBasket(toInquiry(col))}
                  >
                    + Save
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onEnquireItem(toInquiry(col))}
                  >
                    Order Now
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Quick View Modal showing all 4 Bridal Blouse Parts */}
      {quickView && (
        <div className="modal-backdrop" onClick={() => setQuickView(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
              <div>
                <span className="card-price-tag" style={{ marginBottom: 6 }}>
                  {quickView.neckShape} · Price: ₹ XXX
                </span>
                <h3 style={{ margin: "4px 0 2px", fontSize: 20, color: "var(--brand-primary)" }}>
                  {quickView.shortTitle}
                </h3>
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  {quickView.subtitle} · Recommended Silk: <strong>{quickView.fabricName}</strong>
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setQuickView(null)}>
                ✕ Close
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
              {PIECE_TABS.map((pt) => (
                <div
                  key={pt.id}
                  style={{
                    borderRadius: 12,
                    overflow: "hidden",
                    border: "1px solid var(--border-card)",
                    background: quickView.fabricHex,
                  }}
                >
                  <div style={{ padding: "6px 10px", background: "rgba(0,0,0,0.45)", color: "#fde68a", fontSize: 12, fontWeight: 700 }}>
                    {pt.label}
                  </div>
                  <img
                    src={`${quickView.sampleBasePath}/${pt.id}.png`}
                    alt={`${quickView.shortTitle} ${pt.label}`}
                    style={{ width: "100%", height: 210, objectFit: "contain", display: "block" }}
                  />
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 16, flexWrap: "wrap" }}>
              <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                Customizations available: Match your Saree Border Colors · Adjust Neck Depth &amp; Sleeve Length
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    onAddToBasket(toInquiry(quickView));
                    setQuickView(null);
                  }}
                >
                  + Add to Inquiry List
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const item = toInquiry(quickView);
                    setQuickView(null);
                    onEnquireItem(item);
                  }}
                >
                  Enquire / Order This Set →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
