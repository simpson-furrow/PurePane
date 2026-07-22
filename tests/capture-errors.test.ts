import { describe, expect, it } from "vitest";
import { CaptureFailure, isKnownProtectedUrl, issueFromError } from "../src/shared/capture-errors";

describe("capture error classification", () => {
  it.each([
    "chrome://settings/",
    "edge://extensions/",
    "brave://settings/",
    "view-source:https://example.com/",
    "chrome-extension://example/options.html",
    "https://chromewebstore.google.com/detail/example/abcdefghijklmnop",
    "https://chrome.google.com/webstore/detail/example/abcdefghijklmnop",
  ])("recognizes protected page URL %s", (url) => {
    expect(isKnownProtectedUrl(url)).toBe(true);
  });

  it("does not block ordinary webpages", () => {
    expect(isKnownProtectedUrl("https://example.com/long-page")).toBe(false);
  });

  it("maps Chromium scripting failures to the protected-page recovery action", () => {
    const issue = issueFromError(new Error("The extensions gallery cannot be scripted."));
    expect(issue).toMatchObject({
      code: "PROTECTED_PAGE",
      title: "Full-page capture unavailable",
      action: "capture-visible",
    });
  });

  it("preserves typed capture failures and keeps diagnostics out of the primary message", () => {
    const issue = issueFromError(new CaptureFailure("SCROLL_STALLED", "Requested 3200px, remained at 2400px."));
    expect(issue.code).toBe("SCROLL_STALLED");
    expect(issue.message).toMatch(/retried/i);
    expect(issue.details).toContain("3200px");
  });
});
