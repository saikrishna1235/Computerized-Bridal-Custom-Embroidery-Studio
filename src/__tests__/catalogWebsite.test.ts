import { describe, expect, it } from "vitest";
import { COMMERCIAL_CARDS, getAllVisualElementCards } from "../catalog/showcaseData";
import { LUXURY_BLOUSE_COLLECTIONS } from "../core/blouseCollections";

describe("Sri Raja Rajeshwara Public Showcase Catalog", () => {
  it("contains all 1,778 visual embroidery elements, 120 commercial cards, and 11 bridal collections", () => {
    const elements = getAllVisualElementCards();
    expect(elements.length).toBe(1778);
    expect(COMMERCIAL_CARDS.length).toBe(120);
    expect(LUXURY_BLOUSE_COLLECTIONS.length).toBe(11);

    const byGroup = new Map<string, number>();
    for (const el of elements) {
      byGroup.set(el.group, (byGroup.get(el.group) ?? 0) + 1);
    }
    expect(byGroup.get("blouse_back")).toBe(220);
    expect(byGroup.get("blouse_front")).toBe(216);
    expect(byGroup.get("sleeve_left")).toBe(216);
    expect(byGroup.get("sleeve_right")).toBe(216);
    expect(byGroup.get("symbols")).toBe(244);
    expect(byGroup.get("frames")).toBe(221);
    expect(byGroup.get("decor")).toBe(222);
    expect(byGroup.get("text")).toBe(223);
  });
});
