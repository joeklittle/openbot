import type { Routine } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { listedChannel, listedRoutine, listedTable } from "./list-tool-entries";

describe("list tool entries", () => {
  it("leaves out a null table owner and row count", () => {
    expect(
      listedTable({ name: "people", ownerAgentId: null, rowCount: null, sql: "CREATE TABLE people (id)" }),
    ).toEqual({
      name: "people",
      sql: "CREATE TABLE people (id)",
    });
    expect(listedTable({ name: "people", ownerAgentId: "agent-1", rowCount: 3, sql: "" })).toEqual({
      name: "people",
      ownerAgentId: "agent-1",
      rowCount: 3,
      sql: "",
    });
  });

  it("leaves out a channel title that repeats the name and a null lead", () => {
    const channel = {
      id: "c-1",
      name: "release",
      title: "release",
      instructions: "Ship it.",
      leadAgentId: null,
      members: [{ agentId: "agent-1", name: "Ada" }],
    };
    expect(listedChannel(channel, (text) => text)).toEqual({
      id: "c-1",
      name: "release",
      instructions: "Ship it.",
      members: [{ agentId: "agent-1", name: "Ada" }],
    });
    expect(listedChannel({ ...channel, title: "Release work", leadAgentId: "agent-1" }, (text) => text)).toMatchObject({
      title: "Release work",
      leadAgentId: "agent-1",
    });
  });

  it("leaves out the agent and the save times of a routine", () => {
    const routine: Routine = {
      id: "r-1",
      agentId: "agent-1",
      name: "Daily report",
      instruction: "Write the report.",
      active: true,
      timezone: "Europe/Berlin",
      trigger: {
        id: "t-1",
        routineId: "r-1",
        schedule: { kind: "daily", time: "09:00" },
        nextRunAt: "2026-12-06T08:00:00.000Z",
        createdAt: "2026-12-01T10:00:00.000Z",
        updatedAt: "2026-12-01T10:00:00.000Z",
      },
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-02T10:00:00.000Z",
    };
    const listed = listedRoutine(routine);
    expect(listed).not.toHaveProperty("agentId");
    expect(listed).not.toHaveProperty("createdAt");
    expect(listed).not.toHaveProperty("updatedAt");
    expect(listed).toMatchObject({ id: "r-1", name: "Daily report", timezone: "Europe/Berlin" });
  });
});
