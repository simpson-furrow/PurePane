import { describe, expect, it } from "vitest";
import { jsPDF } from "jspdf";

describe("PDF dependency integration", () => {
  it("creates a valid PDF with a clickable source URL annotation", () => {
    const document = new jsPDF({ unit: "pt", format: "a4" });
    document.text("Captured locally", 24, 24);
    document.textWithLink("https://example.com/source", 24, 42, { url: "https://example.com/source" });

    const bytes = new Uint8Array(document.output("arraybuffer"));
    const header = new TextDecoder().decode(bytes.slice(0, 8));
    const body = new TextDecoder("latin1").decode(bytes);

    expect(header).toMatch(/^%PDF-/);
    expect(body).toContain("https://example.com/source");
    expect(bytes.byteLength).toBeGreaterThan(1_000);
  });
});
