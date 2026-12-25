import { describe, expect, it } from "vitest";
import { parseBookStatus } from "./book-status.js";

describe("parseBookStatus", () => {
  it("recognizes in-production stages", () => {
    expect(parseBookStatus("In Production - Cover Design")).toEqual({
      kind: "in_production",
      recognized: true,
    });
    expect(parseBookStatus("In Production - Typesetting")).toEqual({
      kind: "in_production",
      recognized: true,
    });
    expect(parseBookStatus("draft")).toEqual({
      kind: "in_production",
      recognized: true,
    });
  });

  it("recognizes published statuses", () => {
    expect(parseBookStatus("Published & Live")).toEqual({
      kind: "published",
      recognized: true,
    });
    expect(parseBookStatus("active")).toEqual({
      kind: "published",
      recognized: true,
    });
  });

  it("does not misfire on Reproduction or Inactive", () => {
    expect(parseBookStatus("Reproduction")).toEqual({
      kind: "published",
      recognized: false,
    });
    expect(parseBookStatus("Inactive")).toEqual({
      kind: "published",
      recognized: false,
    });
  });
});
