import type { ContentRequest, MessageResponse, PageBreakHints, PageMetrics, PreparePayload } from "./shared/types";
import { atReachableBottom, SCROLL_TOLERANCE_PX } from "./shared/scroll";

declare global {
  interface Window {
    __screenGrabInstalled?: boolean;
  }
}

interface SavedVisibility {
  value: string;
  priority: string;
}

interface CaptureState {
  originalScrollX: number;
  originalScrollY: number;
  originalScrollBehavior: SavedVisibility;
  originalScrollSnapType: SavedVisibility;
  scrollElement: HTMLElement;
  startY: number;
  hidden: Map<HTMLElement, SavedVisibility>;
  fixedElements: HTMLElement[];
}

interface SelectorState {
  root: HTMLDivElement;
  selected: Array<{ element: HTMLElement; selector: string; visibility: SavedVisibility }>;
  hovered: HTMLElement | null;
  remember: boolean;
  style: HTMLStyleElement;
}

if (!window.__screenGrabInstalled) {
  window.__screenGrabInstalled = true;

  let captureState: CaptureState | null = null;
  let selectorState: SelectorState | null = null;

  const OVERLAY_TERMS = /(?:cookie|consent|gdpr|privacy[-_ ]?notice|chat|intercom|crisp|drift|zendesk|hubspot|freshchat|livechat|advert|\bad[-_ ]|adservice|promo[-_ ]?(?:popup|modal)|newsletter[-_ ]?popup)/i;

  function getScrollElement(): HTMLElement {
    return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : document.documentElement;
  }

  function getDocumentHeight(): number {
    const scrollElement = getScrollElement();
    return Math.max(scrollElement.clientHeight, scrollElement.scrollHeight);
  }

  function metrics(startY = captureState?.startY ?? window.scrollY): PageMetrics {
    const scrollElement = getScrollElement();
    const scrollY = Math.max(0, scrollElement.scrollTop, window.scrollY);
    const viewportHeight = window.innerHeight;
    const scrollViewportHeight = Math.max(1, scrollElement.clientHeight || viewportHeight);
    const documentHeight = Math.max(scrollViewportHeight, scrollElement.scrollHeight);
    const maxScrollY = Math.max(0, documentHeight - scrollViewportHeight);
    return {
      startY,
      scrollY,
      viewportWidth: window.innerWidth,
      viewportHeight,
      scrollViewportHeight,
      documentHeight,
      maxScrollY,
      atBottom: atReachableBottom(scrollY, scrollViewportHeight, documentHeight),
      devicePixelRatio: window.devicePixelRatio || 1,
    };
  }

  function saveStyle(element: HTMLElement, property: string): SavedVisibility {
    return {
      value: element.style.getPropertyValue(property),
      priority: element.style.getPropertyPriority(property),
    };
  }

  function saveVisibility(element: HTMLElement): SavedVisibility {
    return saveStyle(element, "visibility");
  }

  function hideElement(element: HTMLElement, hidden: Map<HTMLElement, SavedVisibility>): void {
    if (!hidden.has(element)) hidden.set(element, saveVisibility(element));
    element.style.setProperty("visibility", "hidden", "important");
  }

  function restoreVisibility(element: HTMLElement, saved: SavedVisibility): void {
    if (saved.value) element.style.setProperty("visibility", saved.value, saved.priority);
    else element.style.removeProperty("visibility");
  }

  function restoreStyle(element: HTMLElement, property: string, saved: SavedVisibility): void {
    if (saved.value) element.style.setProperty(property, saved.value, saved.priority);
    else element.style.removeProperty(property);
  }

  function isVisible(element: HTMLElement, style = getComputedStyle(element)): boolean {
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 2 && rect.height > 2 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
  }

  function overlaySignature(element: HTMLElement): string {
    return [
      element.id,
      element.className,
      element.getAttribute("role"),
      element.getAttribute("aria-label"),
      element.getAttribute("data-testid"),
      element.getAttribute("data-widget"),
      element.textContent?.slice(0, 240),
    ].filter((value): value is string => typeof value === "string").join(" ");
  }

  function findAutomaticOverlays(): HTMLElement[] {
    const matches: HTMLElement[] = [];
    const elements = document.body?.querySelectorAll<HTMLElement>("*") ?? [];
    const limit = Math.min(elements.length, 25_000);

    for (let index = 0; index < limit; index += 1) {
      const element = elements[index];
      if (!element || element.closest("[data-screengrab-ui]")) continue;
      const style = getComputedStyle(element);
      if (style.position !== "fixed" && style.position !== "sticky") continue;
      if (!isVisible(element, style) || !OVERLAY_TERMS.test(overlaySignature(element))) continue;

      const rect = element.getBoundingClientRect();
      const areaRatio = (rect.width * rect.height) / Math.max(1, window.innerWidth * window.innerHeight);
      const nearEdge = rect.bottom >= window.innerHeight - 32 || rect.right >= window.innerWidth - 32 || rect.top <= 32;
      if (areaRatio >= 0.002 && (nearEdge || areaRatio >= 0.12)) matches.push(element);
    }

    return matches.filter((candidate) => !matches.some((other) => other !== candidate && other.contains(candidate)));
  }

  function findInitiallyFixedElements(): HTMLElement[] {
    const elements = document.body?.querySelectorAll<HTMLElement>("*") ?? [];
    const fixed: HTMLElement[] = [];
    const limit = Math.min(elements.length, 25_000);

    for (let index = 0; index < limit; index += 1) {
      const element = elements[index];
      if (!element || element.closest("[data-screengrab-ui]")) continue;
      const style = getComputedStyle(element);
      if (style.position !== "fixed" && style.position !== "sticky") continue;
      if (!isVisible(element, style)) continue;
      const rect = element.getBoundingClientRect();
      const pinnedSticky = style.position === "sticky" && (rect.top <= 2 || rect.bottom >= window.innerHeight - 2);
      if (style.position === "fixed" || pinnedSticky) fixed.push(element);
    }

    return fixed.filter((candidate) => !fixed.some((other) => other !== candidate && other.contains(candidate)));
  }

  function applySelectors(selectors: string[], hidden: Map<HTMLElement, SavedVisibility>): void {
    for (const selector of selectors) {
      try {
        document.querySelectorAll<HTMLElement>(selector).forEach((element) => hideElement(element, hidden));
      } catch {
        // Ignore stale or invalid per-site rules instead of failing a capture.
      }
    }
  }

  function nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }

  async function settlePage(): Promise<void> {
    await nextFrame();
    let previousHeight = getDocumentHeight();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 140));
      const height = getDocumentHeight();
      if (height === previousHeight) return;
      previousHeight = height;
    }
  }

  async function restorePage(): Promise<void> {
    if (!captureState) return;
    for (const [element, saved] of captureState.hidden) restoreVisibility(element, saved);
    restoreStyle(captureState.scrollElement, "scroll-behavior", captureState.originalScrollBehavior);
    restoreStyle(captureState.scrollElement, "scroll-snap-type", captureState.originalScrollSnapType);
    window.scrollTo(captureState.originalScrollX, captureState.originalScrollY);
    captureState = null;
    await nextFrame();
  }

  async function preparePage(payload: PreparePayload): Promise<PageMetrics> {
    await restorePage();
    const scrollElement = getScrollElement();
    const startY = payload.startPosition === "top" ? 0 : Math.max(scrollElement.scrollTop, window.scrollY);
    captureState = {
      originalScrollX: window.scrollX,
      originalScrollY: window.scrollY,
      originalScrollBehavior: saveStyle(scrollElement, "scroll-behavior"),
      originalScrollSnapType: saveStyle(scrollElement, "scroll-snap-type"),
      scrollElement,
      startY,
      hidden: new Map(),
      fixedElements: [],
    };

    scrollElement.style.setProperty("scroll-behavior", "auto", "important");
    scrollElement.style.setProperty("scroll-snap-type", "none", "important");
    applySelectors(payload.selectors, captureState.hidden);
    if (payload.autoCleanup) {
      findAutomaticOverlays().forEach((element) => hideElement(element, captureState!.hidden));
    }
    if (payload.fixedOnce) captureState.fixedElements = findInitiallyFixedElements();

    window.scrollTo(window.scrollX, startY);
    await settlePage();
    return metrics(startY);
  }

  async function scrollToPosition(y: number): Promise<PageMetrics> {
    if (!captureState) throw new Error("The page was not prepared for capture.");
    let current = metrics(captureState.startY);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      captureState.scrollElement.scrollTop = y;
      window.scrollTo(window.scrollX, y);
      await settlePage();
      current = metrics(captureState.startY);
      const reachedTarget = Math.abs(current.scrollY - Math.min(y, current.maxScrollY)) <= SCROLL_TOLERANCE_PX;
      if (reachedTarget || current.atBottom) return current;
      await new Promise((resolve) => setTimeout(resolve, 180));
    }

    return current;
  }

  async function getPageMetrics(): Promise<PageMetrics> {
    if (!captureState) throw new Error("The page was not prepared for capture.");
    await settlePage();
    return metrics(captureState.startY);
  }

  function hideFixedElements(): void {
    if (!captureState) return;
    captureState.fixedElements.forEach((element) => hideElement(element, captureState!.hidden));
  }

  function getBreakHints(): PageBreakHints {
    const startY = captureState?.startY ?? 0;
    const endY = getDocumentHeight();
    const avoid: PageBreakHints["avoid"] = [];
    const preferred = new Set<number>();
    const strongSelector = "img,figure,video,canvas,svg,table,pre,blockquote,iframe,[role='figure'],[role='table']";
    const textSelector = "p,li,figcaption,dd,dt,h1,h2,h3,h4,h5,h6";

    document.querySelectorAll<HTMLElement>(strongSelector).forEach((element, index) => {
      if (index >= 3_000) return;
      const rect = element.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      const bottom = rect.bottom + window.scrollY;
      if (rect.width < 4 || rect.height < 12 || bottom <= startY || top >= endY) return;
      avoid.push({ startY: Math.max(startY, top), endY: Math.min(endY, bottom), priority: "strong" });
      preferred.add(top);
      preferred.add(bottom);
    });

    document.querySelectorAll<HTMLElement>(textSelector).forEach((element, index) => {
      if (index >= 4_000) return;
      const rect = element.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      const bottom = rect.bottom + window.scrollY;
      if (rect.width < 4 || rect.height < 8 || bottom <= startY || top >= endY) return;
      avoid.push({ startY: Math.max(startY, top), endY: Math.min(endY, bottom), priority: "normal" });
      preferred.add(top);
      preferred.add(bottom);

      try {
        const range = document.createRange();
        range.selectNodeContents(element);
        const lineRects = [...range.getClientRects()].filter((line) => line.width > 1 && line.height > 1);
        lineRects.forEach((line) => preferred.add(line.bottom + window.scrollY));
        range.detach();
      } catch {
        // Some replaced or browser-managed nodes cannot be ranged.
      }
    });

    document.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6").forEach((heading) => {
      const next = heading.nextElementSibling;
      if (!(next instanceof HTMLElement)) return;
      const headingRect = heading.getBoundingClientRect();
      const nextRect = next.getBoundingClientRect();
      const top = headingRect.top + window.scrollY;
      const bottom = Math.min(nextRect.bottom + window.scrollY, top + window.innerHeight * 0.55);
      if (bottom > top) avoid.push({ startY: top, endY: bottom, priority: "strong" });
    });

    return {
      avoid: avoid.slice(0, 6_000),
      preferred: [...preferred]
        .filter((point) => point > startY && point < endY)
        .sort((a, b) => a - b)
        .slice(0, 10_000),
    };
  }

  function escapeCss(value: string): string {
    return CSS.escape(value);
  }

  function uniqueSelector(selector: string, element: HTMLElement): string | null {
    try {
      const matches = document.querySelectorAll(selector);
      return matches.length === 1 && matches[0] === element ? selector : null;
    } catch {
      return null;
    }
  }

  function selectorFor(element: HTMLElement): string {
    if (element.id) {
      const byId = uniqueSelector(`#${escapeCss(element.id)}`, element);
      if (byId) return byId;
    }

    for (const attribute of ["data-testid", "data-test", "aria-label"] as const) {
      const value = element.getAttribute(attribute);
      if (!value || value.length > 100) continue;
      const selector = uniqueSelector(`[${attribute}="${escapeCss(value)}"]`, element);
      if (selector) return selector;
    }

    const parts: string[] = [];
    let current: HTMLElement | null = element;
    for (let depth = 0; current && current !== document.body && depth < 7; depth += 1) {
      let part = current.localName;
      const stableClasses = [...current.classList]
        .filter((name) => name.length < 50 && !/^(?:active|open|show|visible|hover|focus|css-|sc-)/i.test(name))
        .slice(0, 2);
      if (stableClasses.length) part += stableClasses.map((name) => `.${escapeCss(name)}`).join("");

      const siblings = current.parentElement
        ? [...current.parentElement.children].filter((sibling) => sibling.localName === current!.localName)
        : [];
      if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
      parts.unshift(part);

      const selector = parts.join(" > ");
      if (uniqueSelector(selector, element)) return selector;
      current = current.parentElement;
    }
    return parts.join(" > ");
  }

  function selectorCleanup(restoreSelected: boolean): void {
    if (!selectorState) return;
    document.removeEventListener("mousemove", onSelectorMove, true);
    document.removeEventListener("click", onSelectorClick, true);
    document.removeEventListener("keydown", onSelectorKeydown, true);
    selectorState.hovered?.removeAttribute("data-screengrab-hover");
    if (restoreSelected) {
      selectorState.selected.forEach(({ element, visibility }) => restoreVisibility(element, visibility));
    }
    selectorState.root.remove();
    selectorState.style.remove();
    selectorState = null;
  }

  function onSelectorMove(event: MouseEvent): void {
    if (!selectorState) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (!target || target.closest("[data-screengrab-ui]")) return;
    selectorState.hovered?.removeAttribute("data-screengrab-hover");
    selectorState.hovered = target;
    target.setAttribute("data-screengrab-hover", "");
  }

  function onSelectorClick(event: MouseEvent): void {
    if (!selectorState) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (!target || target.closest("[data-screengrab-ui]")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    target.removeAttribute("data-screengrab-hover");
    const selector = selectorFor(target);
    const visibility = saveVisibility(target);
    target.style.setProperty("visibility", "hidden", "important");
    selectorState.selected.push({ element: target, selector, visibility });
    updateSelectorCount();
  }

  function onSelectorKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") cancelSelector();
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") undoSelector();
  }

  function updateSelectorCount(): void {
    if (!selectorState) return;
    const count = selectorState.selected.length;
    const countNode = selectorState.root.shadowRoot?.querySelector("[data-count]");
    if (countNode) countNode.textContent = count ? `${count} hidden` : "Click anything to hide it";
    const undo = selectorState.root.shadowRoot?.querySelector<HTMLButtonElement>("[data-undo]");
    if (undo) undo.disabled = count === 0;
  }

  function undoSelector(): void {
    if (!selectorState) return;
    const item = selectorState.selected.pop();
    if (item) restoreVisibility(item.element, item.visibility);
    updateSelectorCount();
  }

  function cancelSelector(): void {
    selectorCleanup(true);
    void chrome.runtime.sendMessage({ type: "SELECTOR_CANCELLED" });
  }

  function finishSelector(): void {
    if (!selectorState) return;
    const selectors = selectorState.selected.map((item) => item.selector);
    const remember = selectorState.remember;
    selectorCleanup(true);
    void chrome.runtime.sendMessage({
      type: "SELECTOR_DONE",
      selectors,
      remember,
      origin: location.origin,
    });
  }

  function enterSelector(): void {
    selectorCleanup(true);
    const style = document.createElement("style");
    style.dataset.screengrabUi = "";
    style.textContent = `
      [data-screengrab-hover] { outline: 3px solid #e6513d !important; outline-offset: -3px !important; cursor: crosshair !important; }
    `;
    document.documentElement.append(style);

    const root = document.createElement("div");
    root.dataset.screengrabUi = "";
    root.style.cssText = "position:fixed;z-index:2147483647;left:50%;bottom:22px;transform:translateX(-50%);visibility:visible!important;";
    const shadow = root.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; }
        .bar { display:flex; align-items:center; gap:10px; min-width:540px; padding:10px 12px; border-radius:14px; background:#17251e; color:#fff; box-shadow:0 16px 50px #0005; font:13px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
        .brand { font-weight:750; color:#d8f36b; }
        .count { flex:1; color:#d6ddd8; }
        button { border:0; border-radius:8px; padding:7px 10px; cursor:pointer; color:#fff; background:#34463c; font:inherit; }
        button:hover { background:#435a4d; }
        button:disabled { opacity:.4; cursor:default; }
        button.done { background:#d8f36b; color:#173f2d; font-weight:750; }
        label { display:flex; align-items:center; gap:5px; color:#c4ccc6; font-size:12px; white-space:nowrap; }
        input { accent-color:#d8f36b; }
      </style>
      <div class="bar">
        <span class="brand">PurePane</span>
        <span class="count" data-count>Click anything to hide it</span>
        <button type="button" data-undo disabled>Undo</button>
        <label><input type="checkbox" data-remember /> Remember here</label>
        <button type="button" data-cancel>Cancel</button>
        <button type="button" class="done" data-done>Done & capture</button>
      </div>
    `;
    document.documentElement.append(root);

    selectorState = { root, selected: [], hovered: null, remember: false, style };
    shadow.querySelector("[data-undo]")?.addEventListener("click", undoSelector);
    shadow.querySelector("[data-cancel]")?.addEventListener("click", cancelSelector);
    shadow.querySelector("[data-done]")?.addEventListener("click", finishSelector);
    shadow.querySelector<HTMLInputElement>("[data-remember]")?.addEventListener("change", (event) => {
      if (selectorState) selectorState.remember = (event.target as HTMLInputElement).checked;
    });
    document.addEventListener("mousemove", onSelectorMove, true);
    document.addEventListener("click", onSelectorClick, true);
    document.addEventListener("keydown", onSelectorKeydown, true);
  }

  chrome.runtime.onMessage.addListener((request: ContentRequest, _sender, sendResponse: (response: MessageResponse<PageMetrics | PageBreakHints>) => void) => {
    const handle = async (): Promise<MessageResponse<PageMetrics | PageBreakHints>> => {
      try {
        switch (request.type) {
          case "PREPARE_PAGE":
            return { ok: true, data: await preparePage(request.payload) };
          case "SCROLL_TO":
            return { ok: true, data: await scrollToPosition(request.y) };
          case "GET_PAGE_METRICS":
            return { ok: true, data: await getPageMetrics() };
          case "HIDE_FIXED_ELEMENTS":
            hideFixedElements();
            return { ok: true };
          case "GET_BREAK_HINTS":
            return { ok: true, data: getBreakHints() };
          case "RESTORE_PAGE":
            await restorePage();
            return { ok: true };
          case "ENTER_SELECTOR":
            enterSelector();
            return { ok: true };
        }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    };

    void handle().then(sendResponse);
    return true;
  });
}
