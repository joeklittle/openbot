import { describe, expect, it } from "vitest";
import { type FinishCheckInput, finishCheckPrompt } from "./finish-check";

function input(fields: Partial<FinishCheckInput> = {}): FinishCheckInput {
  return {
    request: ["Fix the failing test."],
    context: [],
    steps: [],
    plan: null,
    answer: "Done.",
    continuations: 0,
    ...fields,
  };
}

describe("finishCheckPrompt", () => {
  it("puts the same rules before the changing data, so the start of the prompt can be cached", () => {
    const first = finishCheckPrompt(input());
    const second = finishCheckPrompt(
      input({ request: ["Write the report."], answer: "Here is the report.", continuations: 3 }),
    );
    const fixed = first.slice(0, first.indexOf("The user's request"));
    expect(fixed.length).toBeGreaterThan(2_000);
    expect(second.startsWith(fixed)).toBe(true);
    expect(fixed).toContain('- "blocked"');
    expect(fixed).toContain("Do not ask for more than the request asked for.");
  });

  it("adds the waiting verdict and the earlier-answer rule after the data only when they apply", () => {
    const plain = finishCheckPrompt(input());
    expect(plain).not.toContain('"waiting"');
    const waiting = finishCheckPrompt(input({ awaitsTeammate: true, earlierAnswers: ["I fixed one test."] }));
    expect(waiting.indexOf('- "waiting"')).toBeGreaterThan(waiting.indexOf("</request>"));
    expect(waiting).toContain("Judge the earlier answers and the last answer together.");
    expect(waiting).toMatch(/"verdict":"done"\|"continue"\|"user"\|"blocked"\|"waiting"/);
  });
});
