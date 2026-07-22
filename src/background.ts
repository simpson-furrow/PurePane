import { clearSiteRules, loadSettings, saveSiteRules } from "./shared/settings";
import { localIsoTimestamp } from "./shared/time";
import { CaptureFailure, captureIssue, isKnownProtectedUrl, issueFromError } from "./shared/capture-errors";
import { captureProgress, nextScrollTarget, SCROLL_TOLERANCE_PX, scrollAdvanced } from "./shared/scroll";
import type {
  CaptureStatus,
  CaptureJobInit,
  CaptureJobSummary,
  CaptureSettings,
  ContentRequest,
  MessageResponse,
  OutputReady,
  PageCapabilities,
  PageBreakHints,
  PageMetrics,
  RuntimeRequest,
} from "./shared/types";

interface ActiveCapture {
  tabId: number;
  windowId: number;
  jobId: string;
  cancelled: boolean;
}

interface PendingSelector {
  tabId: number;
  settings: CaptureSettings;
}

const MAX_TILES = 300;
const MAX_CAPTURE_MS = 5 * 60 * 1000;
const CAPTURE_INTERVAL_MS = 550;
const RENDERER_MESSAGES = new Set(["JOB_INIT", "JOB_TILE", "JOB_COMPLETE", "GET_JOB", "RENDER_PDF", "RENDER_PNG", "JOB_RELEASE"]);

let activeCapture: ActiveCapture | null = null;
let pendingSelector: PendingSelector | null = null;
let creatingOffscreen: Promise<void> | null = null;
const resultTabs = new Map<number, string>();
const downloadJobs = new Map<number, string>();
const pendingRelease = new Set<string>();

async function setStatus(status: CaptureStatus): Promise<void> {
  await chrome.storage.session.set({ purePaneStatus: status });
}

async function getStatus(): Promise<CaptureStatus> {
  const result = await chrome.storage.session.get("purePaneStatus");
  return (result.purePaneStatus as CaptureStatus | undefined) ?? { state: "idle" };
}

async function setBadge(tabId: number, text: string, color = "#2d6e4e"): Promise<void> {
  await chrome.action.setBadgeBackgroundColor({ tabId, color });
  await chrome.action.setBadgeText({ tabId, text });
}

async function currentTab(): Promise<chrome.tabs.Tab> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || tab.windowId === undefined) throw new Error("No active browser tab is available.");
  return tab;
}

async function assertTabStillActive(tabId: number, windowId: number): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (tab?.id !== tabId) throw new CaptureFailure("TAB_CHANGED");
}

async function injectContentScript(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
}

async function sendToContent<T = undefined>(tabId: number, request: ContentRequest): Promise<T> {
  const response = await chrome.tabs.sendMessage(tabId, request) as MessageResponse<T>;
  if (!response?.ok) throw new Error(response?.error ?? "The webpage did not respond to PurePane.");
  return response.data as T;
}

async function ensureOffscreenDocument(): Promise<void> {
  const url = chrome.runtime.getURL("offscreen.html");
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [url] });
  if (contexts.length) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: [chrome.offscreen.Reason.BLOBS],
      justification: "Retain captured pixels locally and render user-selected PDF or PNG output.",
    }).finally(() => {
      creatingOffscreen = null;
    });
  }
  await creatingOffscreen;
}

async function sendToRenderer<T = undefined>(request: RuntimeRequest): Promise<T> {
  await ensureOffscreenDocument();
  const response = await chrome.runtime.sendMessage(request) as MessageResponse<T>;
  if (!response?.ok) throw new Error(response?.error ?? "The PurePane renderer did not respond.");
  return response.data as T;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function runCountdown(tabId: number, seconds: number): Promise<void> {
  for (let remaining = seconds; remaining > 0; remaining -= 1) {
    await setBadge(tabId, String(remaining), "#173f2d");
    await chrome.action.setTitle({ tabId, title: `PurePane captures in ${remaining}…` });
    await wait(1000);
  }
}

function pageOrigin(tab: chrome.tabs.Tab): string {
  try {
    return tab.url ? new URL(tab.url).origin : "";
  } catch {
    return "";
  }
}

function pageCapabilities(tab: chrome.tabs.Tab): PageCapabilities {
  if (isKnownProtectedUrl(tab.url)) {
    return { fullPage: false, visibleArea: true, issue: captureIssue("PROTECTED_PAGE") };
  }
  return { fullPage: true, visibleArea: true };
}

async function assertFullPageAccess(tab: chrome.tabs.Tab): Promise<void> {
  if (tab.id === undefined) throw new Error("No active browser tab is available.");
  if (!pageCapabilities(tab).fullPage) throw new CaptureFailure("PROTECTED_PAGE");
  await injectContentScript(tab.id);
}

function newJob(tab: chrome.tabs.Tab): ActiveCapture {
  if (tab.id === undefined || tab.windowId === undefined) throw new Error("The selected tab cannot be captured.");
  return { tabId: tab.id, windowId: tab.windowId, jobId: crypto.randomUUID(), cancelled: false };
}

async function captureViewport(windowId: number): Promise<string> {
  return chrome.tabs.captureVisibleTab(windowId, { format: "png" });
}

function jobInit(tab: chrome.tabs.Tab, job: ActiveCapture, metrics: PageMetrics): CaptureJobInit {
  return {
    id: job.jobId,
    url: tab.url ?? "",
    title: tab.title ?? "PurePane capture",
    capturedAt: localIsoTimestamp(),
    sourceTabId: job.tabId,
    startY: metrics.startY,
    viewportWidth: metrics.viewportWidth,
    viewportHeight: metrics.viewportHeight,
    documentHeight: metrics.documentHeight,
  };
}

async function registerResultTab(tabId: number, jobId: string): Promise<void> {
  await hydrateResultTabs();
  resultTabs.set(tabId, jobId);
  const serialized = Object.fromEntries([...resultTabs.entries()].map(([id, value]) => [String(id), value]));
  await chrome.storage.session.set({ purePaneResultTabs: serialized });
}

async function hydrateResultTabs(): Promise<void> {
  const stored = await chrome.storage.session.get("purePaneResultTabs");
  const serialized = stored.purePaneResultTabs as Record<string, string> | undefined;
  if (!serialized) return;
  Object.entries(serialized).forEach(([tabId, jobId]) => {
    const numericId = Number(tabId);
    if (Number.isFinite(numericId) && !resultTabs.has(numericId)) resultTabs.set(numericId, jobId);
  });
}

async function unregisterResultTab(tabId: number): Promise<string | undefined> {
  await hydrateResultTabs();
  const jobId = resultTabs.get(tabId);
  resultTabs.delete(tabId);
  const serialized = Object.fromEntries([...resultTabs.entries()].map(([id, value]) => [String(id), value]));
  await chrome.storage.session.set({ purePaneResultTabs: serialized });
  return jobId;
}

function hasActiveDownload(jobId: string): boolean {
  return [...downloadJobs.values()].includes(jobId);
}

async function releaseWhenSafe(jobId: string): Promise<void> {
  if (hasActiveDownload(jobId)) {
    pendingRelease.add(jobId);
    return;
  }
  await sendToRenderer({ type: "JOB_RELEASE", jobId }).catch(() => undefined);
}

async function openResults(job: ActiveCapture): Promise<void> {
  const result = await chrome.tabs.create({ url: chrome.runtime.getURL(`results.html?job=${encodeURIComponent(job.jobId)}`) });
  if (result.id !== undefined) await registerResultTab(result.id, job.jobId);
  await setBadge(job.tabId, "✓", "#2d6e4e");
  await chrome.action.setTitle({ tabId: job.tabId, title: "PurePane capture ready" });
  await setStatus({ state: "done", progress: 100 });
}

async function executeCapture(tab: chrome.tabs.Tab, settings: CaptureSettings, extraSelectors: string[]): Promise<void> {
  const job = activeCapture;
  if (!job || tab.id !== job.tabId) return;
  let prepared = false;
  let jobStarted = false;
  let finalDocumentHeight = 0;
  let success = false;

  try {
    await setStatus({ state: "capturing", progress: 0 });
    await runCountdown(job.tabId, settings.delaySeconds);
    if (job.cancelled) throw new CaptureFailure("CANCELLED");
    await assertTabStillActive(job.tabId, job.windowId);

    const stored = await loadSettings();
    const selectors = [...(stored.siteRules[pageOrigin(tab)] ?? []), ...extraSelectors];
    let metrics: PageMetrics;

    try {
      await injectContentScript(job.tabId);
      metrics = await sendToContent<PageMetrics>(job.tabId, {
        type: "PREPARE_PAGE",
        payload: {
          startPosition: settings.mode === "visible" ? "current" : settings.startPosition,
          autoCleanup: settings.autoCleanup,
          fixedOnce: settings.fixedOnce && settings.mode === "full",
          selectors,
        },
      });
      prepared = true;
    } catch (error) {
      if (settings.mode === "full") throw error;
      const freshTab = await chrome.tabs.get(job.tabId);
      metrics = {
        startY: 0,
        scrollY: 0,
        viewportWidth: Math.max(1, freshTab.width ?? 1280),
        viewportHeight: Math.max(1, freshTab.height ?? 720),
        scrollViewportHeight: Math.max(1, freshTab.height ?? 720),
        documentHeight: Math.max(1, freshTab.height ?? 720),
        maxScrollY: 0,
        atBottom: true,
        devicePixelRatio: 1,
      };
    }

    if (settings.mode === "visible") {
      metrics = {
        ...metrics,
        startY: metrics.scrollY,
        scrollViewportHeight: metrics.viewportHeight,
        documentHeight: metrics.scrollY + metrics.viewportHeight,
      };
    }

    finalDocumentHeight = metrics.documentHeight;
    await sendToRenderer({ type: "JOB_INIT", job: jobInit(tab, job, metrics) });
    jobStarted = true;

    if (settings.mode === "visible") {
      await assertTabStillActive(job.tabId, job.windowId);
      const dataUrl = await captureViewport(job.windowId);
      await sendToRenderer({
        type: "JOB_TILE",
        tile: {
          jobId: job.jobId,
          dataUrl,
          scrollY: metrics.scrollY,
          viewportHeight: metrics.scrollViewportHeight,
          captureHeight: metrics.viewportHeight,
          documentHeight: metrics.documentHeight,
        },
      });
    } else {
      const startedAt = Date.now();
      let targetY = metrics.startY;
      let coveredUntil = metrics.startY;
      let lastCaptureAt = 0;
      let lastCapturedY: number | null = null;

      for (let index = 0; index < MAX_TILES; index += 1) {
        if (job.cancelled) throw new CaptureFailure("CANCELLED");
        if (Date.now() - startedAt > MAX_CAPTURE_MS) throw new CaptureFailure("CAPTURE_TIMEOUT");
        const elapsed = Date.now() - lastCaptureAt;
        if (elapsed < CAPTURE_INTERVAL_MS) await wait(CAPTURE_INTERVAL_MS - elapsed);
        await assertTabStillActive(job.tabId, job.windowId);
        const scrolled = await sendToContent<PageMetrics>(job.tabId, { type: "SCROLL_TO", y: targetY });
        if (
          scrolled.viewportWidth !== metrics.viewportWidth
          || scrolled.viewportHeight !== metrics.viewportHeight
          || scrolled.scrollViewportHeight !== metrics.scrollViewportHeight
        ) {
          throw new CaptureFailure("VIEWPORT_CHANGED");
        }

        finalDocumentHeight = Math.max(finalDocumentHeight, scrolled.documentHeight);
        if (lastCapturedY !== null && !scrollAdvanced(lastCapturedY, scrolled.scrollY)) {
          const confirmed = await sendToContent<PageMetrics>(job.tabId, { type: "GET_PAGE_METRICS" });
          finalDocumentHeight = Math.max(finalDocumentHeight, confirmed.documentHeight, coveredUntil);
          if (confirmed.atBottom) break;
          throw new CaptureFailure(
            "SCROLL_STALLED",
            `Requested ${Math.round(targetY)}px, remained at ${Math.round(scrolled.scrollY)}px, maximum ${Math.round(scrolled.maxScrollY)}px.`,
          );
        }

        await assertTabStillActive(job.tabId, job.windowId);
        const dataUrl = await captureViewport(job.windowId);
        lastCaptureAt = Date.now();
        await sendToRenderer({
          type: "JOB_TILE",
          tile: {
            jobId: job.jobId,
            dataUrl,
            scrollY: scrolled.scrollY,
            viewportHeight: scrolled.scrollViewportHeight,
            captureHeight: scrolled.viewportHeight,
            documentHeight: finalDocumentHeight,
          },
        });
        lastCapturedY = scrolled.scrollY;

        coveredUntil = Math.max(coveredUntil, scrolled.scrollY + scrolled.scrollViewportHeight);
        const progress = captureProgress(metrics.startY, coveredUntil, finalDocumentHeight);
        await setStatus({ state: "capturing", progress });
        await setBadge(job.tabId, String(Math.max(1, Math.round(progress / 10))), "#2d6e4e");

        if (index === 0 && settings.fixedOnce) await sendToContent(job.tabId, { type: "HIDE_FIXED_ELEMENTS" });
        if (scrolled.atBottom) {
          await wait(280);
          const confirmed = await sendToContent<PageMetrics>(job.tabId, { type: "GET_PAGE_METRICS" });
          if (
            confirmed.viewportWidth !== metrics.viewportWidth
            || confirmed.viewportHeight !== metrics.viewportHeight
            || confirmed.scrollViewportHeight !== metrics.scrollViewportHeight
          ) {
            throw new CaptureFailure("VIEWPORT_CHANGED");
          }
          finalDocumentHeight = Math.max(finalDocumentHeight, confirmed.documentHeight, coveredUntil);
          const heightStable = Math.abs(confirmed.documentHeight - scrolled.documentHeight) <= SCROLL_TOLERANCE_PX;
          if (confirmed.atBottom && heightStable) break;
          targetY = nextScrollTarget(confirmed);
        } else {
          targetY = nextScrollTarget(scrolled);
        }

        if (targetY <= scrolled.scrollY + SCROLL_TOLERANCE_PX) {
          throw new CaptureFailure(
            "SCROLL_STALLED",
            `The page reported ${Math.round(finalDocumentHeight)}px of content but only ${Math.round(coveredUntil)}px was reachable.`,
          );
        }
        if (index === MAX_TILES - 1) throw new CaptureFailure("TILE_LIMIT_REACHED");
      }
    }

    const hints = prepared
      ? await sendToContent<PageBreakHints>(job.tabId, { type: "GET_BREAK_HINTS" }).catch(() => ({ avoid: [], preferred: [] }))
      : { avoid: [], preferred: [] };
    await sendToRenderer({ type: "JOB_COMPLETE", jobId: job.jobId, documentHeight: finalDocumentHeight, hints });
    success = true;
  } catch (error) {
    const issue = issueFromError(error);
    if (issue.code === "CANCELLED") {
      await setStatus({ state: "idle" });
      await setBadge(job.tabId, "");
      await chrome.action.setTitle({ tabId: job.tabId, title: "Capture page with PurePane" });
    } else {
      await setStatus({ state: "error", error: issue });
      await setBadge(job.tabId, "!", "#b84835");
      await chrome.action.setTitle({ tabId: job.tabId, title: `PurePane: ${issue.title}` });
    }
    if (jobStarted) await sendToRenderer({ type: "JOB_RELEASE", jobId: job.jobId }).catch(() => undefined);
  } finally {
    if (prepared) await sendToContent(job.tabId, { type: "RESTORE_PAGE" }).catch(() => undefined);
    activeCapture = null;
  }

  if (success) {
    try {
      await openResults(job);
    } catch (error) {
      const issue = issueFromError(error);
      await setStatus({ state: "error", error: issue });
      await setBadge(job.tabId, "!", "#b84835");
    }
  }
}

async function launchCapture(tab: chrome.tabs.Tab, settings: CaptureSettings, extraSelectors: string[] = []): Promise<void> {
  if (activeCapture) throw new Error("A PurePane capture is already running.");
  if (settings.mode === "full") await assertFullPageAccess(tab);
  const job = newJob(tab);
  activeCapture = job;
  await setBadge(job.tabId, "…", "#173f2d");
  void executeCapture(tab, settings, extraSelectors);
}

async function startSelector(tab: chrome.tabs.Tab, settings: CaptureSettings): Promise<void> {
  if (activeCapture || pendingSelector) throw new Error("PurePane is already active on a page.");
  if (tab.id === undefined) throw new Error("No active browser tab is available.");
  await injectContentScript(tab.id);
  pendingSelector = { tabId: tab.id, settings };
  try {
    await setStatus({ state: "selecting" });
    await sendToContent(tab.id, { type: "ENTER_SELECTOR" });
  } catch (error) {
    pendingSelector = null;
    throw error;
  }
}

async function captureAgain(jobId: string): Promise<void> {
  const summary = await sendToRenderer<CaptureJobSummary>({ type: "GET_JOB", jobId });
  const tab = await chrome.tabs.get(summary.sourceTabId);
  await chrome.tabs.update(summary.sourceTabId, { active: true });
  const settings = await loadSettings();
  await releaseWhenSafe(jobId);
  await launchCapture(tab, settings.defaults);
}

async function startDownload(jobId: string, output: OutputReady): Promise<number> {
  const downloadId = await chrome.downloads.download({
    url: output.blobUrl,
    filename: output.filename,
    conflictAction: "uniquify",
    saveAs: true,
  });
  downloadJobs.set(downloadId, jobId);
  return downloadId;
}

chrome.runtime.onMessage.addListener((request: RuntimeRequest, sender, sendResponse: (response: MessageResponse<unknown>) => void) => {
  if (RENDERER_MESSAGES.has(request.type)) return false;

  const handle = async (): Promise<MessageResponse<unknown>> => {
    try {
      switch (request.type) {
        case "GET_STATE":
          return { ok: true, data: await getStatus() };
        case "GET_PAGE_CAPABILITIES":
          return { ok: true, data: pageCapabilities(await currentTab()) };
        case "START_CAPTURE":
          await launchCapture(await currentTab(), request.settings);
          return { ok: true };
        case "CANCEL_CAPTURE":
          if (!activeCapture) throw new Error("There is no active capture to cancel.");
          activeCapture.cancelled = true;
          return { ok: true };
        case "START_SELECTOR":
          await startSelector(await currentTab(), request.settings);
          return { ok: true };
        case "CLEAR_SITE_RULES":
          await clearSiteRules(request.origin);
          return { ok: true };
        case "SELECTOR_DONE": {
          const tab = sender.tab;
          if (!pendingSelector || !tab?.id || pendingSelector.tabId !== tab.id) throw new Error("The element selection session expired.");
          const settings = pendingSelector.settings;
          pendingSelector = null;
          if (request.remember) {
            const stored = await loadSettings();
            await saveSiteRules(request.origin, [...(stored.siteRules[request.origin] ?? []), ...request.selectors]);
          }
          await launchCapture(tab, settings, request.selectors);
          return { ok: true };
        }
        case "SELECTOR_CANCELLED":
          pendingSelector = null;
          await setStatus({ state: "idle" });
          return { ok: true };
        case "CAPTURE_AGAIN":
          await captureAgain(request.jobId);
          return { ok: true };
        case "DISCARD_RESULT":
          await releaseWhenSafe(request.jobId);
          if (sender.tab?.id !== undefined) await unregisterResultTab(sender.tab.id);
          return { ok: true };
        case "DOWNLOAD_OUTPUT":
          return { ok: true, data: await startDownload(request.jobId, request.output) };
        default:
          return { ok: false, error: "Unsupported PurePane request." };
      }
    } catch (error) {
      const issue = issueFromError(error);
      return { ok: false, error: issue.message, issue };
    }
  };

  void handle().then(sendResponse);
  return true;
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== "quick-capture") return;
  void (async () => {
    try {
      const [tab, settings] = await Promise.all([currentTab(), loadSettings()]);
      await launchCapture(tab, settings.defaults);
    } catch (error) {
      const tab = await currentTab().catch(() => null);
      const issue = issueFromError(error);
      await setStatus({ state: "error", error: issue });
      if (tab?.id) {
        await setBadge(tab.id, "!", "#b84835");
        await chrome.action.setTitle({ tabId: tab.id, title: `PurePane: ${issue.title}` });
      }
    }
  })();
});

chrome.downloads.onChanged.addListener((delta) => {
  const jobId = downloadJobs.get(delta.id);
  const finished = delta.state?.current === "complete" || delta.state?.current === "interrupted" || Boolean(delta.error?.current);
  if (!jobId || !finished) return;
  downloadJobs.delete(delta.id);
  if (pendingRelease.has(jobId) && !hasActiveDownload(jobId)) {
    pendingRelease.delete(jobId);
    void sendToRenderer({ type: "JOB_RELEASE", jobId }).catch(() => undefined);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (pendingSelector?.tabId === tabId) pendingSelector = null;
  if (activeCapture?.tabId === tabId) activeCapture.cancelled = true;
  void unregisterResultTab(tabId).then((jobId) => jobId ? releaseWhenSafe(jobId) : undefined);
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  void chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  void setStatus({ state: "idle" });
});
