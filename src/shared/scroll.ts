import type { PageMetrics } from "./types";

export const SCROLL_TOLERANCE_PX = 2;

export function atReachableBottom(scrollY: number, viewportHeight: number, documentHeight: number): boolean {
  return scrollY + viewportHeight >= documentHeight - SCROLL_TOLERANCE_PX;
}

export function scrollAdvanced(previousY: number, currentY: number): boolean {
  return currentY > previousY + SCROLL_TOLERANCE_PX;
}

export function nextScrollTarget(metrics: PageMetrics): number {
  return Math.min(metrics.maxScrollY, metrics.scrollY + metrics.scrollViewportHeight);
}

export function captureProgress(startY: number, coveredUntil: number, documentHeight: number): number {
  return Math.min(99, Math.max(0, Math.round(((coveredUntil - startY) / Math.max(1, documentHeight - startY)) * 100)));
}

export function viewportChanged(baseline: PageMetrics, current: PageMetrics): boolean {
  return current.viewportWidth !== baseline.viewportWidth
    || current.viewportHeight !== baseline.viewportHeight
    || current.scrollViewportHeight !== baseline.scrollViewportHeight
    || current.devicePixelRatio !== baseline.devicePixelRatio;
}
