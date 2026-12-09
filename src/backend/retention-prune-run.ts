import { Clock, Duration, Effect, Schema } from "effect";
import type { RetentionPruneResult } from "./database/retention-pruner";

const PRUNE_PAUSE = Duration.millis(5);
const PRUNE_SLICE = Duration.millis(25);
const REST_PER_WORK = 9;

class RetentionPruneFailed extends Schema.TaggedError<RetentionPruneFailed>()("RetentionPruneFailed", {
  cause: Schema.Defect(),
}) {}

export function pruneRetentionPaced(
  database: { retentionPruneSteps(): Iterator<RetentionPruneResult, void, undefined> },
  pause: Duration.Duration = PRUNE_PAUSE,
  slice: Duration.Duration = PRUNE_SLICE,
): Effect.Effect<RetentionPruneResult, RetentionPruneFailed> {
  return Effect.gen(function* () {
    const result: RetentionPruneResult = { threadActivitiesRemoved: 0, syncTombstonesRemoved: 0 };
    const steps = yield* Effect.try({
      try: () => database.retentionPruneSteps(),
      catch: (cause) => new RetentionPruneFailed({ cause }),
    });
    const sliceMs = Duration.toMillis(slice);
    let sliceStarted = yield* Clock.monotonicTimeNanos;
    for (;;) {
      const step = yield* Effect.try({
        try: () => steps.next(),
        catch: (cause) => new RetentionPruneFailed({ cause }),
      });
      if (step.done) return result;
      result.threadActivitiesRemoved += step.value.threadActivitiesRemoved;
      result.syncTombstonesRemoved += step.value.syncTombstonesRemoved;
      const worked = (yield* Clock.monotonicTimeNanos) - sliceStarted;
      if (Number(worked) / 1_000_000 < sliceMs) continue;
      yield* Effect.sleep(Duration.max(pause, Duration.times(Duration.nanos(worked), REST_PER_WORK)));
      sliceStarted = yield* Clock.monotonicTimeNanos;
    }
  });
}
