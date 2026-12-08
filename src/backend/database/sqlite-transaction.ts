import type { DatabaseSync } from "node:sqlite";

const MAX_KEPT_COMMIT_DURATIONS = 10_000;
let commitDurations: number[] = [];
const commitObservers = new WeakMap<DatabaseSync, () => void>();

export function observeCommits(db: DatabaseSync, observer: () => void): void {
  commitObservers.set(db, observer);
}

export function drainCommitDurations(): number[] {
  const drained = commitDurations;
  commitDurations = [];
  return drained;
}

function beginTransaction(db: DatabaseSync): void {
  db.exec("BEGIN IMMEDIATE");
}

function commitTransaction(db: DatabaseSync): void {
  const startedAt = performance.now();
  db.exec("COMMIT");
  if (commitDurations.length < MAX_KEPT_COMMIT_DURATIONS) commitDurations.push(performance.now() - startedAt);
  commitObservers.get(db)?.();
}

export function withTransaction<T>(db: DatabaseSync, work: () => T): T {
  const nested = db.isTransaction;
  if (nested) db.exec("SAVEPOINT openbot_savepoint");
  else beginTransaction(db);
  try {
    const result = work();
    if (nested) db.exec("RELEASE openbot_savepoint");
    else commitTransaction(db);
    return result;
  } catch (error) {
    rollback(db, nested);
    throw error;
  }
}

// An async transaction never nests: a savepoint would stay open across awaits while other work on this
// connection runs. Refuse up front, so a nested call fails on its own and leaves the caller's
// transaction as it was, instead of relying on BEGIN failing outside the rollback below.
export async function withTransactionAsync<T>(db: DatabaseSync, work: () => Promise<T>): Promise<T> {
  if (db.isTransaction) throw new NestedAsyncTransaction();
  beginTransaction(db);
  try {
    const result = await work();
    commitTransaction(db);
    return result;
  } catch (error) {
    rollback(db, false);
    throw error;
  }
}

export class NestedAsyncTransaction extends Error {
  constructor() {
    super("An async database transaction cannot start inside another transaction on the same connection.");
    this.name = "NestedAsyncTransaction";
  }
}

function rollback(db: DatabaseSync, nested: boolean): void {
  if (!db.isTransaction) return;
  db.exec(nested ? "ROLLBACK TO openbot_savepoint; RELEASE openbot_savepoint" : "ROLLBACK");
}
