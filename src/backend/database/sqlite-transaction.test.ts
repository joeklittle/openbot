// @vitest-environment node

import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { NestedAsyncTransaction, withTransaction, withTransactionAsync } from "./sqlite-transaction";

// withTransactionAsync never nests. A nested call must fail by itself and leave the caller's
// transaction open with its writes, whatever the caller then does.
describe("withTransactionAsync", () => {
  const connections: DatabaseSync[] = [];
  afterEach(() => {
    for (const db of connections.splice(0)) db.close();
  });

  function open() {
    const db = new DatabaseSync(":memory:");
    connections.push(db);
    db.exec("CREATE TABLE notes (text TEXT NOT NULL)");
    return db;
  }

  const notes = (db: DatabaseSync) => db.prepare("SELECT text FROM notes ORDER BY rowid").all();

  it("refuses to start inside a caller's transaction and keeps the caller's writes", async () => {
    const db = open();
    let nested: Promise<void> | null = null;
    withTransaction(db, () => {
      db.prepare("INSERT INTO notes VALUES ('caller')").run();
      nested = withTransactionAsync(db, async () => {
        db.prepare("INSERT INTO notes VALUES ('nested')").run();
      });
      expect(db.isTransaction).toBe(true);
    });
    await expect(nested).rejects.toBeInstanceOf(NestedAsyncTransaction);
    expect(db.isTransaction).toBe(false);
    expect(notes(db)).toEqual([{ text: "caller" }]);
  });

  it("refuses to start inside another async transaction, which can still commit", async () => {
    const db = open();
    await withTransactionAsync(db, async () => {
      db.prepare("INSERT INTO notes VALUES ('outer')").run();
      await expect(withTransactionAsync(db, async () => undefined)).rejects.toBeInstanceOf(NestedAsyncTransaction);
      expect(db.isTransaction).toBe(true);
    });
    expect(notes(db)).toEqual([{ text: "outer" }]);
  });

  it("still rolls back its own writes when its work fails", async () => {
    const db = open();
    await expect(
      withTransactionAsync(db, async () => {
        db.prepare("INSERT INTO notes VALUES ('lost')").run();
        throw new Error("work failed");
      }),
    ).rejects.toThrow("work failed");
    expect(db.isTransaction).toBe(false);
    expect(notes(db)).toEqual([]);
  });
});
