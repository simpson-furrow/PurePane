import type { CaptureErrorCode, CaptureIssue } from "./types";

const PROTECTED_PAGE_PATTERN = /Cannot access contents|The extensions gallery cannot be scripted|Missing host permission|Cannot access a chrome:\/\/ URL|This page cannot be scripted/i;

const RESTRICTED_SCHEMES = new Set([
  "about:",
  "brave:",
  "chrome:",
  "chrome-extension:",
  "devtools:",
  "edge:",
  "opera:",
  "view-source:",
  "vivaldi:",
]);

const ISSUE_COPY: Record<CaptureErrorCode, Pick<CaptureIssue, "title" | "message" | "action">> = {
  PROTECTED_PAGE: {
    title: "Full-page capture unavailable",
    message: "Chromium does not allow extensions to read or scroll this protected page. You can still capture the visible area.",
    action: "capture-visible",
  },
  SCROLL_STALLED: {
    title: "This page stopped scrolling",
    message: "PurePane retried the page, but its document scroller would not advance. The page may use a custom scrolling panel.",
  },
  CAPTURE_TIMEOUT: {
    title: "Capture took too long",
    message: "PurePane stopped after five minutes to prevent an endlessly loading page from consuming more memory.",
  },
  TILE_LIMIT_REACHED: {
    title: "Page is too long to finish safely",
    message: "PurePane reached its 300-viewport safety limit. Try starting from your current position instead.",
  },
  VIEWPORT_CHANGED: {
    title: "Browser size changed",
    message: "Keep the source tab at the same size until the capture finishes, then try again.",
  },
  TAB_CHANGED: {
    title: "Source tab changed",
    message: "Keep the source tab active until PurePane finishes capturing it.",
  },
  CANCELLED: {
    title: "Capture cancelled",
    message: "The capture was cancelled.",
  },
  CAPTURE_FAILED: {
    title: "Capture could not be completed",
    message: "PurePane encountered an unexpected browser error. Try the capture again.",
  },
};

export class CaptureFailure extends Error {
  readonly code: CaptureErrorCode;

  constructor(code: CaptureErrorCode, details?: string) {
    super(details || ISSUE_COPY[code].message);
    this.name = "CaptureFailure";
    this.code = code;
  }
}

export function captureIssue(code: CaptureErrorCode, details?: string): CaptureIssue {
  return { code, ...ISSUE_COPY[code], ...(details ? { details } : {}) };
}

export function issueFromError(error: unknown): CaptureIssue {
  if (error instanceof CaptureFailure) return captureIssue(error.code, error.message);
  const details = error instanceof Error ? error.message : String(error);
  if (PROTECTED_PAGE_PATTERN.test(details)) return captureIssue("PROTECTED_PAGE", details);
  return { ...captureIssue("CAPTURE_FAILED", details), message: details || ISSUE_COPY.CAPTURE_FAILED.message };
}

export function isKnownProtectedUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const url = new URL(rawUrl);
    if (RESTRICTED_SCHEMES.has(url.protocol)) return true;
    if (url.hostname === "chromewebstore.google.com") return true;
    return url.hostname === "chrome.google.com" && url.pathname.startsWith("/webstore");
  } catch {
    return false;
  }
}
