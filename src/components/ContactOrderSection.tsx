import { useState, type FormEvent } from "react";
import type { SelectedInquiryItem } from "../catalog/showcaseData";

interface ContactOrderSectionProps {
  selectedBasket: SelectedInquiryItem[];
  focusedItem: SelectedInquiryItem | null;
  onRemoveFromBasket: (code: string) => void;
  onClearBasket: () => void;
}

export function ContactOrderSection({
  selectedBasket,
  focusedItem,
  onRemoveFromBasket,
  onClearBasket,
}: ContactOrderSectionProps) {
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [garmentType, setGarmentType] = useState("Bridal Silk Blouse (Full Set)");
  const [quantity, setQuantity] = useState("1 Piece (Custom Bridal)");
  const [clothShade, setClothShade] = useState("");
  const [customText, setCustomText] = useState("");
  const [notes, setNotes] = useState("");
  const [refImageName, setRefImageName] = useState("");
  const [refImagePreview, setRefImagePreview] = useState("");
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);

  const attachedDesigns = selectedBasket.length > 0
    ? selectedBasket
    : focusedItem
      ? [focusedItem]
      : [];

  const summaryCodes = attachedDesigns.map((d) => `${d.code} (${d.title})`).join(", ") || "Custom Request / Direct Order";

  const handleImagePick = (file: File | undefined) => {
    if (!file) return;
    setRefImageName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setRefImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const buildOrderMessage = (refNo: string) => {
    return [
      `Order Reference: ${refNo}`,
      `Shop: Sri Raja Rajeshwara Computerized Embroidery`,
      `Customer: ${customerName || "Guest"} | Phone: ${phone || "N/A"} | Email: ${email || "N/A"}`,
      `Garment Type: ${garmentType} | Qty: ${quantity}`,
      `Selected Design(s): ${summaryCodes}`,
      `Silk / Fabric Shade: ${clothShade || "As advised"}`,
      customText ? `Custom Monogram / Text: ${customText}` : "",
      refImageName ? `Reference Photo Attached: ${refImageName}` : "",
      notes ? `Measurements / Notes: ${notes}` : "",
      `Quoted Price: ₹ XXX (Pending Shop Quote)`,
    ]
      .filter(Boolean)
      .join("\n");
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const refNo = `SRR-${Date.now().toString().slice(-6)}`;
    setSubmittedRef(refNo);
  };

  const handleCopySummary = async () => {
    const txt = buildOrderMessage(submittedRef ?? "SRR-INQUIRY");
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    buildOrderMessage(submittedRef ?? "SRR-NEW"),
  )}`;

  return (
    <section id="contact-order" className="section-block container">
      <div className="section-header">
        <div>
          <h2 className="section-title">Contact Us &amp; Custom Embroidery Order Request</h2>
          <p className="section-desc">
            Select designs from our catalog cards above or upload your saree photo / logo below. Our studio responds with exact quote &amp; delivery schedule.
          </p>
        </div>
      </div>

      <div className="contact-panel">
        {/* Left: Shop Card & Attached Selection List */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              background: "linear-gradient(135deg, #520b1d, #791532)",
              color: "#fff7e6",
              borderRadius: 14,
              padding: 18,
              border: "1px solid rgba(251, 191, 36, 0.35)",
            }}
          >
            <div style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.06em", color: "#fde68a", fontWeight: 700 }}>
              Workshop &amp; Boutique Desk
            </div>
            <h3 style={{ margin: "4px 0 8px", fontSize: 19 }}>Sri Raja Rajeshwara</h3>
            <p style={{ margin: "0 0 12px", fontSize: 13, color: "rgba(255,247,230,0.88)" }}>
              Multi-head computerized Zardozi, Maggam-look bridal blouses, corporate uniform badges, running saree borders &amp; personalized gifts.
            </p>
            <div style={{ fontSize: 12.5, display: "flex", flexDirection: "column", gap: 6 }}>
              <div>• Pricing Policy: <strong>₹ XXX (Custom Quote Based on Stitches &amp; Silk)</strong></div>
              <div>• Turnaround: <strong>Single Bridal: 2–4 Days · Bulk Uniforms: Express</strong></div>
              <div>• Studio Hours: <strong>Mon – Sat, 10:00 AM – 8:30 PM</strong></div>
            </div>
          </div>

          <div
            style={{
              border: "1px solid var(--border-card)",
              background: "var(--bg-page)",
              borderRadius: 14,
              padding: 14,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <strong style={{ fontSize: 13, color: "var(--brand-primary)" }}>
                Selected Design Codes ({attachedDesigns.length})
              </strong>
              {selectedBasket.length > 0 && (
                <button type="button" className="btn btn-sm" onClick={onClearBasket}>
                  Clear All
                </button>
              )}
            </div>

            {attachedDesigns.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                Click <strong>+ Save</strong> or <strong>Order / Enquire</strong> on any card above to attach its design code automatically here.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 230, overflowY: "auto" }}>
                {attachedDesigns.map((d) => (
                  <div
                    key={d.code}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      background: "#fff",
                      border: "1px solid var(--border-card)",
                      borderRadius: 9,
                      padding: 7,
                    }}
                  >
                    {d.thumbUrl && (
                      <img
                        src={d.thumbUrl}
                        alt={d.title}
                        style={{ width: 44, height: 44, borderRadius: 6, objectFit: "contain", background: "#191420" }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--brand-primary)" }}>
                        {d.code} · ₹ XXX
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {d.title}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{d.category}</div>
                    </div>
                    {selectedBasket.some((x) => x.code === d.code) && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "3px 7px" }}
                        onClick={() => onRemoveFromBasket(d.code)}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Customer Order / Contact Form */}
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="form-grid-2">
            <div>
              <label className="field-label" htmlFor="cust-name">Your Full Name *</label>
              <input
                id="cust-name"
                required
                type="text"
                className="field-input"
                placeholder="e.g. Lakshmi Narayana / Priya"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="cust-phone">Phone / WhatsApp Number *</label>
              <input
                id="cust-phone"
                required
                type="tel"
                className="field-input"
                placeholder="+91 98XXX XXXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div>
              <label className="field-label" htmlFor="cust-email">Email Address</label>
              <input
                id="cust-email"
                type="email"
                className="field-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="cust-garment">Garment / Service Type</label>
              <select
                id="cust-garment"
                className="field-input"
                value={garmentType}
                onChange={(e) => setGarmentType(e.target.value)}
              >
                <option>Bridal Silk Blouse (Full Set)</option>
                <option>Single Blouse Part (Back / Front / Sleeves)</option>
                <option>Saree &amp; Dupatta Border Work</option>
                <option>Corporate / School Uniform Badges</option>
                <option>Men&apos;s Kurta / Sherwani Embroidery</option>
                <option>Kids Keep-Sake Hoop / Towel / Gift</option>
                <option>Custom Logo / Photo Embroidery</option>
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div>
              <label className="field-label" htmlFor="cust-qty">Order Quantity</label>
              <select
                id="cust-qty"
                className="field-input"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              >
                <option>1 Piece (Custom Bridal)</option>
                <option>2 – 5 Pieces (Family / Boutique)</option>
                <option>10 – 50 Pieces (Uniform Batch)</option>
                <option>50 – 200+ Pieces (Commercial Bulk)</option>
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="cust-shade">Saree / Fabric Color &amp; Neck Depth</label>
              <input
                id="cust-shade"
                type="text"
                className="field-input"
                placeholder="e.g. Maroon Pattu Silk, 10 inch U-Neck"
                value={clothShade}
                onChange={(e) => setClothShade(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div>
              <label className="field-label" htmlFor="cust-monogram">Custom Name / Wedding Text (Optional)</label>
              <input
                id="cust-monogram"
                type="text"
                className="field-input"
                placeholder="e.g. SHUBH VIVAH · S&R · School Name"
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="cust-photo">Upload Saree / Logo Reference Photo</label>
              <input
                id="cust-photo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="field-input"
                style={{ padding: 6 }}
                onChange={(e) => handleImagePick(e.target.files?.[0])}
              />
            </div>
          </div>

          {refImagePreview && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 8, borderRadius: 9, background: "var(--bg-page)", border: "1px solid var(--border-card)" }}>
              <img src={refImagePreview} alt="Reference upload" style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 6 }} />
              <div style={{ fontSize: 12 }}>
                Attached: <strong>{refImageName}</strong>
              </div>
            </div>
          )}

          <div>
            <label className="field-label" htmlFor="cust-notes">Measurements, Blouse Part Mix, or Special Request</label>
            <textarea
              id="cust-notes"
              rows={3}
              className="field-input"
              placeholder="Share chest size, sleeve length, thread preferences, or custom blouse part combinations..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <button type="submit" className="btn btn-primary" style={{ padding: "11px 20px", fontSize: 14 }}>
              Send Order Inquiry (Price: ₹ XXX) →
            </button>
            <a href={whatsappHref} target="_blank" rel="noreferrer" className="btn btn-gold">
              Send on WhatsApp
            </a>
          </div>

          {submittedRef && (
            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: "#ecfdf5",
                border: "1px solid #10b981",
                color: "#065f46",
                fontSize: 13,
              }}
            >
              <div style={{ fontWeight: 800, marginBottom: 4 }}>
                ✓ Inquiry Prepared — Reference #{submittedRef}
              </div>
              <div style={{ marginBottom: 8 }}>
                Sri Raja Rajeshwara has logged your design codes (<strong>{summaryCodes}</strong>) at <strong>Price: ₹ XXX</strong>. Use WhatsApp or Copy Summary below to send straight to the shop desk!
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn btn-sm" onClick={() => void handleCopySummary()}>
                  {copiedMsg ? "✓ Copied!" : "Copy Full Order Summary"}
                </button>
                <a href={whatsappHref} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                  Open in WhatsApp Now
                </a>
              </div>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
