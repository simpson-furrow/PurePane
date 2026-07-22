import { loadSettings, saveDefaults } from "./shared/settings";
import { captureIssue } from "./shared/capture-errors";
import type { CaptureIssue, CaptureSettings, CaptureStatus, MessageResponse, PageCapabilities, RuntimeRequest } from "./shared/types";

function requiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`PurePane popup is missing ${selector}.`);
  return element;
}

const form = requiredElement<HTMLFormElement>("#capture-form");
const fullMode = requiredElement<HTMLInputElement>('input[name="mode"][value="full"]');
const visibleMode = requiredElement<HTMLInputElement>('input[name="mode"][value="visible"]');
const startFieldset = requiredElement<HTMLFieldSetElement>("#start-fieldset");
const delay = requiredElement<HTMLSelectElement>("#delay");
const autoCleanup = requiredElement<HTMLInputElement>("#auto-cleanup");
const fixedOnce = requiredElement<HTMLInputElement>("#fixed-once");
const chooseElements = requiredElement<HTMLButtonElement>("#choose-elements");
const clearRules = requiredElement<HTMLButtonElement>("#clear-rules");
const captureButton = requiredElement<HTMLButtonElement>("#capture");
const status = requiredElement<HTMLElement>("#status");
const statusTitle = requiredElement<HTMLElement>("#status-title");
const statusMessage = requiredElement<HTMLParagraphElement>("#status-message");
const statusAction = requiredElement<HTMLButtonElement>("#status-action");
const openSettings = requiredElement<HTMLButtonElement>("#open-settings");
const shortcutValue = requiredElement<HTMLElement>("#shortcut-value");
const customizeShortcut = requiredElement<HTMLButtonElement>("#customize-shortcut");
let cancelMode = false;
let fullPageAvailable = true;
let preservedDefaultMode: CaptureSettings["mode"] | null = null;

function selectedValue(name: string): string {
  return form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? "";
}

function readForm(): CaptureSettings {
  return {
    mode: selectedValue("mode") === "visible" ? "visible" : "full",
    startPosition: selectedValue("startPosition") === "current" ? "current" : "top",
    delaySeconds: Number(delay.value) || 0,
    autoCleanup: autoCleanup.checked,
    fixedOnce: fixedOnce.checked,
  };
}

function applyForm(settings: CaptureSettings): void {
  form.querySelector<HTMLInputElement>(`input[name="mode"][value="${settings.mode}"]`)!.checked = true;
  form.querySelector<HTMLInputElement>(`input[name="startPosition"][value="${settings.startPosition}"]`)!.checked = true;
  delay.value = String(settings.delaySeconds);
  autoCleanup.checked = settings.autoCleanup;
  fixedOnce.checked = settings.fixedOnce;
  updateModeState();
}

function updateModeState(): void {
  const visible = selectedValue("mode") === "visible";
  startFieldset.disabled = visible;
  startFieldset.classList.toggle("is-disabled", visible);
}

function showStatus(message: string): void {
  status.dataset.kind = "status";
  status.setAttribute("role", "status");
  statusTitle.textContent = "";
  statusMessage.textContent = message;
  statusAction.classList.remove("visible");
  status.classList.add("visible");
}

function showIssue(issue: CaptureIssue): void {
  status.dataset.kind = "error";
  status.setAttribute("role", "alert");
  statusTitle.textContent = issue.title;
  statusMessage.textContent = issue.message;
  statusAction.classList.toggle("visible", issue.action === "capture-visible");
  status.classList.add("visible");
}

function hideStatus(): void {
  status.classList.remove("visible");
  statusAction.classList.remove("visible");
}

function setBusy(busy: boolean): void {
  captureButton.disabled = busy;
  chooseElements.disabled = busy || !fullPageAvailable;
}

function applyCapabilities(capabilities: PageCapabilities): void {
  fullPageAvailable = capabilities.fullPage;
  fullMode.disabled = !fullPageAvailable;
  if (!fullPageAvailable && fullMode.checked) {
    preservedDefaultMode = "full";
    visibleMode.checked = true;
    updateModeState();
  }
  chooseElements.disabled = !fullPageAvailable;
}

function settingsForStorage(settings: CaptureSettings): CaptureSettings {
  return preservedDefaultMode ? { ...settings, mode: preservedDefaultMode } : settings;
}

async function send<T = undefined>(request: RuntimeRequest): Promise<MessageResponse<T>> {
  return chrome.runtime.sendMessage(request) as Promise<MessageResponse<T>>;
}

async function activeOrigin(): Promise<string | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return null;
  try {
    return new URL(tab.url).origin;
  } catch {
    return null;
  }
}

async function startCapture(withSelector: boolean): Promise<void> {
  setBusy(true);
  hideStatus();
  const settings = readForm();
  await saveDefaults(settingsForStorage(settings));
  const response = await send({
    type: withSelector ? "START_SELECTOR" : "START_CAPTURE",
    settings,
  });

  if (!response.ok) {
    setBusy(false);
    showIssue(response.issue ?? captureIssue("CAPTURE_FAILED", response.error));
    return;
  }

  window.close();
}

form.addEventListener("change", () => {
  updateModeState();
  void saveDefaults(settingsForStorage(readForm()));
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (cancelMode) {
    captureButton.disabled = true;
    showStatus("Cancelling capture…");
    void send({ type: "CANCEL_CAPTURE" });
    return;
  }
  void startCapture(false);
});

chooseElements.addEventListener("click", () => void startCapture(true));
statusAction.addEventListener("click", () => {
  visibleMode.checked = true;
  updateModeState();
  void startCapture(false);
});

clearRules.addEventListener("click", async () => {
  const origin = await activeOrigin();
  if (!origin) {
    showStatus("This page does not have removable saved rules.");
    return;
  }
  const response = await send({ type: "CLEAR_SITE_RULES", origin });
  showStatus(response.ok ? "Saved cleanup rules cleared for this site." : response.error ?? "Could not clear the rules.");
});

openSettings.addEventListener("click", () => void chrome.runtime.openOptionsPage());
customizeShortcut.addEventListener("click", () => void chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));

document.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach((input) => {
  input.addEventListener("change", updateModeState);
});

void Promise.all([
  loadSettings(),
  send<CaptureStatus>({ type: "GET_STATE" }),
  send<PageCapabilities>({ type: "GET_PAGE_CAPABILITIES" }),
]).then(([settings, response, capabilitiesResponse]) => {
  applyForm(settings.defaults);
  const capabilities = capabilitiesResponse.data;
  if (capabilities) applyCapabilities(capabilities);
  const captureStatus = response.data;
  if (capabilities?.issue) showIssue(capabilities.issue);
  else if (captureStatus?.state === "error" && captureStatus.error) showIssue(captureStatus.error);
  if (captureStatus?.state === "capturing") {
    cancelMode = true;
    chooseElements.disabled = true;
    captureButton.textContent = "Cancel capture";
    captureButton.classList.add("danger");
    showStatus(`Capture in progress${captureStatus.progress === undefined ? "…" : `: ${captureStatus.progress}%`}`);
  }
  if (captureStatus?.state === "selecting") showStatus("Element selection is active on the page.");
});

void chrome.commands.getAll().then((commands) => {
  const quickCapture = commands.find((command) => command.name === "quick-capture");
  shortcutValue.textContent = quickCapture?.shortcut || "Not assigned";
});
