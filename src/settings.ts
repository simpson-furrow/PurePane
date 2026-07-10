import { clearAllSiteRules, loadSettings, saveDefaults, saveOutputSettings } from "./shared/settings";
import type { OutputSettings, PaperOrientation, PaperSize } from "./shared/types";

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`PurePane settings is missing ${selector}.`);
  return element;
}

const paperFormat = required<HTMLSelectElement>("#paper-format");
const smartBreaks = required<HTMLInputElement>("#smart-breaks");
const showUrl = required<HTMLInputElement>("#show-url");
const showTimestamp = required<HTMLInputElement>("#show-timestamp");
const autoCleanup = required<HTMLInputElement>("#auto-cleanup");
const fixedOnce = required<HTMLInputElement>("#fixed-once");
const ruleCount = required<HTMLElement>("#rule-count");
const clearRules = required<HTMLButtonElement>("#clear-rules");
const shortcutValue = required<HTMLElement>("#shortcut-value");
const customizeShortcut = required<HTMLButtonElement>("#customize-shortcut");
const status = required<HTMLElement>("#status");
let statusTimer: number | undefined;

function flashSaved(message = "Saved locally"): void {
  status.textContent = message;
  status.classList.add("visible");
  if (statusTimer) window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => status.classList.remove("visible"), 1400);
}

function parseFormat(): { paperSize: PaperSize; orientation: PaperOrientation } {
  const [size, orientation] = paperFormat.value.split(":");
  return {
    paperSize: size === "letter" ? "letter" : "a4",
    orientation: orientation === "landscape" ? "landscape" : "portrait",
  };
}

function outputFromForm(): OutputSettings {
  return {
    ...parseFormat(),
    smartBreaks: smartBreaks.checked,
    showUrl: showUrl.checked,
    showTimestamp: showTimestamp.checked,
  };
}

async function refreshShortcut(): Promise<void> {
  const commands = await chrome.commands.getAll();
  const quickCapture = commands.find((command) => command.name === "quick-capture");
  shortcutValue.textContent = quickCapture?.shortcut || "Not assigned";
}

async function initialize(): Promise<void> {
  const settings = await loadSettings();
  paperFormat.value = `${settings.output.paperSize}:${settings.output.orientation}`;
  smartBreaks.checked = settings.output.smartBreaks;
  showUrl.checked = settings.output.showUrl;
  showTimestamp.checked = settings.output.showTimestamp;
  autoCleanup.checked = settings.defaults.autoCleanup;
  fixedOnce.checked = settings.defaults.fixedOnce;
  const ruleSites = Object.values(settings.siteRules).filter((selectors) => selectors.length).length;
  ruleCount.textContent = ruleSites ? `${ruleSites} site${ruleSites === 1 ? "" : "s"}` : "No saved rules";
  await refreshShortcut();
}

[paperFormat, smartBreaks, showUrl, showTimestamp].forEach((control) => {
  control.addEventListener("change", () => {
    void saveOutputSettings(outputFromForm()).then(() => flashSaved());
  });
});

[autoCleanup, fixedOnce].forEach((control) => {
  control.addEventListener("change", () => {
    void loadSettings().then(async (settings) => {
      await saveDefaults({
        ...settings.defaults,
        autoCleanup: autoCleanup.checked,
        fixedOnce: fixedOnce.checked,
      });
      flashSaved();
    });
  });
});

clearRules.addEventListener("click", () => {
  void clearAllSiteRules().then(() => {
    ruleCount.textContent = "No saved rules";
    flashSaved("Saved rules cleared");
  });
});

customizeShortcut.addEventListener("click", () => {
  void chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});

window.addEventListener("focus", () => void refreshShortcut());
void initialize();
