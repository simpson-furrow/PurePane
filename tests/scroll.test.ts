import { describe, expect, it } from "vitest";
import { atReachableBottom, captureProgress, nextScrollTarget, scrollAdvanced, viewportChanged } from "../src/shared/scroll";
import type { PageMetrics } from "../src/shared/types";

function metrics(overrides: Partial<PageMetrics> = {}): PageMetrics {
  return {
    startY: 0,
    scrollY: 0,
    viewportWidth: 1200,
    viewportHeight: 800,
    scrollViewportHeight: 800,
    documentHeight: 4_000,
    maxScrollY: 3_200,
    atBottom: false,
    devicePixelRatio: 2,
    ...overrides,
  };
}

describe("scroll capture helpers", () => {
  it("recognizes a clamped final viewport as the reachable bottom", () => {
    expect(atReachableBottom(3_200, 800, 4_000)).toBe(true);
    expect(atReachableBottom(3_198, 800, 4_000)).toBe(true);
    expect(atReachableBottom(3_190, 800, 4_000)).toBe(false);
  });

  it("targets one viewport ahead without requesting beyond the scroll range", () => {
    expect(nextScrollTarget(metrics({ scrollY: 800 }))).toBe(1_600);
    expect(nextScrollTarget(metrics({ scrollY: 2_900 }))).toBe(3_200);
  });

  it("uses the scrollable viewport when a horizontal scrollbar reduces the content area", () => {
    expect(nextScrollTarget(metrics({ scrollY: 800, viewportHeight: 800, scrollViewportHeight: 785 }))).toBe(1_585);
  });

  it("requires meaningful movement before considering a stalled scroll advanced", () => {
    expect(scrollAdvanced(800, 801)).toBe(false);
    expect(scrollAdvanced(800, 803)).toBe(true);
  });

  it("recalculates progress against a document that grows during capture", () => {
    expect(captureProgress(0, 2_400, 4_000)).toBe(60);
    expect(captureProgress(0, 2_400, 4_800)).toBe(50);
    expect(captureProgress(0, 4_800, 4_800)).toBe(99);
  });
});

describe("viewportChanged", () => {
  it("accepts metrics whose viewport and pixel density are unchanged", () => {
    expect(viewportChanged(metrics(), metrics({ scrollY: 2_400, documentHeight: 5_000, atBottom: true }))).toBe(false);
  });

  it("rejects a resized viewport in any dimension", () => {
    expect(viewportChanged(metrics(), metrics({ viewportWidth: 1_180 }))).toBe(true);
    expect(viewportChanged(metrics(), metrics({ viewportHeight: 780 }))).toBe(true);
    expect(viewportChanged(metrics(), metrics({ scrollViewportHeight: 785 }))).toBe(true);
  });

  it("rejects a pixel density change from zoom or moving to another display", () => {
    expect(viewportChanged(metrics({ devicePixelRatio: 2 }), metrics({ devicePixelRatio: 1 }))).toBe(true);
    expect(viewportChanged(metrics({ devicePixelRatio: 1 }), metrics({ devicePixelRatio: 1.25 }))).toBe(true);
  });
});
