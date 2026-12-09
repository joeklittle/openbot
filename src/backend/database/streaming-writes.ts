import type { DatabaseSync } from "node:sqlite";
import { withTransaction } from "./sqlite-transaction";

export const STREAMING_WRITES_PER_TRANSACTION = 16;

type StreamingWriteResult = { revision: number } | { error: unknown };

export function writeInTransactions<T>(
  db: DatabaseSync,
  inputs: readonly T[],
  write: (input: T) => number,
  perTransaction: number = STREAMING_WRITES_PER_TRANSACTION,
): StreamingWriteResult[] {
  const size = Math.max(1, Math.floor(perTransaction));
  const results: StreamingWriteResult[] = [];
  for (let start = 0; start < inputs.length; start += size) {
    const chunk = inputs.slice(start, start + size);
    try {
      results.push(
        ...withTransaction(db, () =>
          chunk.map((input): StreamingWriteResult => {
            try {
              return { revision: write(input) };
            } catch (error) {
              if (!db.isTransaction) throw error;
              return { error };
            }
          }),
        ),
      );
    } catch (error) {
      for (const _input of chunk) results.push({ error });
    }
  }
  return results;
}
