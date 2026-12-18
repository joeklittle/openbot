import { describe, expect, it } from "vitest";
import { listedSectionMembers } from "./developer-instructions";

describe("listedSectionMembers", () => {
  const members = (count: number) => Array.from({ length: count }, (_, index) => `agent-${index}`);

  it("names every teammate of a section that fits the list", () => {
    expect(listedSectionMembers(members(15), 32)).toEqual(members(15));
    expect(listedSectionMembers(members(32), 32)).toHaveLength(32);
  });

  it("names nobody when the section has more agents than the list holds", () => {
    expect(listedSectionMembers(members(33), 32)).toEqual([]);
    expect(listedSectionMembers(members(72), 32)).toEqual([]);
  });

  it("returns a copy", () => {
    const others = members(2);
    expect(listedSectionMembers(others, 32)).not.toBe(others);
  });
});
