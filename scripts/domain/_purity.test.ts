import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const domainFiles = fs
  .readdirSync(__dirname)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

describe("domain purity guard", () => {
  for (const file of domainFiles) {
    it(`${file} has zero Node built-in or IO imports`, () => {
      const content = fs.readFileSync(path.join(__dirname, file), "utf8");
      expect(content).not.toMatch(/from\s+["']node:/);
      expect(content).not.toMatch(/require\(/);
      expect(content).not.toMatch(/\bfs\./);
      expect(content).not.toMatch(/\bpath\./);
    });
  }
});
