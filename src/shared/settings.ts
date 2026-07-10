import type { CaptureSettings, OutputSettings, StoredSettings } from "./types";

export const DEFAULT_CAPTURE_SETTINGS: CaptureSettings = {
  mode: "full",
  startPosition: "top",
  delaySeconds: 0,
  autoCleanup: true,
  fixedOnce: true,
};

export const DEFAULT_OUTPUT_SETTINGS: OutputSettings = {
  paperSize: "a4",
  orientation: "portrait",
  smartBreaks: true,
  showUrl: true,
  showTimestamp: true,
};

const STORAGE_KEY = "purePaneSettings";
const LEGACY_STORAGE_KEY = "screenGrabSettings";

export async function loadSettings(): Promise<StoredSettings> {
  const result = await chrome.storage.local.get([STORAGE_KEY, LEGACY_STORAGE_KEY]);
  const stored = (result[STORAGE_KEY] ?? result[LEGACY_STORAGE_KEY]) as Partial<StoredSettings> | undefined;
  const settings: StoredSettings = {
    defaults: { ...DEFAULT_CAPTURE_SETTINGS, ...(stored?.defaults ?? {}) },
    output: { ...DEFAULT_OUTPUT_SETTINGS, ...(stored?.output ?? {}) },
    siteRules: stored?.siteRules ?? {},
  };

  if (!result[STORAGE_KEY] && result[LEGACY_STORAGE_KEY]) {
    await chrome.storage.local.set({ [STORAGE_KEY]: settings });
  }
  return settings;
}

async function saveSettings(settings: StoredSettings): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY]: settings });
}

export async function saveDefaults(defaults: CaptureSettings): Promise<void> {
  const current = await loadSettings();
  await saveSettings({ ...current, defaults });
}

export async function saveOutputSettings(output: OutputSettings): Promise<void> {
  const current = await loadSettings();
  await saveSettings({ ...current, output });
}

export async function saveSiteRules(origin: string, selectors: string[]): Promise<void> {
  const current = await loadSettings();
  const uniqueSelectors = [...new Set(selectors)].filter(Boolean);
  await saveSettings({
    ...current,
    siteRules: { ...current.siteRules, [origin]: uniqueSelectors },
  });
}

export async function clearSiteRules(origin: string): Promise<void> {
  const current = await loadSettings();
  const siteRules = { ...current.siteRules };
  delete siteRules[origin];
  await saveSettings({ ...current, siteRules });
}

export async function clearAllSiteRules(): Promise<void> {
  const current = await loadSettings();
  await saveSettings({ ...current, siteRules: {} });
}
