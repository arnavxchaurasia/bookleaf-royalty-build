import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("no-hardcode guard", () => {
  const targets = [
    path.join(__dirname, "domain", "royalty-calculator.ts"),
    path.join(__dirname, "domain", "badge.ts"),
  ];

  for (const filePath of targets) {
    const name = path.basename(filePath);
    it(`${name} does not hard-code 90, 45, 1000, or "quarterly"`, () => {
      const content = fs.readFileSync(filePath, "utf8");
      // Strip comments before checking literals
      const noComments = content
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(noComments).not.toMatch(/\b90\b/);
      expect(noComments).not.toMatch(/\b45\b/);
      expect(noComments).not.toMatch(/\b1000\b/);
      expect(noComments).not.toMatch(/["']quarterly["']/);
    });
  }
});
