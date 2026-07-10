import { loadSettings, saveDefaults } from "./shared/settings";
import type { CaptureSettings, MessageResponse, RuntimeRequest } from "./shared/types";

interface CaptureStatus {
  state: "idle" | "selecting" | "capturing" | "done" | "error";
  progress?: number;
  error?: string;
}

function requiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`PurePane popup is missing ${selector}.`);
  return element;
}

const form = requiredElement<HTMLFormElement>("#capture-form");
const startFieldset = requiredElement<HTMLFieldSetElement>("#start-fieldset");
const delay = requiredElement<HTMLSelectElement>("#delay");
const autoCleanup = requiredElement<HTMLInputElement>("#auto-cleanup");
const fixedOnce = requiredElement<HTMLInputElement>("#fixed-once");
const chooseElements = requiredElement<HTMLButtonElement>("#choose-elements");
const clearRules = requiredElement<HTMLButtonElement>("#clear-rules");
const captureButton = requiredElement<HTMLButtonElement>("#capture");
const status = requiredElement<HTMLParagraphElement>("#status");
const openSettings = requiredElement<HTMLButtonElement>("#open-settings");
const shortcutValue = requiredElement<HTMLElement>("#shortcut-value");
const customizeShortcut = requiredElement<HTMLButtonElement>("#customize-shortcut");
let cancelMode = false;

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
  status.textContent = message;
  status.classList.add("visible");
}

function setBusy(busy: boolean): void {
  captureButton.disabled = busy;
  chooseElements.disabled = busy;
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
  status.classList.remove("visible");
  const settings = readForm();
  await saveDefaults(settings);
  const response = await send({
    type: withSelector ? "START_SELECTOR" : "START_CAPTURE",
    settings,
  });

  if (!response.ok) {
    setBusy(false);
    showStatus(response.error ?? "Capture could not be started.");
    return;
  }

  window.close();
}

form.addEventListener("change", () => {
  updateModeState();
  void saveDefaults(readForm());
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
]).then(([settings, response]) => {
  applyForm(settings.defaults);
  const captureStatus = response.data;
  if (captureStatus?.state === "error" && captureStatus.error) showStatus(captureStatus.error);
  if (captureStatus?.state === "capturing") {
    cancelMode = true;
    chooseElements.disabled = true;
    captureButton.textContent = "Cancel capture";
    captureButton.classList.add("danger");
    showStatus(`Capture in progress${captureStatus.progress === undefined ? "…" : ` — ${captureStatus.progress}%`}`);
  }
  if (captureStatus?.state === "selecting") showStatus("Element selection is active on the page.");
});

void chrome.commands.getAll().then((commands) => {
  const quickCapture = commands.find((command) => command.name === "quick-capture");
  shortcutValue.textContent = quickCapture?.shortcut || "Not assigned";
});
