import type { RuntimeRequest } from "./types";

export const RENDERER_MESSAGE_TYPES = [
  "JOB_INIT",
  "JOB_TILE",
  "JOB_COMPLETE",
  "GET_JOB",
  "RENDER_PDF",
  "RENDER_PNG",
  "JOB_RELEASE",
] as const satisfies readonly RuntimeRequest["type"][];

const rendererMessageTypes: ReadonlySet<string> = new Set(RENDERER_MESSAGE_TYPES);

export function isRendererMessage(type: RuntimeRequest["type"]): boolean {
  return rendererMessageTypes.has(type);
}
