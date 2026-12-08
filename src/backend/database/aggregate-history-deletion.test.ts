// @vitest-environment node

import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { deleteAggregateHistory } from "./database-core";
import { withTransaction } from "./sqlite-transaction";

// deleteAggregateHistory removes command receipts, then events. Run on its own and stopped between
// the two, it used to leave events with no receipt, so a replayed command could append them again.
describe("deleteAggregateHistory", () => {
  const connections: DatabaseSync[] = [];
  afterEach(() => {
    for (const db of connections.splice(0)) db.close();
  });

  function open() {
    const db = new DatabaseSync(":memory:");
    connections.push(db);
    db.exec(`
      CREATE TABLE orchestration_events (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        command_id TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL
      );
      CREATE TABLE orchestration_command_receipts (command_id TEXT PRIMARY KEY);
      INSERT INTO orchestration_events (command_id, aggregate_type, aggregate_id)
        VALUES ('command-1', 'thread', 'thread-1'), ('command-2', 'thread', 'thread-2');
      INSERT INTO orchestration_command_receipts VALUES ('command-1'), ('command-2');
    `);
    return db;
  }

  const left = (db: DatabaseSync) => ({
    events: db.prepare("SELECT command_id FROM orchestration_events ORDER BY sequence").all().length,
    receipts: db.prepare("SELECT command_id FROM orchestration_command_receipts").all().length,
  });

  it("keeps receipts and events together when deleting the events fails", () => {
    const db = open();
    db.exec(`
      CREATE TRIGGER keep_events BEFORE DELETE ON orchestration_events
      BEGIN SELECT RAISE(ABORT, 'events are locked'); END
    `);
    expect(() => deleteAggregateHistory(db, "thread", ["thread-1"])).toThrow("events are locked");
    expect(db.isTransaction).toBe(false);
    expect(left(db)).toEqual({ events: 2, receipts: 2 });
  });

  it("deletes the receipts and events of the named aggregates only", () => {
    const db = open();
    deleteAggregateHistory(db, "thread", ["thread-1"]);
    expect(db.isTransaction).toBe(false);
    expect(left(db)).toEqual({ events: 1, receipts: 1 });
  });

  it("joins a caller's transaction, so the caller's rollback restores both", () => {
    const db = open();
    expect(() =>
      withTransaction(db, () => {
        deleteAggregateHistory(db, "thread", ["thread-1", "thread-2"]);
        expect(left(db)).toEqual({ events: 0, receipts: 0 });
        throw new Error("caller failed");
      }),
    ).toThrow("caller failed");
    expect(left(db)).toEqual({ events: 2, receipts: 2 });
  });
});
