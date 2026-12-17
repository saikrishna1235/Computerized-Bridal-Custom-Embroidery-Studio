import { useMemo, useState } from "react";
import { COMMERCIAL_CARDS, getAllVisualElementCards, type SelectedInquiryItem } from "./catalog/showcaseData";
import { BridalBlouseGallery } from "./components/BridalBlouseGallery";
import { CommercialDesignGrid } from "./components/CommercialDesignGrid";
import { ContactOrderSection } from "./components/ContactOrderSection";
import { VisualElementsGallery } from "./components/VisualElementsGallery";
import { LUXURY_BLOUSE_COLLECTIONS } from "./core/blouseCollections";

export function App() {
  const allElements = useMemo(() => getAllVisualElementCards(), []);
  const totalDesigns = allElements.length + COMMERCIAL_CARDS.length + LUXURY_BLOUSE_COLLECTIONS.length;

  const [selectedBasket, setSelectedBasket] = useState<SelectedInquiryItem[]>([]);
  const [focusedItem, setFocusedItem] = useState<SelectedInquiryItem | null>(null);

  const selectedCodes = useMemo(
    () => new Set(selectedBasket.map((i) => i.code)),
    [selectedBasket],
  );

  const scrollToContact = () => {
    document.getElementById("contact-order")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleEnquireItem = (item: SelectedInquiryItem) => {
    setFocusedItem(item);
    setSelectedBasket((prev) => (prev.some((x) => x.code === item.code) ? prev : [...prev, item]));
    scrollToContact();
  };

  const handleAddToBasket = (item: SelectedInquiryItem) => {
    setSelectedBasket((prev) =>
      prev.some((x) => x.code === item.code)
        ? prev.filter((x) => x.code !== item.code)
        : [...prev, item],
    );
  };

  return (
    <div>
      {/* Header Navigation */}
      <header className="site-header">
        <div className="container header-inner">
          <a href="#top" className="brand-lockup">
            <div className="brand-crest">SRR</div>
            <div>
              <h1 className="brand-title">Sri Raja Rajeshwara</h1>
              <div className="brand-sub">Computerized Bridal &amp; Custom Embroidery Studio</div>
            </div>
          </a>

          <nav className="nav-links" aria-label="Main sections">
            <a href="#bridal-blouses" className="nav-link">
              Bridal Blouses ({LUXURY_BLOUSE_COLLECTIONS.length})
            </a>
            <a href="#business-designs" className="nav-link">
              Business &amp; Apparel ({COMMERCIAL_CARDS.length})
            </a>
            <a href="#visual-elements" className="nav-link">
              {allElements.length.toLocaleString()} Visual Elements
            </a>
            <a href="#contact-order" className="nav-link">
              Contact &amp; Order
            </a>
            <button type="button" className="btn btn-primary btn-sm" onClick={scrollToContact}>
              Book Custom Order {selectedBasket.length > 0 ? `(${selectedBasket.length})` : ""}
            </button>
          </nav>
        </div>
      </header>

      {/* Hero Showcase Banner */}
      <main id="top">
        <section className="container">
          <div className="hero-banner">
            <div>
              <span className="hero-badge">Sri Raja Rajeshwara Computerized Embroidery</span>
              <h2 style={{ margin: "12px 0 10px", fontSize: "clamp(24px, 3.2vw, 36px)", lineHeight: 1.18 }}>
                Custom Bridal Silk Blouses, Zari Saree Borders &amp; Bulk Embroidery
              </h2>
              <p style={{ margin: "0 0 18px", color: "rgba(255, 250, 240, 0.9)", fontSize: 14.5 }}>
                Explore our complete computerized stitch lookbook — from signature 4-piece Pattu bridal blouses to{" "}
                <strong>{allElements.length.toLocaleString()} mix-and-match necklines, sleeves, symbols &amp; monograms</strong>. Select any design cards and request your custom quote directly.
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <a href="#bridal-blouses" className="btn btn-gold">
                  Explore {LUXURY_BLOUSE_COLLECTIONS.length} Bridal Sets
                </a>
                <a href="#visual-elements" className="btn" style={{ background: "rgba(255,255,255,0.12)", color: "#fff", borderColor: "rgba(253,230,138,0.4)" }}>
                  Browse All {allElements.length.toLocaleString()} Design Elements
                </a>
                <a href="#contact-order" className="btn" style={{ background: "rgba(255,255,255,0.12)", color: "#fff", borderColor: "rgba(253,230,138,0.4)" }}>
                  Upload Logo / Order Form →
                </a>
              </div>
            </div>

            <div className="hero-stats">
              <div className="hero-stat-card">
                <div className="hero-stat-num">{totalDesigns.toLocaleString()}+</div>
                <div className="hero-stat-label">Total Showcase Designs</div>
              </div>
              <div className="hero-stat-card">
                <div className="hero-stat-num">11 Sets</div>
                <div className="hero-stat-label">4-Piece Bridal Silk Blouses</div>
              </div>
              <div className="hero-stat-card">
                <div className="hero-stat-num">{allElements.length.toLocaleString()}</div>
                <div className="hero-stat-label">Blouse Parts, Motifs &amp; Text</div>
              </div>
              <div className="hero-stat-card">
                <div className="hero-stat-num">₹ XXX</div>
                <div className="hero-stat-label">Custom Quote per Cloth &amp; Work</div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 1: 11 4-Piece Bridal Silk Blouses */}
        <BridalBlouseGallery
          onEnquireItem={handleEnquireItem}
          onAddToBasket={handleAddToBasket}
        />

        {/* Section 2: 120 Ready Commercial Collections */}
        <CommercialDesignGrid
          onEnquireItem={handleEnquireItem}
          onAddToBasket={handleAddToBasket}
        />

        {/* Section 3: ALL 1,778 Visual Embroidery Elements */}
        <VisualElementsGallery
          onEnquireItem={handleEnquireItem}
          onAddToBasket={handleAddToBasket}
          selectedCodes={selectedCodes}
        />

        {/* Section 4: Customer Contact & Order Request Form */}
        <ContactOrderSection
          selectedBasket={selectedBasket}
          focusedItem={focusedItem}
          onRemoveFromBasket={(code) =>
            setSelectedBasket((prev) => prev.filter((i) => i.code !== code))
          }
          onClearBasket={() => {
            setSelectedBasket([]);
            setFocusedItem(null);
          }}
        />
      </main>

      {/* Floating Saved Designs Drawer */}
      {selectedBasket.length > 0 && (
        <div className="basket-drawer">
          <span style={{ fontSize: 13, fontWeight: 700 }}>
            {selectedBasket.length} Design{selectedBasket.length > 1 ? "s" : ""} Selected · ₹ XXX
          </span>
          <button type="button" className="btn btn-gold btn-sm" onClick={scrollToContact}>
            Complete Order Form →
          </button>
        </div>
      )}

      {/* Footer */}
      <footer className="site-footer">
        <div className="container" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <strong style={{ color: "var(--brand-primary)" }}>Sri Raja Rajeshwara</strong> — Computerized Embroidery Studio · Custom Bridal Silk Blouses, Borders &amp; Commercial Embroidery
          </div>
          <div>All custom quotes shown as ₹ XXX · Contact studio desk for exact fabric &amp; stitch estimate</div>
        </div>
      </footer>
    </div>
  );
}

export default App;
