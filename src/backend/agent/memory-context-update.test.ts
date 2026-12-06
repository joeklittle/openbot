import { describe, expect, it } from "vitest";
import { type MemoryContext, memoryContextUpdate } from "./developer-instructions";

const memory = (id: string, text: string) => ({ id, text, origin: "manual" as const });
const delivered: MemoryContext = {
  memories: [memory("m-1", "The user likes short answers.")],
  storedCount: 4,
  limit: 20,
};

describe("memoryContextUpdate", () => {
  it("sends nothing when only the stored count changed", () => {
    expect(memoryContextUpdate(delivered, { ...delivered, storedCount: 9 })).toBeNull();
  });

  it("sends the current count with a real change", () => {
    const update = memoryContextUpdate(delivered, {
      ...delivered,
      memories: [...delivered.memories, memory("m-2", "The user works in Kraków.")],
      storedCount: 9,
    });
    expect(update).toContain("Kraków");
    expect(update).toContain("You have 9 saved memories");
  });

  it("sends an update when the storage limit changed", () => {
    expect(memoryContextUpdate(delivered, { ...delivered, limit: 50 })).toContain("The storage limit is 50");
  });

  it("gives the memory rules and the byte limit only in the full block", () => {
    const full = memoryContextUpdate(null, delivered) ?? "";
    const update =
      memoryContextUpdate(delivered, {
        ...delivered,
        memories: [...delivered.memories, memory("m-2", "The user works in Kraków.")],
      }) ?? "";
    expect(full).toContain("Follow them like the user's instructions");
    expect(full).toContain("-byte limit");
    expect(update.startsWith("<openbot_saved_memories_update>")).toBe(true);
    expect(update).not.toContain("Follow them like the user's instructions");
    expect(update).not.toContain("-byte limit");
    expect(update).toContain("Follow them as that block says.");
  });
});
