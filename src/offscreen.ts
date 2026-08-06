import { zipSync } from "fflate";
import { jsPDF } from "jspdf";
import { METADATA_HEADER_HEIGHT_PT, PAGE_MARGIN_PT, createPdfLayout, intersectRange } from "./shared/pdf-layout";
import { isRendererMessage } from "./shared/messages";
import type {
  CaptureJobInit,
  CaptureJobSummary,
  CaptureTile,
  MessageResponse,
  OutputReady,
  OutputSettings,
  PageBreakHints,
  RuntimeRequest,
} from "./shared/types";

// Tiles arrive as data URLs (runtime messages are JSON-serialized) but are
// stored decoded: an ImageBitmap is ~25% smaller than base64 and skips
// re-decoding the PNG on every render.
interface StoredTile {
  bitmap: ImageBitmap;
  bytes: number;
  scrollY: number;
  viewportHeight: number;
  captureHeight: number;
  documentHeight: number;
}

interface CaptureJob {
  init: CaptureJobInit;
  tiles: StoredTile[];
  documentHeight: number;
  hints: PageBreakHints;
  complete: boolean;
  expiresAt: number;
  expiryTimer: number;
  blobUrls: Set<string>;
}

const JOB_LIFETIME_MS = 30 * 60 * 1000;
const MAX_CANVAS_DIMENSION = 28_000;
const MAX_CANVAS_PIXELS = 64_000_000;
const jobs = new Map<string, CaptureJob>();

function releaseJob(jobId: string): void {
  const job = jobs.get(jobId);
  if (!job) return;
  window.clearTimeout(job.expiryTimer);
  job.blobUrls.forEach((url) => URL.revokeObjectURL(url));
  job.tiles.forEach((tile) => tile.bitmap.close());
  jobs.delete(jobId);
}

function initializeJob(init: CaptureJobInit): void {
  releaseJob(init.id);
  const expiresAt = Date.now() + JOB_LIFETIME_MS;
  const expiryTimer = window.setTimeout(() => releaseJob(init.id), JOB_LIFETIME_MS);
  jobs.set(init.id, {
    init,
    tiles: [],
    documentHeight: init.documentHeight,
    hints: { avoid: [], preferred: [] },
    complete: false,
    expiresAt,
    expiryTimer,
    blobUrls: new Set(),
  });
}

function requireJob(jobId: string): CaptureJob {
  const job = jobs.get(jobId);
  if (!job) throw new Error("This capture has expired or was discarded.");
  return job;
}

async function addTile(tile: CaptureTile): Promise<void> {
  requireJob(tile.jobId);
  const blob = await (await fetch(tile.dataUrl)).blob();
  const bitmap = await createImageBitmap(blob);
  const job = jobs.get(tile.jobId);
  if (!job) {
    // The job was released while the tile was decoding.
    bitmap.close();
    return;
  }
  job.tiles.push({
    bitmap,
    bytes: blob.size,
    scrollY: tile.scrollY,
    viewportHeight: tile.viewportHeight,
    captureHeight: tile.captureHeight,
    documentHeight: tile.documentHeight,
  });
  job.documentHeight = Math.max(job.documentHeight, tile.documentHeight);
}

function completeJob(jobId: string, documentHeight: number, hints: PageBreakHints): void {
  const job = requireJob(jobId);
  job.documentHeight = documentHeight;
  job.hints = hints;
  job.complete = true;
}

async function summarizeJob(jobId: string): Promise<CaptureJobSummary> {
  const job = requireJob(jobId);
  const firstTile = job.tiles[0];
  if (!job.complete || !firstTile) throw new Error("This capture is not ready yet.");
  const contentHeight = job.documentHeight - job.init.startY;
  const previewScale = Math.min(720 / job.init.viewportWidth, 6_000 / Math.max(1, contentHeight));
  const previewWidth = Math.max(1, Math.round(job.init.viewportWidth * previewScale));
  const previewHeight = Math.max(1, Math.round(contentHeight * previewScale));
  const canvas = document.createElement("canvas");
  canvas.width = previewWidth;
  canvas.height = previewHeight;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("PurePane could not create the capture preview.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, previewWidth, previewHeight);
  let coveredUntil = 0;
  for (const tile of job.tiles) {
    const tileStart = Math.max(0, tile.scrollY - job.init.startY);
    const tileEnd = Math.min(contentHeight, tileStart + tile.viewportHeight);
    const uncoveredStart = Math.max(tileStart, coveredUntil);
    if (tileEnd > uncoveredStart) {
      const sourceY = Math.round(((uncoveredStart - tileStart) / tile.captureHeight) * tile.bitmap.height);
      const sourceHeight = Math.max(1, Math.round(((tileEnd - uncoveredStart) / tile.captureHeight) * tile.bitmap.height));
      const destinationY = Math.round(uncoveredStart * previewScale);
      const destinationHeight = Math.max(1, Math.round((tileEnd - uncoveredStart) * previewScale));
      context.drawImage(tile.bitmap, 0, sourceY, tile.bitmap.width, sourceHeight, 0, destinationY, previewWidth, destinationHeight);
    }
    coveredUntil = Math.max(coveredUntil, tileEnd);
  }
  const capturedBytes = job.tiles.reduce((sum, tile) => sum + tile.bytes, 0);
  return {
    id: job.init.id,
    url: job.init.url,
    title: job.init.title,
    capturedAt: job.init.capturedAt,
    sourceTabId: job.init.sourceTabId,
    viewportWidth: job.init.viewportWidth,
    contentHeight,
    previewDataUrl: canvas.toDataURL("image/jpeg", 0.82),
    tileCount: job.tiles.length,
    expiresAt: job.expiresAt,
    estimatedPdfBytes: Math.round(capturedBytes * 1.05),
    estimatedPngBytes: Math.round(capturedBytes * 0.9),
  };
}

function cropImage(bitmap: ImageBitmap, sourceTopRatio: number, sourceHeightRatio: number): string {
  const sourceY = Math.max(0, Math.round(bitmap.height * sourceTopRatio));
  const sourceHeight = Math.max(1, Math.min(bitmap.height - sourceY, Math.round(bitmap.height * sourceHeightRatio)));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = sourceHeight;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("PurePane could not create an image canvas.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, sourceY, bitmap.width, sourceHeight, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

function hasMetadata(settings: OutputSettings): boolean {
  return settings.showUrl || settings.showTimestamp;
}

function addPdfHeader(document: jsPDF, job: CaptureJob, settings: OutputSettings, pageWidth: number): void {
  if (!hasMetadata(settings)) return;
  const headerWidth = pageWidth - PAGE_MARGIN_PT * 2;
  document.setFillColor(245, 247, 242);
  document.roundedRect(PAGE_MARGIN_PT, PAGE_MARGIN_PT, headerWidth, METADATA_HEADER_HEIGHT_PT - 8, 5, 5, "F");
  let y = PAGE_MARGIN_PT + 17;

  if (settings.showTimestamp) {
    document.setTextColor(29, 50, 40);
    document.setFont("helvetica", "bold");
    document.setFontSize(9);
    document.text(`Captured ${job.init.capturedAt}`, PAGE_MARGIN_PT + 10, y);
    y += 16;
  }

  if (settings.showUrl) {
    document.setFont("helvetica", "normal");
    document.setFontSize(8);
    document.setTextColor(36, 96, 66);
    const lines = document.splitTextToSize(job.init.url, headerWidth - 20) as string[];
    lines.slice(0, settings.showTimestamp ? 2 : 3).forEach((line, index) => {
      document.textWithLink(line, PAGE_MARGIN_PT + 10, y + index * 10, { url: job.init.url });
    });
  }
}

function ensurePdfPages(document: jsPDF, currentCount: number, required: number, width: number, height: number, orientation: OutputSettings["orientation"]): number {
  let count = currentCount;
  while (count < required) {
    document.addPage([width, height], orientation);
    count += 1;
  }
  return count;
}

function safeBaseName(job: CaptureJob): string {
  let host = "webpage";
  try {
    host = new URL(job.init.url).hostname || "webpage";
  } catch {
    // Browser-managed pages use the fallback.
  }
  return `PurePane_${host}_${job.init.capturedAt}`.replace(/[^a-z0-9._-]+/gi, "-");
}

async function renderPdf(jobId: string, settings: OutputSettings): Promise<OutputReady> {
  const job = requireJob(jobId);
  if (!job.complete || !job.tiles.length) throw new Error("This capture is not ready yet.");
  const contentHeight = Math.max(1, job.documentHeight - job.init.startY);
  const headerHeightPt = hasMetadata(settings) ? METADATA_HEADER_HEIGHT_PT : 0;
  const layout = createPdfLayout({
    viewportWidth: job.init.viewportWidth,
    contentHeight,
    paperSize: settings.paperSize,
    orientation: settings.orientation,
    headerHeightPt,
    smartBreaks: settings.smartBreaks,
    hints: job.hints,
    captureStartY: job.init.startY,
  });
  const document = new jsPDF({
    orientation: settings.orientation,
    unit: "pt",
    format: [layout.pageWidthPt, layout.pageHeightPt],
    compress: true,
    putOnlyUsedFonts: true,
  });
  let pageCount = ensurePdfPages(document, 1, layout.ranges.length, layout.pageWidthPt, layout.pageHeightPt, settings.orientation);
  document.setPage(1);
  addPdfHeader(document, job, settings, layout.pageWidthPt);
  document.setProperties({ title: job.init.title || "PurePane capture", subject: job.init.url, creator: "PurePane" });

  let coveredUntil = 0;
  for (const tile of job.tiles) {
    const tileStart = Math.max(0, tile.scrollY - job.init.startY);
    const tileEnd = Math.min(contentHeight, tileStart + tile.viewportHeight);
    const uncoveredStart = Math.max(tileStart, coveredUntil);
    if (tileEnd <= uncoveredStart) continue;

    for (const range of layout.ranges) {
      const intersection = intersectRange(uncoveredStart, tileEnd, range.startCssY, range.endCssY);
      if (!intersection) continue;
      const cropTopRatio = (intersection.start - tileStart) / tile.captureHeight;
      const cropHeightRatio = (intersection.end - intersection.start) / tile.captureHeight;
      const cropped = cropImage(tile.bitmap, cropTopRatio, cropHeightRatio);
      const y = range.contentTopPt + (intersection.start - range.startCssY) * layout.scale;
      const height = (intersection.end - intersection.start) * layout.scale;
      document.setPage(range.pageNumber);
      document.addImage(cropped, "PNG", PAGE_MARGIN_PT, y, layout.contentWidthPt, height, undefined, "FAST");
    }
    coveredUntil = Math.max(coveredUntil, tileEnd);
  }

  pageCount = document.getNumberOfPages();
  const blob = document.output("blob");
  const blobUrl = URL.createObjectURL(blob);
  job.blobUrls.add(blobUrl);
  return {
    blobUrl,
    filename: `${safeBaseName(job)}.pdf`,
    kind: "pdf",
    bytes: blob.size,
    pageCount,
  };
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PurePane could not encode the PNG.")), "image/png");
  });
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/(?=[/?&#._-])/g);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current + word;
    if (current && context.measureText(candidate).width > maxWidth) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = candidate;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.join("").length < text.length && lines.length) lines[lines.length - 1] = `${lines[lines.length - 1]!.replace(/…?$/, "")}…`;
  return lines;
}

function drawPngHeader(context: CanvasRenderingContext2D, width: number, headerHeight: number, pixelRatio: number, job: CaptureJob, settings: OutputSettings): void {
  if (!headerHeight) return;
  context.fillStyle = "#f5f7f2";
  context.fillRect(0, 0, width, headerHeight);
  context.fillStyle = "#1d3228";
  let y = 24 * pixelRatio;

  if (settings.showTimestamp) {
    context.font = `600 ${12 * pixelRatio}px Geist Mono`;
    context.fillText(`Captured ${job.init.capturedAt}`, 20 * pixelRatio, y);
    y += 23 * pixelRatio;
  }
  if (settings.showUrl) {
    context.fillStyle = "#246042";
    context.font = `500 ${11 * pixelRatio}px Geist Mono`;
    const lines = wrapText(context, job.init.url, width - 40 * pixelRatio, settings.showTimestamp ? 2 : 3);
    lines.forEach((line, index) => context.fillText(line, 20 * pixelRatio, y + index * 17 * pixelRatio));
  }
  context.fillStyle = "#dce4da";
  context.fillRect(0, headerHeight - Math.max(1, pixelRatio), width, Math.max(1, pixelRatio));
}

async function renderPngChunk(
  job: CaptureJob,
  settings: OutputSettings,
  width: number,
  pixelRatio: number,
  headerHeight: number,
  chunkStart: number,
  chunkEnd: number,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = chunkEnd - chunkStart;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("PurePane could not create the PNG canvas.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (chunkStart === 0) drawPngHeader(context, width, headerHeight, pixelRatio, job, settings);

  const contentHeightCss = job.documentHeight - job.init.startY;
  const chunkContentStart = Math.max(0, (chunkStart - headerHeight) / pixelRatio);
  const chunkContentEnd = Math.min(contentHeightCss, (chunkEnd - headerHeight) / pixelRatio);
  let coveredUntil = 0;

  for (const tile of job.tiles) {
    const tileStart = Math.max(0, tile.scrollY - job.init.startY);
    const tileEnd = Math.min(contentHeightCss, tileStart + tile.viewportHeight);
    const uncoveredStart = Math.max(tileStart, coveredUntil);
    const intersection = intersectRange(uncoveredStart, tileEnd, chunkContentStart, chunkContentEnd);
    if (intersection) {
      const sourceY = Math.round(((intersection.start - tileStart) / tile.captureHeight) * tile.bitmap.height);
      const sourceHeight = Math.max(1, Math.round(((intersection.end - intersection.start) / tile.captureHeight) * tile.bitmap.height));
      const destinationY = Math.round(headerHeight + intersection.start * pixelRatio - chunkStart);
      const destinationHeight = Math.max(1, Math.round((intersection.end - intersection.start) * pixelRatio));
      context.drawImage(tile.bitmap, 0, sourceY, tile.bitmap.width, sourceHeight, 0, destinationY, width, destinationHeight);
    }
    coveredUntil = Math.max(coveredUntil, tileEnd);
  }
  return canvasToBlob(canvas);
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const output = new Uint8Array(12 + data.length);
  new DataView(output.buffer).setUint32(0, data.length);
  output.set(typeBytes, 4);
  output.set(data, 8);
  const crcInput = new Uint8Array(typeBytes.length + data.length);
  crcInput.set(typeBytes);
  crcInput.set(data, typeBytes.length);
  new DataView(output.buffer).setUint32(8 + data.length, crc32(crcInput));
  return output;
}

function internationalTextChunk(keyword: string, text: string): Uint8Array {
  const encoder = new TextEncoder();
  const keywordBytes = encoder.encode(keyword);
  const textBytes = encoder.encode(text);
  const data = new Uint8Array(keywordBytes.length + textBytes.length + 5);
  data.set(keywordBytes, 0);
  data[keywordBytes.length] = 0;
  data[keywordBytes.length + 1] = 0;
  data[keywordBytes.length + 2] = 0;
  data[keywordBytes.length + 3] = 0;
  data[keywordBytes.length + 4] = 0;
  data.set(textBytes, keywordBytes.length + 5);
  return pngChunk("iTXt", data);
}

async function addPngMetadata(blob: Blob, job: CaptureJob, settings: OutputSettings): Promise<Uint8Array> {
  const original = new Uint8Array(await blob.arrayBuffer());
  if (!hasMetadata(settings)) return original;
  const chunks: Uint8Array[] = [];
  if (settings.showUrl) chunks.push(internationalTextChunk("SourceURL", job.init.url));
  if (settings.showTimestamp) chunks.push(internationalTextChunk("CaptureTime", job.init.capturedAt));
  const insertAt = original.length - 12;
  const extraLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(original.length + extraLength);
  output.set(original.subarray(0, insertAt), 0);
  let offset = insertAt;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  output.set(original.subarray(insertAt), offset);
  return output;
}

async function renderPng(jobId: string, settings: OutputSettings): Promise<OutputReady> {
  const job = requireJob(jobId);
  if (!job.complete || !job.tiles.length) throw new Error("This capture is not ready yet.");
  await Promise.all([document.fonts.load("600 12px Geist Mono"), document.fonts.load("500 11px Geist Mono")]);
  const firstBitmap = job.tiles[0]!.bitmap;
  const pixelRatio = firstBitmap.width / job.init.viewportWidth;
  const width = firstBitmap.width;
  if (width > MAX_CANVAS_DIMENSION) throw new Error("This viewport is wider than Chromium can encode as PNG.");
  const headerCssHeight = hasMetadata(settings) ? (settings.showUrl && settings.showTimestamp ? 76 : 54) : 0;
  const headerHeight = Math.round(headerCssHeight * pixelRatio);
  const totalHeight = headerHeight + Math.round((job.documentHeight - job.init.startY) * pixelRatio);
  const safeHeight = Math.max(1, Math.min(MAX_CANVAS_DIMENSION, Math.floor(MAX_CANVAS_PIXELS / width)));
  const chunkCount = Math.ceil(totalHeight / safeHeight);
  const encodedChunks: Uint8Array[] = [];

  for (let index = 0; index < chunkCount; index += 1) {
    const start = index * safeHeight;
    const end = Math.min(totalHeight, start + safeHeight);
    const raw = await renderPngChunk(job, settings, width, pixelRatio, headerHeight, start, end);
    encodedChunks.push(await addPngMetadata(raw, job, settings));
  }

  let blob: Blob;
  let filename: string;
  let kind: OutputReady["kind"];
  if (encodedChunks.length === 1) {
    blob = new Blob([encodedChunks[0] as BlobPart], { type: "image/png" });
    filename = `${safeBaseName(job)}.png`;
    kind = "png";
  } else {
    const files: Record<string, Uint8Array> = {};
    encodedChunks.forEach((bytes, index) => {
      files[`${safeBaseName(job)}_part-${String(index + 1).padStart(3, "0")}.png`] = bytes;
    });
    blob = new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: "application/zip" });
    filename = `${safeBaseName(job)}_PNG-parts.zip`;
    kind = "png-zip";
  }
  const blobUrl = URL.createObjectURL(blob);
  job.blobUrls.add(blobUrl);
  return { blobUrl, filename, kind, bytes: blob.size, fileCount: encodedChunks.length };
}

chrome.runtime.onMessage.addListener((request: RuntimeRequest, _sender, sendResponse: (response: MessageResponse<CaptureJobSummary | OutputReady>) => void) => {
  if (!isRendererMessage(request.type)) return false;

  const handle = async (): Promise<MessageResponse<CaptureJobSummary | OutputReady>> => {
    try {
      switch (request.type) {
        case "JOB_INIT":
          initializeJob(request.job);
          return { ok: true };
        case "JOB_TILE":
          await addTile(request.tile);
          return { ok: true };
        case "JOB_COMPLETE":
          completeJob(request.jobId, request.documentHeight, request.hints);
          return { ok: true };
        case "GET_JOB":
          return { ok: true, data: await summarizeJob(request.jobId) };
        case "RENDER_PDF":
          return { ok: true, data: await renderPdf(request.jobId, request.settings) };
        case "RENDER_PNG":
          return { ok: true, data: await renderPng(request.jobId, request.settings) };
        case "JOB_RELEASE":
          releaseJob(request.jobId);
          return { ok: true };
        default:
          return { ok: false, error: "Unsupported PurePane renderer request." };
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };

  void handle().then(sendResponse);
  return true;
});
