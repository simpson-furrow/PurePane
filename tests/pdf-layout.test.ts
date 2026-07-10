import { describe, expect, it } from "vitest";
import { METADATA_HEADER_HEIGHT_PT, PAGE_MARGIN_PT, createPdfLayout, intersectRange } from "../src/shared/pdf-layout";

describe("createPdfLayout", () => {
  it("reserves metadata space only on the first A4 page", () => {
    const layout = createPdfLayout(1200, 5000);
    expect(layout.ranges.length).toBeGreaterThan(1);
    expect(layout.ranges[0]?.contentTopPt).toBe(PAGE_MARGIN_PT + METADATA_HEADER_HEIGHT_PT);
    expect(layout.ranges[1]?.contentTopPt).toBe(PAGE_MARGIN_PT);
    expect(layout.ranges.at(-1)?.endCssY).toBe(5000);
  });

  it("creates one page for a single viewport", () => {
    const layout = createPdfLayout(1440, 900);
    expect(layout.ranges).toHaveLength(1);
    expect(layout.ranges[0]).toMatchObject({ pageNumber: 1, startCssY: 0, endCssY: 900 });
  });

  it("removes the metadata header space when URL and time are disabled", () => {
    const withHeader = createPdfLayout({ viewportWidth: 1000, contentHeight: 4000 });
    const withoutHeader = createPdfLayout({ viewportWidth: 1000, contentHeight: 4000, headerHeightPt: 0 });
    expect(withoutHeader.ranges[0]!.contentTopPt).toBe(PAGE_MARGIN_PT);
    expect(withoutHeader.ranges[0]!.endCssY).toBeGreaterThan(withHeader.ranges[0]!.endCssY);
  });

  it.each([
    ["a4", "portrait"],
    ["a4", "landscape"],
    ["letter", "portrait"],
    ["letter", "landscape"],
  ] as const)("keeps %s %s pages within their paper dimensions", (paperSize, orientation) => {
    const layout = createPdfLayout({ viewportWidth: 800, contentHeight: 12_000, paperSize, orientation });
    for (const range of layout.ranges) {
      const usedHeight = (range.endCssY - range.startCssY) * layout.scale + range.contentTopPt + PAGE_MARGIN_PT;
      expect(usedHeight).toBeLessThanOrEqual(layout.pageHeightPt + 0.001);
    }
  });

  it("moves a boundary before a protected image when smart breaks are enabled", () => {
    const basic = createPdfLayout({ viewportWidth: 1000, contentHeight: 3000, headerHeightPt: 0 });
    const ideal = basic.ranges[0]!.endCssY;
    const smart = createPdfLayout({
      viewportWidth: 1000,
      contentHeight: 3000,
      headerHeightPt: 0,
      smartBreaks: true,
      hints: {
        avoid: [{ startY: ideal - 180, endY: ideal + 220, priority: "strong" }],
        preferred: [ideal - 180],
      },
    });
    expect(smart.ranges[0]!.endCssY).toBeCloseTo(ideal - 180);
  });

  it("does not create excessive whitespace for a protected element near the page top", () => {
    const basic = createPdfLayout({ viewportWidth: 1000, contentHeight: 3000, headerHeightPt: 0 });
    const ideal = basic.ranges[0]!.endCssY;
    const smart = createPdfLayout({
      viewportWidth: 1000,
      contentHeight: 3000,
      headerHeightPt: 0,
      smartBreaks: true,
      hints: {
        avoid: [{ startY: ideal * 0.4, endY: ideal + 100, priority: "strong" }],
        preferred: [ideal * 0.4],
      },
    });
    expect(smart.ranges[0]!.endCssY).toBeCloseTo(ideal);
  });

  it("rejects invalid viewport widths", () => {
    expect(() => createPdfLayout(0, 1000)).toThrow(/positive/);
  });
});

describe("intersectRange", () => {
  it("returns only the uncovered overlap", () => {
    expect(intersectRange(800, 1600, 1000, 1800)).toEqual({ start: 1000, end: 1600 });
  });

  it("returns null for adjacent ranges", () => {
    expect(intersectRange(0, 100, 100, 200)).toBeNull();
  });
});
