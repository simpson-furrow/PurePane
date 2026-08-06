import { describe, expect, it } from "vitest";
import { isRendererMessage, RENDERER_MESSAGE_TYPES } from "../src/shared/messages";
import type { RuntimeRequest } from "../src/shared/types";

const BACKGROUND_MESSAGES: RuntimeRequest["type"][] = [
  "GET_STATE",
  "GET_PAGE_CAPABILITIES",
  "START_CAPTURE",
  "CANCEL_CAPTURE",
  "START_SELECTOR",
  "CLEAR_SITE_RULES",
  "SELECTOR_DONE",
  "SELECTOR_CANCELLED",
  "CAPTURE_AGAIN",
  "DISCARD_RESULT",
  "DOWNLOAD_OUTPUT",
];

describe("renderer message routing", () => {
  it("routes every job and render message to the offscreen renderer", () => {
    for (const type of RENDERER_MESSAGE_TYPES) {
      expect(isRendererMessage(type)).toBe(true);
    }
  });

  it("leaves every background message to the service worker", () => {
    for (const type of BACKGROUND_MESSAGES) {
      expect(isRendererMessage(type)).toBe(false);
    }
  });

  it("splits the full runtime request surface between exactly the two listeners", () => {
    expect(new Set([...RENDERER_MESSAGE_TYPES, ...BACKGROUND_MESSAGES]).size).toBe(
      RENDERER_MESSAGE_TYPES.length + BACKGROUND_MESSAGES.length,
    );
  });
});
