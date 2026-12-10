import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DECISION_PANEL_LIMITS, DECISION_PANEL_MAX_BYTES, sanitizeDecisionPanel } from "@openbot/contracts/ipc";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decisionPanelDirectory, readDecisionPanel } from "./decision-panel";

const AGENT = "agent-4ddd2eca-2338-407f-934b-fc0144099bf0";

const VALID = {
  version: 1,
  generated: "2026-12-10T13:05:00-08:00",
  title: "Decisions waiting",
  hint: "Click a choice.",
  groups: [
    {
      label: "Urgent",
      items: [
        {
          id: "191",
          title: "Sample",
          summary: "MSJ window closes",
          detail: "line one\nline two",
          due: "2026-12-10",
          badge: "ESCALATE",
          choices: [
            { label: "Yes", reply: "191 yes" },
            { label: "Ask", reply: "About #191: " },
          ],
        },
      ],
    },
  ],
};

describe("sanitizeDecisionPanel", () => {
  it("keeps a well-formed file", () => {
    const panel = sanitizeDecisionPanel(VALID);
    expect(panel?.title).toBe("Decisions waiting");
    expect(panel?.groups[0]?.items[0]).toMatchObject({ id: "191", badge: "ESCALATE", due: "2026-12-10" });
    expect(panel?.groups[0]?.items[0]?.choices.map((choice) => choice.reply)).toEqual(["191 yes", "About #191: "]);
  });

  it("answers null for an unknown version, a non-object, or no usable item", () => {
    expect(sanitizeDecisionPanel({ ...VALID, version: 2 })).toBeNull();
    expect(sanitizeDecisionPanel(null)).toBeNull();
    expect(sanitizeDecisionPanel("text")).toBeNull();
    expect(sanitizeDecisionPanel({ version: 1 })).toBeNull();
    expect(sanitizeDecisionPanel({ version: 1, groups: [{ label: "x", items: [] }] })).toBeNull();
  });

  it("treats every field but groups, items, choices, replies and labels as optional", () => {
    const panel = sanitizeDecisionPanel({
      version: 1,
      groups: [{ items: [{ id: "7", choices: [{ reply: "7 yes" }] }] }],
    });
    expect(panel?.title).toBe("");
    expect(panel?.generated).toBe("");
    const item = panel?.groups[0]?.items[0];
    expect(item).toMatchObject({ id: "7", title: "", summary: "", detail: "", due: "", badge: "" });
    expect(item?.choices).toEqual([{ label: "7 yes", reply: "7 yes" }]);
  });

  it("drops junk items and choices without a reply", () => {
    const panel = sanitizeDecisionPanel({
      version: 1,
      groups: [
        "junk",
        { items: [42, null, { title: "Real", choices: [{ label: "none" }, { reply: "  " }, { reply: "ok" }] }] },
      ],
    });
    expect(panel?.groups).toHaveLength(1);
    expect(panel?.groups[0]?.items).toHaveLength(1);
    expect(panel?.groups[0]?.items[0]?.choices).toEqual([{ label: "ok", reply: "ok" }]);
  });

  it("caps groups, items, choices and text length", () => {
    const item = (n: number) => ({
      id: String(n),
      summary: "s".repeat(DECISION_PANEL_LIMITS.summary + 50),
      choices: Array.from({ length: 20 }, (_, i) => ({ label: `c${i}`, reply: `r${i}` })),
    });
    const groups = Array.from({ length: 40 }, (_, g) => ({
      items: Array.from({ length: 100 }, (_, i) => item(g * 100 + i)),
    }));
    const panel = sanitizeDecisionPanel({ version: 1, groups });
    const items = panel?.groups.flatMap((group) => group.items) ?? [];
    expect(panel?.groups.length).toBeLessThanOrEqual(DECISION_PANEL_LIMITS.groups);
    expect(items).toHaveLength(DECISION_PANEL_LIMITS.items);
    expect(items[0]?.summary).toHaveLength(DECISION_PANEL_LIMITS.summary);
    expect(items[0]?.choices).toHaveLength(DECISION_PANEL_LIMITS.choices);
  });
});

describe("readDecisionPanel", () => {
  let directory = "";
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "decision-panel-"));
  });
  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("reads a file fresh on every call", async () => {
    await writeFile(join(directory, `${AGENT}.json`), JSON.stringify(VALID));
    expect((await readDecisionPanel(AGENT, directory))?.title).toBe("Decisions waiting");
    await writeFile(join(directory, `${AGENT}.json`), JSON.stringify({ ...VALID, title: "Changed" }));
    expect((await readDecisionPanel(AGENT, directory))?.title).toBe("Changed");
  });

  it("reads a file with a byte order mark", async () => {
    await writeFile(join(directory, `${AGENT}.json`), `\uFEFF${JSON.stringify(VALID)}`);
    expect(await readDecisionPanel(AGENT, directory)).not.toBeNull();
  });

  it("answers null for a missing file, bad JSON and an unknown version", async () => {
    expect(await readDecisionPanel(AGENT, directory)).toBeNull();
    await writeFile(join(directory, `${AGENT}.json`), "{not json");
    expect(await readDecisionPanel(AGENT, directory)).toBeNull();
    await writeFile(join(directory, `${AGENT}.json`), JSON.stringify({ ...VALID, version: 9 }));
    expect(await readDecisionPanel(AGENT, directory)).toBeNull();
  });

  it("refuses a file over the 2 MB cap", async () => {
    await writeFile(join(directory, `${AGENT}.json`), " ".repeat(DECISION_PANEL_MAX_BYTES + 1) + JSON.stringify(VALID));
    expect(await readDecisionPanel(AGENT, directory)).toBeNull();
  });

  it("never builds a path from an id that is not an agent id", async () => {
    await writeFile(join(directory, "secret.json"), JSON.stringify(VALID));
    for (const id of [
      "../secret",
      "secret",
      "agent-../../secret",
      `${AGENT}/../x`,
      `${AGENT}.json`,
      "",
      5,
      null,
      undefined,
    ]) {
      expect(await readDecisionPanel(id, directory)).toBeNull();
    }
  });
});

describe("decisionPanelDirectory", () => {
  it("uses the environment variable when set, else the Shared folder under home", () => {
    expect(decisionPanelDirectory({ OPENBOT_DECISION_PANEL_DIR: "D:\\panels" }, "C:\\home")).toBe("D:\\panels");
    expect(decisionPanelDirectory({}, "/home/joe")).toBe(join("/home/joe", "OpenBot", "Shared", "decision-panel"));
    expect(decisionPanelDirectory({ OPENBOT_DECISION_PANEL_DIR: "  " }, "/h")).toBe(
      join("/h", "OpenBot", "Shared", "decision-panel"),
    );
  });
});
