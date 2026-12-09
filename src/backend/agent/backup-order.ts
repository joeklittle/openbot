/**
 * Soonest-reset-first backup order ("use it or lose it"). When an agent moves to a backup, a spare plan
 * whose unused room expires soonest goes first, so room that would be lost at a reset gets used.
 *
 * Only spare plans move, and only among their own places in the agent's list. A backup keeps its listed
 * place when it is any agent's own model (moving the fleet onto it would use up the plan its owners run
 * on), when it does not offer the agent's reasoning effort, when its plan has only rolling windows (no
 * room is lost at a set time), or when OpenBot has no reading of its plan. The stored list never
 * changes. OPENBOT_BACKUP_ORDER=listed turns the reordering off.
 */
import { usageQuotaForModel } from "@openbot/contracts/agent-providers";
import type { AccountUsage, AccountUsageWindow } from "@openbot/contracts/ipc";

export type BackupOrderMode = "soonest-reset" | "listed";

export function backupOrderMode(env: NodeJS.ProcessEnv = process.env): BackupOrderMode {
  return env.OPENBOT_BACKUP_ORDER?.trim().toLowerCase() === "listed" ? "listed" : "soonest-reset";
}

/** Plans whose windows roll (each call frees up a set time after it is made), so no room expires at once. */
export const ROLLING_PLAN_PROVIDERS: ReadonlySet<string> = new Set(["cline"]);

/** A plan with less room than this is not moved forward: a turn on it would likely run out midway. */
export const MIN_ROOM_PERCENT = 10;

export interface PlanStanding {
  /** Room left in the plan's fullest window, in percent. */
  readonly roomPercent: number;
  /** When the plan's longest window (its budget period) resets, in epoch seconds; its unused room is lost then. */
  readonly expiresAt: number | null;
}

export function planStanding(
  usage: AccountUsage | null,
  model: string | null,
  nowSeconds = Date.now() / 1_000,
): PlanStanding | null {
  if (!usage) return null;
  const windows = usage.limits.flatMap((limit) => {
    if (limit.readFailed) return [];
    const quota = usageQuotaForModel(limit, model) ?? limit;
    const listed =
      quota === limit ? [limit.primary, limit.secondary, limit.tertiary] : [quota.primary, quota.secondary];
    return listed.filter((window): window is AccountUsageWindow => window != null);
  });
  const [first, ...rest] = windows;
  if (!first) return null;
  const used = (window: AccountUsageWindow) =>
    window.resetsAt !== null && window.resetsAt <= nowSeconds ? 0 : window.usedPercent;
  const main = rest.reduce(
    (longest, window) => ((window.windowDurationMins ?? 0) > (longest.windowDurationMins ?? 0) ? window : longest),
    first,
  );
  return {
    roomPercent: Math.max(0, 100 - Math.max(...windows.map(used))),
    expiresAt: main.resetsAt !== null && main.resetsAt > nowSeconds ? main.resetsAt : null,
  };
}

export interface BackupCandidate<T> {
  readonly choice: T;
  /** Keeps its listed place (someone's own model, lowers effort, or no reading). */
  readonly fixed: boolean;
  readonly standing: PlanStanding | null;
}

/**
 * The candidates in the order to try them. Movable ones (not fixed, with a reading and a reset time) fill
 * their own listed places: those with real room first, soonest expiry first, then the rest as listed.
 */
export function rankBackups<T>(candidates: readonly BackupCandidate<T>[]): T[] {
  const movable = candidates.flatMap((candidate, index) => {
    const expiresAt = candidate.standing?.expiresAt;
    return !candidate.fixed && candidate.standing && expiresAt != null
      ? [{ choice: candidate.choice, index, expiresAt, roomy: candidate.standing.roomPercent >= MIN_ROOM_PERCENT }]
      : [];
  });
  const ranked = [...movable].sort((left, right) => {
    if (left.roomy !== right.roomy) return left.roomy ? -1 : 1;
    if (left.roomy && left.expiresAt !== right.expiresAt) return left.expiresAt - right.expiresAt;
    return left.index - right.index;
  });
  const ordered = candidates.map((candidate) => candidate.choice);
  movable.forEach((slot, rank) => {
    const pick = ranked[rank];
    if (pick) ordered[slot.index] = pick.choice;
  });
  return ordered;
}
