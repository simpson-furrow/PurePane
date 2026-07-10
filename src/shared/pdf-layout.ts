import type { PageBreakHints, PaperOrientation, PaperSize } from "./types";

export const PAGE_MARGIN_PT = 24;
export const METADATA_HEADER_HEIGHT_PT = 62;

const PAPER_DIMENSIONS: Record<PaperSize, { width: number; height: number }> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

export interface PdfPageRange {
  pageNumber: number;
  startCssY: number;
  endCssY: number;
  contentTopPt: number;
}

export interface PdfLayout {
  pageWidthPt: number;
  pageHeightPt: number;
  scale: number;
  contentWidthPt: number;
  ranges: PdfPageRange[];
}

export interface PdfLayoutOptions {
  viewportWidth: number;
  contentHeight: number;
  paperSize?: PaperSize;
  orientation?: PaperOrientation;
  headerHeightPt?: number;
  smartBreaks?: boolean;
  hints?: PageBreakHints;
  captureStartY?: number;
}

function dimensions(paperSize: PaperSize, orientation: PaperOrientation): { width: number; height: number } {
  const paper = PAPER_DIMENSIONS[paperSize];
  return orientation === "portrait" ? paper : { width: paper.height, height: paper.width };
}

function chooseSmartBreak(
  pageStart: number,
  idealEnd: number,
  capacity: number,
  hints: PageBreakHints,
  captureStartY: number,
): number {
  const minimum = pageStart + capacity * 0.75;
  const absoluteMinimum = minimum + captureStartY;
  const absoluteIdeal = idealEnd + captureStartY;
  const collision = hints.avoid.find((range) => range.startY < absoluteIdeal && range.endY > absoluteIdeal);
  if (!collision) return idealEnd;
  const strongCollision = collision.priority === "strong" ? collision : undefined;

  if (strongCollision) {
    const elementHeight = strongCollision.endY - strongCollision.startY;
    if (elementHeight <= capacity && strongCollision.startY >= absoluteMinimum) {
      return strongCollision.startY - captureStartY;
    }
  }

  const preferred = hints.preferred
    .filter((point) => point >= absoluteMinimum && point <= absoluteIdeal)
    .sort((a, b) => b - a)
    .find((point) => !hints.avoid.some((range) =>
      range.priority === "strong" && point > range.startY + 1 && point < range.endY - 1,
    ));

  return preferred === undefined ? idealEnd : preferred - captureStartY;
}

export function createPdfLayout(optionsOrWidth: PdfLayoutOptions | number, legacyHeight?: number): PdfLayout {
  const options: PdfLayoutOptions = typeof optionsOrWidth === "number"
    ? { viewportWidth: optionsOrWidth, contentHeight: legacyHeight ?? 1 }
    : optionsOrWidth;
  if (options.viewportWidth <= 0) throw new Error("Viewport width must be positive.");

  const paperSize = options.paperSize ?? "a4";
  const orientation = options.orientation ?? "portrait";
  const page = dimensions(paperSize, orientation);
  const contentWidthPt = page.width - PAGE_MARGIN_PT * 2;
  const scale = contentWidthPt / options.viewportWidth;
  const headerHeightPt = options.headerHeightPt ?? METADATA_HEADER_HEIGHT_PT;
  const firstCapacityCss = (page.height - PAGE_MARGIN_PT * 2 - headerHeightPt) / scale;
  const laterCapacityCss = (page.height - PAGE_MARGIN_PT * 2) / scale;
  const totalHeight = Math.max(1, options.contentHeight);
  const ranges: PdfPageRange[] = [];
  let startCssY = 0;
  let pageNumber = 1;

  while (startCssY < totalHeight) {
    const capacity = pageNumber === 1 ? firstCapacityCss : laterCapacityCss;
    const idealEnd = Math.min(totalHeight, startCssY + capacity);
    let endCssY = idealEnd;
    if (options.smartBreaks && options.hints && idealEnd < totalHeight) {
      endCssY = chooseSmartBreak(startCssY, idealEnd, capacity, options.hints, options.captureStartY ?? 0);
      if (endCssY <= startCssY + 1) endCssY = idealEnd;
    }
    ranges.push({
      pageNumber,
      startCssY,
      endCssY,
      contentTopPt: pageNumber === 1 ? PAGE_MARGIN_PT + headerHeightPt : PAGE_MARGIN_PT,
    });
    startCssY = endCssY;
    pageNumber += 1;
  }

  return {
    pageWidthPt: page.width,
    pageHeightPt: page.height,
    scale,
    contentWidthPt,
    ranges,
  };
}

export function intersectRange(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): { start: number; end: number } | null {
  const start = Math.max(startA, startB);
  const end = Math.min(endA, endB);
  return end > start ? { start, end } : null;
}
