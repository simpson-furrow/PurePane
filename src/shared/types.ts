export type CaptureMode = "full" | "visible";
export type StartPosition = "top" | "current";
export type PaperSize = "a4" | "letter";
export type PaperOrientation = "portrait" | "landscape";

export interface CaptureSettings {
  mode: CaptureMode;
  startPosition: StartPosition;
  delaySeconds: number;
  autoCleanup: boolean;
  fixedOnce: boolean;
}

export interface OutputSettings {
  paperSize: PaperSize;
  orientation: PaperOrientation;
  smartBreaks: boolean;
  showUrl: boolean;
  showTimestamp: boolean;
}

export interface StoredSettings {
  defaults: CaptureSettings;
  output: OutputSettings;
  siteRules: Record<string, string[]>;
}

export interface PageMetrics {
  startY: number;
  scrollY: number;
  viewportWidth: number;
  viewportHeight: number;
  scrollViewportHeight: number;
  documentHeight: number;
  maxScrollY: number;
  atBottom: boolean;
  devicePixelRatio: number;
}

export type CaptureErrorCode =
  | "PROTECTED_PAGE"
  | "SCROLL_STALLED"
  | "CAPTURE_TIMEOUT"
  | "TILE_LIMIT_REACHED"
  | "VIEWPORT_CHANGED"
  | "TAB_CHANGED"
  | "CANCELLED"
  | "CAPTURE_FAILED";

export interface CaptureIssue {
  code: CaptureErrorCode;
  title: string;
  message: string;
  action?: "capture-visible";
  details?: string;
}

export interface CaptureStatus {
  state: "idle" | "selecting" | "capturing" | "done" | "error";
  progress?: number;
  error?: CaptureIssue;
}

export interface PageCapabilities {
  fullPage: boolean;
  visibleArea: boolean;
  issue?: CaptureIssue;
}

export interface PreparePayload {
  startPosition: StartPosition;
  autoCleanup: boolean;
  fixedOnce: boolean;
  selectors: string[];
}

export interface AvoidRange {
  startY: number;
  endY: number;
  priority: "strong" | "normal";
}

export interface PageBreakHints {
  avoid: AvoidRange[];
  preferred: number[];
}

export type RuntimeRequest =
  | { type: "GET_STATE" }
  | { type: "GET_PAGE_CAPABILITIES" }
  | { type: "START_CAPTURE"; settings: CaptureSettings }
  | { type: "CANCEL_CAPTURE" }
  | { type: "START_SELECTOR"; settings: CaptureSettings }
  | { type: "CLEAR_SITE_RULES"; origin: string }
  | { type: "SELECTOR_DONE"; selectors: string[]; remember: boolean; origin: string }
  | { type: "SELECTOR_CANCELLED" }
  | { type: "CAPTURE_AGAIN"; jobId: string }
  | { type: "DISCARD_RESULT"; jobId: string }
  | { type: "JOB_INIT"; job: CaptureJobInit }
  | { type: "JOB_TILE"; tile: CaptureTile }
  | { type: "JOB_COMPLETE"; jobId: string; documentHeight: number; hints: PageBreakHints }
  | { type: "GET_JOB"; jobId: string }
  | { type: "RENDER_PDF"; jobId: string; settings: OutputSettings }
  | { type: "RENDER_PNG"; jobId: string; settings: OutputSettings }
  | { type: "DOWNLOAD_OUTPUT"; jobId: string; output: OutputReady }
  | { type: "JOB_RELEASE"; jobId: string };

export type ContentRequest =
  | { type: "PREPARE_PAGE"; payload: PreparePayload }
  | { type: "SCROLL_TO"; y: number }
  | { type: "GET_PAGE_METRICS" }
  | { type: "HIDE_FIXED_ELEMENTS" }
  | { type: "GET_BREAK_HINTS" }
  | { type: "RESTORE_PAGE" }
  | { type: "ENTER_SELECTOR" };

export interface CaptureJobInit {
  id: string;
  url: string;
  title: string;
  capturedAt: string;
  sourceTabId: number;
  startY: number;
  viewportWidth: number;
  viewportHeight: number;
  documentHeight: number;
}

export interface CaptureTile {
  jobId: string;
  dataUrl: string;
  scrollY: number;
  viewportHeight: number;
  captureHeight: number;
  documentHeight: number;
}

export interface CaptureJobSummary {
  id: string;
  url: string;
  title: string;
  capturedAt: string;
  sourceTabId: number;
  viewportWidth: number;
  contentHeight: number;
  previewDataUrl: string;
  tileCount: number;
  expiresAt: number;
  estimatedPdfBytes: number;
  estimatedPngBytes: number;
}

export interface OutputReady {
  blobUrl: string;
  filename: string;
  kind: "pdf" | "png" | "png-zip";
  bytes: number;
  pageCount?: number;
  fileCount?: number;
}

export interface MessageResponse<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
  issue?: CaptureIssue;
}
