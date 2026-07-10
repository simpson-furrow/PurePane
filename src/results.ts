import { loadSettings } from "./shared/settings";
import type {
  CaptureJobSummary,
  MessageResponse,
  OutputReady,
  OutputSettings,
  PaperOrientation,
  PaperSize,
  RuntimeRequest,
} from "./shared/types";

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`PurePane results is missing ${selector}.`);
  return element;
}

const previewTitle = required<HTMLElement>("#preview-title");
const dimensions = required<HTMLElement>("#dimensions");
const preview = required<HTMLImageElement>("#preview");
const previewLoading = required<HTMLElement>("#preview-loading");
const sourceUrl = required<HTMLAnchorElement>("#source-url");
const capturedAt = required<HTMLElement>("#captured-at");
const paperFormat = required<HTMLSelectElement>("#paper-format");
const smartBreaks = required<HTMLInputElement>("#smart-breaks");
const showUrl = required<HTMLInputElement>("#show-url");
const showTimestamp = required<HTMLInputElement>("#show-timestamp");
const downloadPdf = required<HTMLButtonElement>("#download-pdf");
const downloadPng = required<HTMLButtonElement>("#download-png");
const pdfDetail = required<HTMLElement>("#pdf-detail");
const pngDetail = required<HTMLElement>("#png-detail");
const captureAgain = required<HTMLButtonElement>("#capture-again");
const discard = required<HTMLButtonElement>("#discard");
const openSettings = required<HTMLButtonElement>("#open-settings");
const status = required<HTMLElement>("#status");
const jobParameter = new URLSearchParams(location.search).get("job");
if (!jobParameter) throw new Error("The PurePane results URL does not include a capture job.");
const jobId: string = jobParameter;

function showStatus(message: string, error = false): void {
  status.textContent = message;
  status.classList.add("visible");
  status.classList.toggle("error", error);
}

function clearStatus(): void {
  status.textContent = "";
  status.classList.remove("visible", "error");
}

async function send<T = undefined>(request: RuntimeRequest): Promise<T> {
  const response = await chrome.runtime.sendMessage(request) as MessageResponse<T>;
  if (!response?.ok) throw new Error(response?.error ?? "PurePane did not respond.");
  return response.data as T;
}

function parseFormat(): { paperSize: PaperSize; orientation: PaperOrientation } {
  const [size, orientation] = paperFormat.value.split(":");
  return {
    paperSize: size === "letter" ? "letter" : "a4",
    orientation: orientation === "landscape" ? "landscape" : "portrait",
  };
}

function outputSettings(): OutputSettings {
  return {
    ...parseFormat(),
    smartBreaks: smartBreaks.checked,
    showUrl: showUrl.checked,
    showTimestamp: showTimestamp.checked,
  };
}

function formatName(): string {
  const settings = outputSettings();
  return `${settings.paperSize === "a4" ? "A4" : "US Letter"} · ${settings.orientation === "portrait" ? "Portrait" : "Landscape"}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function updateFormatLabel(): void {
  pdfDetail.textContent = formatName();
}

function setDownloading(active: boolean): void {
  downloadPdf.disabled = active;
  downloadPng.disabled = active;
}

async function renderAndDownload(kind: "pdf" | "png"): Promise<void> {
  setDownloading(true);
  showStatus(kind === "pdf" ? "Laying out PDF pages…" : "Stitching high-resolution PNG…");
  try {
    const output = await send<OutputReady>({
      type: kind === "pdf" ? "RENDER_PDF" : "RENDER_PNG",
      jobId,
      settings: outputSettings(),
    });
    await send<number>({ type: "DOWNLOAD_OUTPUT", jobId, output });
    if (kind === "pdf") {
      pdfDetail.textContent = `${formatName()} · ${output.pageCount ?? 1} page${output.pageCount === 1 ? "" : "s"} · ${formatBytes(output.bytes)}`;
    } else {
      pngDetail.textContent = output.kind === "png-zip"
        ? `${output.fileCount} PNG sections in ZIP · ${formatBytes(output.bytes)}`
        : `Continuous PNG · ${formatBytes(output.bytes)}`;
    }
    showStatus("Ready in your browser’s download dialog.");
  } catch (error) {
    showStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    setDownloading(false);
  }
}

async function initialize(): Promise<void> {
  try {
    const [summary, stored] = await Promise.all([
      send<CaptureJobSummary>({ type: "GET_JOB", jobId }),
      loadSettings(),
    ]);
    previewTitle.textContent = summary.title || "Captured webpage";
    dimensions.textContent = `${Math.round(summary.viewportWidth)} × ${Math.round(summary.contentHeight)} CSS px · ${summary.tileCount} tile${summary.tileCount === 1 ? "" : "s"}`;
    preview.src = summary.previewDataUrl;
    preview.onload = () => {
      preview.style.display = "block";
      previewLoading.remove();
    };
    sourceUrl.href = summary.url;
    sourceUrl.textContent = summary.url;
    capturedAt.textContent = summary.capturedAt;
    paperFormat.value = `${stored.output.paperSize}:${stored.output.orientation}`;
    smartBreaks.checked = stored.output.smartBreaks;
    showUrl.checked = stored.output.showUrl;
    showTimestamp.checked = stored.output.showTimestamp;
    updateFormatLabel();
    pdfDetail.textContent = `${formatName()} · est. ${formatBytes(summary.estimatedPdfBytes)}`;
    pngDetail.textContent = `Continuous PNG · est. ${formatBytes(summary.estimatedPngBytes)}`;
  } catch (error) {
    previewLoading.textContent = "Capture unavailable";
    showStatus(error instanceof Error ? error.message : String(error), true);
    setDownloading(true);
  }
}

paperFormat.addEventListener("change", () => {
  updateFormatLabel();
  clearStatus();
});
[smartBreaks, showUrl, showTimestamp].forEach((control) => control.addEventListener("change", clearStatus));
downloadPdf.addEventListener("click", () => void renderAndDownload("pdf"));
downloadPng.addEventListener("click", () => void renderAndDownload("png"));
openSettings.addEventListener("click", () => void chrome.runtime.openOptionsPage());

captureAgain.addEventListener("click", () => {
  showStatus("Returning to the source page…");
  void send({ type: "CAPTURE_AGAIN", jobId }).then(() => window.close()).catch((error: unknown) => {
    showStatus(error instanceof Error ? error.message : String(error), true);
  });
});

discard.addEventListener("click", () => {
  void send({ type: "DISCARD_RESULT", jobId }).finally(() => window.close());
});

void initialize();
