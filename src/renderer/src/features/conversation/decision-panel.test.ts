import { describe, expect, it } from "vitest";
import { draftWithDecisionReply } from "./decision-panel";

describe("draftWithDecisionReply", () => {
  it("replaces an empty or blank draft", () => {
    expect(draftWithDecisionReply("", "191 yes")).toBe("191 yes");
    expect(draftWithDecisionReply("  \n ", "191 yes")).toBe("191 yes");
  });

  it("appends on a new line to a draft that has text", () => {
    expect(draftWithDecisionReply("191 yes", "192 no: ")).toBe("191 yes\n192 no: ");
  });

  it("does not stack blank lines after trailing whitespace", () => {
    expect(draftWithDecisionReply("191 yes\n\n", "About #5: ")).toBe("191 yes\nAbout #5: ");
  });

  it("keeps the reply's own trailing space so the cursor lands after it", () => {
    expect(draftWithDecisionReply("", "About #191: ")).toBe("About #191: ");
  });
});
