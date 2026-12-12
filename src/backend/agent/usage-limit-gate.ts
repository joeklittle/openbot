import { agentProviderDescriptor, usageQuotaForModel } from "@openbot/contracts/agent-providers";
import { INPUT_LIMITS } from "@openbot/contracts/input-limits";
import type { AccountUsage, AccountUsageWindow, AgentEvent, AgentRuntimeSnapshot } from "@openbot/contracts/ipc";
import { createOpenBotLogger } from "@openbot/logging";
import { Effect, Exit, Schema, Scope, Semaphore } from "effect";
import type { AgentProvider } from "../agent-client";
import type { AgentStore } from "../agent-store";
import { causeHelpers } from "../effect-boundary";
import { PLAN_USAGE_PROVIDERS } from "../plan-usage";
import { backupOrderMode } from "./backup-order";
import { agentProviderAccount as accountOf, providerForAgent } from "./thread-items";

const logger = createOpenBotLogger("usage-limit-gate");

export const USAGE_LIMIT_METHOD = "openbot/usageLimit";

const USAGE_LIMIT_RECHECK_MS = 15 * 60_000;

/**
 * A plan window at or above this share counts as used up: no new turn starts on it, and agents moved
 * off it come back only once it is below again. Set OPENBOT_PLAN_ROOM_PERCENT (50-100) to change it.
 */
const DEFAULT_PLAN_ROOM_PERCENT = 97;

/** How long one plan reading serves the room check before it is read again. */
const ROOM_READ_MS = 2 * 60_000;

export function planRoomPercent(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.OPENBOT_PLAN_ROOM_PERCENT);
  return env.OPENBOT_PLAN_ROOM_PERCENT?.trim() && Number.isFinite(value)
    ? Math.max(50, Math.min(100, value))
    : DEFAULT_PLAN_ROOM_PERCENT;
}

/** Whether OpenBot can read this provider's plan usage before a turn. */
export function readsPlanRoom(provider: AgentProvider): boolean {
  return agentProviderDescriptor(provider).reportsUsage || PLAN_USAGE_PROVIDERS.has(provider);
}

const RESET_GRACE_MS = 30_000;

const PROVIDER_FAILURE_HOLD_MS = 10 * 60_000;

const REFUSED_CREDENTIAL_HOLD_MAX_MS = 60 * 60_000;

const MAX_TIMER_MS = 2_147_483_647;

const RETURN_READ_TIMEOUT_MS = 25_000;

/** How old a plan reading may be and still order backups. */
const STANDING_READ_MS = 15 * 60_000;

/** How long a move waits for its backups' plan readings before it goes in listed order. */
const BACKUP_READ_WAIT_MS = 5_000;

export interface UsageLimitHooks {
  emit(event: AgentEvent): void;
  emitRuntimeSnapshot(): void;
  scheduleDrain(agentId: string): void;
  readUsage(
    provider: AgentProvider,
    model: string,
    accountId: string | null,
  ): Effect.Effect<AccountUsage | null, UsageReadFailed>;
  held(agentIds: readonly string[]): Effect.Effect<void>;
  released(limit: UsageLimitKey): Effect.Effect<void>;
}

export interface UsageLimitGateOptions {
  store: AgentStore;
  hooks: UsageLimitHooks;
}

export interface UsageLimitKey {
  provider: AgentProvider;
  accountId: string | null;
  model: string;
}

interface ProviderFailure extends UsageLimitKey {
  endsAt: number;
  spent: boolean;
  refused: boolean;
  notOffered: boolean;
  unlicensed: boolean;
  reason: { agentId: string; text: string } | null;
  timer: ReturnType<typeof setTimeout>;
}

interface Refusal {
  count: number;
  endsAt: number;
}

interface UsageLimit extends UsageLimitKey {
  resetsAt: number | null;
  resetFromUsage: boolean;
  readBlind: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

interface ReturnHold {
  spent: boolean;
  resetsAt: number | null;
  timer: ReturnType<typeof setTimeout> | null;
}

export class UsageLimitGate {
  readonly #store: AgentStore;
  readonly #hooks: UsageLimitHooks;
  readonly #limits = new Map<string, UsageLimit>();
  #scope = Scope.makeUnsafe();
  readonly #announced = new Set<AgentProvider>();
  readonly #failures = new Map<string, ProviderFailure>();
  readonly #refusals = new Map<string, Refusal>();
  readonly #tries = new Map<string, string>();
  readonly #readReleased = new Map<string, number>();
  readonly #seen = new Set<string>();
  readonly #returnHolds = new Map<string, ReturnHold>();
  readonly #roomReads = new Map<string, { at: number; usage: AccountUsage | null }>();
  readonly #roomLocks = new Map<string, ReturnType<typeof Semaphore.makeUnsafe>>();

  constructor(options: UsageLimitGateOptions) {
    this.#store = options.store;
    this.#hooks = options.hooks;
  }

  mayDrain(agentId: string): boolean {
    const agent = this.#agent(agentId);
    return !agent || !this.#limits.has(limitKey(providerForAgent(agent), accountOf(agent), agent.model));
  }

  retry(agentId: string): void {
    const agent = this.#agent(agentId);
    if (!agent) return;
    const key = limitKey(providerForAgent(agent), accountOf(agent), agent.model);
    if (this.#limits.has(key)) this.#tries.set(agentId, key);
  }

  chosen(agentId: string, limit: UsageLimitKey): void {
    const key = limitKey(limit.provider, limit.accountId, limit.model);
    if (this.#failures.has(key) && !this.#limits.has(key)) this.#tries.set(agentId, key);
  }

  passesOver(agentId: string): boolean {
    const agent = this.#agent(agentId);
    if (!agent) return false;
    const key = limitKey(providerForAgent(agent), accountOf(agent), agent.model);
    return this.#failures.has(key) && this.#tries.get(agentId) !== key;
  }

  mayTry(agentId: string): boolean {
    const agent = this.#agent(agentId);
    return (
      agent !== undefined &&
      this.#tries.get(agentId) === limitKey(providerForAgent(agent), accountOf(agent), agent.model)
    );
  }

  tryStarted(agentId: string): void {
    const agent = this.#agent(agentId);
    if (!agent || this.#tries.get(agentId) === limitKey(providerForAgent(agent), accountOf(agent), agent.model))
      this.#tries.delete(agentId);
  }

  isLimited(limit: UsageLimitKey): boolean {
    const key = limitKey(limit.provider, limit.accountId, limit.model);
    return this.#limits.has(key) || this.#returnHolds.get(key)?.spent === true;
  }

  returnPending(limit: UsageLimitKey): boolean {
    return this.#returnHolds.get(limitKey(limit.provider, limit.accountId, limit.model))?.spent === false;
  }

  returnConfirmed(limit: UsageLimitKey): boolean {
    const key = limitKey(limit.provider, limit.accountId, limit.model);
    if (this.#seen.has(key)) return true;
    if (!this.#returnHolds.has(key)) {
      const hold: ReturnHold = { spent: false, resetsAt: null, timer: null };
      this.#returnHolds.set(key, hold);
      this.#readReturn(key, limit, hold);
    }
    return false;
  }

  failureKey(agentId: string, model: string | null = null): string | null {
    const agent = this.#agent(agentId);
    return agent ? limitKey(providerForAgent(agent), accountOf(agent), model ?? agent.model) : null;
  }

  isFailed(limit: UsageLimitKey): boolean {
    return this.#failures.has(limitKey(limit.provider, limit.accountId, limit.model));
  }

  failureReason(limit: UsageLimitKey, agentId: string): string | null {
    const reason = this.#failures.get(limitKey(limit.provider, limit.accountId, limit.model))?.reason;
    return reason?.agentId === agentId ? reason.text : null;
  }

  isSpent(limit: UsageLimitKey): boolean {
    return this.#failures.get(limitKey(limit.provider, limit.accountId, limit.model))?.spent === true;
  }

  isUnlicensed(limit: UsageLimitKey): boolean {
    return this.#failures.get(limitKey(limit.provider, limit.accountId, limit.model))?.unlicensed === true;
  }

  backupWaitEnd(backups: readonly UsageLimitKey[]): number | null {
    const now = Date.now();
    const ends = backups.flatMap((limit) => {
      const key = limitKey(limit.provider, limit.accountId, limit.model);
      const reached = this.#limits.get(key);
      const failure = this.#failures.get(key);
      if (!reached && !failure) return [];
      const endsAt = Math.max(
        failure?.endsAt ?? 0,
        reached ? (reached.resetsAt ?? Number.POSITIVE_INFINITY) * 1_000 : 0,
      );
      return endsAt > now ? [endsAt] : [];
    });
    return ends.length > 0 ? Math.ceil(Math.min(now + PROVIDER_FAILURE_HOLD_MS, ...ends) / 1_000) : null;
  }

  failed(
    agentId: string,
    model: string | null = null,
    resetDelayMs: number | null = null,
    spent = false,
    refused = false,
    notOffered = false,
    reason: string | null = null,
    unlicensed = false,
  ): void {
    const agent = this.#agent(agentId);
    if (!agent) return;
    const provider = providerForAgent(agent);
    const accountId = accountOf(agent);
    const turnModel = model ?? agent.model;
    const key = limitKey(provider, accountId, turnModel);
    const dropped = this.#forgetReturnHold(key);
    if (this.#tries.get(agentId) === key) this.#tries.delete(agentId);
    const previous = this.#failures.get(key);
    if (previous) clearTimeout(previous.timer);
    const hold = Math.max(
      refused
        ? this.#refusedHold(key, previous?.refused === true && previous.endsAt > Date.now())
        : PROVIDER_FAILURE_HOLD_MS,
      (resetDelayMs ?? 0) + RESET_GRACE_MS,
    );
    const endsAt =
      notOffered || unlicensed ? Number.POSITIVE_INFINITY : Math.max(previous?.endsAt ?? 0, Date.now() + hold);
    this.#failures.set(key, {
      provider,
      accountId,
      model: turnModel,
      endsAt,
      spent: spent || previous?.spent === true,
      refused: refused || previous?.refused === true,
      notOffered: notOffered || previous?.notOffered === true,
      unlicensed: unlicensed || previous?.unlicensed === true,
      reason: reason ? { agentId, text: reason } : null,
      timer: this.#armFailure(key, endsAt),
    });
    if (dropped) this.#wakeReturning(provider, turnModel);
    this.#hooks.emitRuntimeSnapshot();
  }

  notOffered(agentId: string, model: string | null = null, reason: string | null = null): void {
    this.failed(agentId, model, null, false, false, true, reason);
  }

  #refusedHold(key: string, held: boolean): number {
    const now = Date.now();
    const last = this.#refusals.get(key);
    const count = !last || last.endsAt + REFUSED_CREDENTIAL_HOLD_MAX_MS < now ? 1 : held ? last.count : last.count + 1;
    const hold = Math.min(REFUSED_CREDENTIAL_HOLD_MAX_MS, PROVIDER_FAILURE_HOLD_MS * 2 ** (count - 1));
    this.#refusals.set(key, { count, endsAt: Math.max(last?.endsAt ?? 0, now + hold) });
    return hold;
  }

  #armFailure(key: string, endsAt: number): ReturnType<typeof setTimeout> {
    return setTimeout(
      () => {
        const failure = this.#failures.get(key);
        if (failure && failure.endsAt > Date.now()) failure.timer = this.#armFailure(key, failure.endsAt);
        else Effect.runFork(this.#releaseFailure(key).pipe(Effect.forkIn(this.#scope)));
      },
      Math.min(MAX_TIMER_MS, endsAt - Date.now()),
    );
  }

  limitedAgents(): NonNullable<AgentRuntimeSnapshot["usageLimits"]> {
    return this.#store.list().flatMap((agent) => {
      const limit = this.#limits.get(limitKey(providerForAgent(agent), accountOf(agent), agent.model));
      return limit ? [{ agentId: agent.id, resetsAt: limit.resetsAt }] : [];
    });
  }

  limitedModels(): NonNullable<AgentRuntimeSnapshot["usageLimitedModels"]> {
    return [...this.#limits.values()].slice(0, INPUT_LIMITS.agents).map((limit) => ({
      provider: limit.provider,
      model: limit.model,
      ...(limit.accountId ? { providerAccountId: limit.accountId } : {}),
    }));
  }

  failedModels(): NonNullable<AgentRuntimeSnapshot["failedModels"]> {
    return [...this.#failures.values()].slice(0, INPUT_LIMITS.agents).map((failure) => ({
      provider: failure.provider,
      model: failure.model,
      ...(failure.accountId ? { providerAccountId: failure.accountId } : {}),
    }));
  }

  readonly reached = Effect.fn("UsageLimitGate.reached")(function* (
    this: UsageLimitGate,
    agentId: string,
    resetsAt: number | null,
    model: string | null = null,
  ) {
    const agent = this.#agent(agentId);
    if (!agent) return;
    const provider = providerForAgent(agent);
    const turnModel = model ?? agent.model;
    const accountId = accountOf(agent);
    const key = limitKey(provider, accountId, turnModel);
    const dropped = this.#forgetReturnHold(key);
    const limit = this.#limits.get(key) ?? {
      provider,
      accountId,
      model: turnModel,
      resetsAt: null,
      resetFromUsage: false,
      readBlind: false,
      timer: null,
    };
    const future = (value: number | null) => (value !== null && value * 1_000 > Date.now() ? value : null);
    const named = future(resetsAt);
    limit.resetsAt = named ?? future(limit.resetsAt);
    if (named !== null) limit.resetFromUsage = false;
    const readReleased = this.#readReleased.get(key);
    this.#readReleased.delete(key);
    if (named !== null && readReleased !== undefined && readReleased * 1_000 > Date.now()) limit.readBlind = true;
    else if (limit.resetsAt === null) limit.readBlind = false;
    this.#limits.set(key, limit);
    this.#arm(key, limit);
    if (dropped) this.#wakeReturning(provider, turnModel);
    const heldIds = this.#heldAgents(limit).map((held) => held.id);
    yield* this.#readBackupPlans(heldIds);
    yield* this.#hooks.held(heldIds);
    this.#hooks.emitRuntimeSnapshot();
    if (limit.resetsAt !== null) {
      this.#announce(agentId, limit);
      return;
    }
    yield* this.#readReset(key, limit).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          if (this.#limits.get(key) === limit) this.#announce(agentId, limit);
        }),
      ),
      Effect.forkIn(this.#scope),
    );
  }).bind(this);

  readonly spentWindowReset = Effect.fn("UsageLimitGate.spentWindowReset")(function* (
    this: UsageLimitGate,
    agentId: string,
    model: string | null = null,
  ) {
    const agent = this.#agent(agentId);
    if (!agent) return null;
    const usage = yield* this.#hooks.readUsage(providerForAgent(agent), model ?? agent.model, accountOf(agent)).pipe(
      Effect.timeoutOrElse({ duration: RETURN_READ_TIMEOUT_MS, orElse: () => Effect.succeed(null) }),
      Effect.catch(() => Effect.succeed(null)),
    );
    return usage ? spentWindowReset(usage, model ?? agent.model) : null;
  }).bind(this);

  /**
   * Before a turn starts: when the agent's plan has a window at or above the room mark, mark its
   * model limited (as a usage limit would) and say so, so the turn goes to a backup model instead of
   * running into the limit. A reading that fails or is missing never holds a turn.
   */
  readonly roomShort = Effect.fn("UsageLimitGate.roomShort")(function* (this: UsageLimitGate, agentId: string) {
    const agent = this.#agent(agentId);
    if (!agent) return false;
    const provider = providerForAgent(agent);
    if (!readsPlanRoom(provider)) return false;
    const accountId = accountOf(agent);
    const key = limitKey(provider, accountId, agent.model);
    if (this.#limits.has(key)) return false;
    const usage = yield* this.#roomReading(key, { provider, accountId, model: agent.model });
    const mark = planRoomPercent();
    const short = usage ? fullWindows(usage, agent.model, mark) : [];
    if (short.length === 0) return false;
    const resetsAt = short.reduce<number | null>(
      (latest, window) => (window.resetsAt === null ? latest : Math.max(latest ?? window.resetsAt, window.resetsAt)),
      null,
    );
    logger.info("A plan window is nearly used up, so no new turn starts on it.", {
      agentId,
      provider,
      model: agent.model,
      usedPercent: Math.max(...short.map((window) => window.usedPercent)),
      mark,
      resetsAt,
    });
    yield* this.reached(agentId, resetsAt, agent.model);
    return true;
  }).bind(this);

  /** The last plan reading for a model, if recent enough to order backups by; null when there is none. */
  planReading(limit: UsageLimitKey): AccountUsage | null {
    const kept = this.#roomReads.get(limitKey(limit.provider, limit.accountId, limit.model));
    return kept && Date.now() - kept.at < STANDING_READ_MS ? kept.usage : null;
  }

  /** Reads the plans of the agents' backups (briefly), so a move can take the one whose room expires first. */
  #readBackupPlans(agentIds: readonly string[]): Effect.Effect<void> {
    if (backupOrderMode() === "listed") return Effect.void;
    const wanted = new Map<string, UsageLimitKey>();
    for (const agentId of agentIds)
      for (const choice of this.#agent(agentId)?.backupModels?.order ?? []) {
        const accountId = accountOf(choice);
        const key = limitKey(choice.provider, accountId, choice.model);
        if (readsPlanRoom(choice.provider) && !this.#limits.has(key))
          wanted.set(key, { provider: choice.provider, accountId, model: choice.model });
      }
    if (wanted.size < 2) return Effect.void;
    return Effect.forEach([...wanted], ([key, limit]) => this.#roomReading(key, limit), {
      concurrency: "unbounded",
      discard: true,
    }).pipe(Effect.timeoutOrElse({ duration: BACKUP_READ_WAIT_MS, orElse: () => Effect.void }));
  }

  #roomReading(key: string, limit: UsageLimitKey): Effect.Effect<AccountUsage | null> {
    let lock = this.#roomLocks.get(key);
    if (!lock) {
      lock = Semaphore.makeUnsafe(1);
      this.#roomLocks.set(key, lock);
    }
    return lock.withPermit(
      Effect.suspend(() => {
        const kept = this.#roomReads.get(key);
        if (kept && Date.now() - kept.at < ROOM_READ_MS) return Effect.succeed(kept.usage);
        const unread = (reason: string) =>
          Effect.sync(() => {
            logger.warn("A plan reading failed, so this check cannot hold a turn.", {
              provider: limit.provider,
              model: limit.model,
              reason,
            });
            return null;
          });
        return this.#hooks.readUsage(limit.provider, limit.model, limit.accountId).pipe(
          Effect.timeoutOrElse({ duration: RETURN_READ_TIMEOUT_MS, orElse: () => unread("timeout") }),
          Effect.catch(() => unread("error")),
          Effect.tap((usage) => Effect.sync(() => this.#roomReads.set(key, { at: Date.now(), usage }))),
        );
      }),
    );
  }

  readonly completed = Effect.fn("UsageLimitGate.completed")(function* (
    this: UsageLimitGate,
    agentId: string,
    model: string | null = null,
  ) {
    const agent = this.#agent(agentId);
    if (!agent) return;
    const provider = providerForAgent(agent);
    const key = limitKey(provider, accountOf(agent), model ?? agent.model);
    this.#readReleased.delete(key);
    this.#refusals.delete(key);
    if (yield* this.#stillFull(key, { provider, accountId: accountOf(agent), model: model ?? agent.model })) {
      logger.info(
        "A turn finished on a plan that is still nearly used up, so the other agents stay on their backups.",
        {
          agentId,
          provider,
          model: model ?? agent.model,
        },
      );
      if (this.#failures.has(key)) yield* this.#releaseFailure(key);
      return;
    }
    if (this.#forgetReturnHold(key))
      yield* this.#hooks.released({ provider, accountId: accountOf(agent), model: model ?? agent.model });
    if (this.#limits.has(key)) yield* this.#release(key);
    if (this.#failures.has(key)) yield* this.#releaseFailure(key);
    if (![...this.#limits.values()].some((limit) => limit.provider === provider)) this.#announced.delete(provider);
  }).bind(this);

  #stillFull(key: string, limit: UsageLimitKey): Effect.Effect<boolean> {
    const held = this.#limits.has(key) || this.#returnHolds.get(key)?.spent === true;
    if (!held || !readsPlanRoom(limit.provider)) return Effect.succeed(false);
    return this.#roomReading(key, limit).pipe(
      Effect.map((usage) => (usage ? fullWindows(usage, limit.model, planRoomPercent()).length > 0 : false)),
    );
  }

  readonly accountReset = Effect.fn("UsageLimitGate.accountReset")(function* (
    this: UsageLimitGate,
    provider: AgentProvider,
    accountId: string | null,
  ) {
    const account = limitKey(provider, accountId, "");
    for (const key of [...this.#readReleased.keys()]) if (key.startsWith(account)) this.#readReleased.delete(key);
    for (const key of [...this.#returnHolds.keys()])
      if (key.startsWith(account) && this.#forgetReturnHold(key))
        yield* this.#hooks.released({ provider, accountId, model: key.slice(account.length) });
    for (const [key, limit] of [...this.#limits])
      if (limit.provider === provider && limit.accountId === accountId) yield* this.#release(key, true);
  }).bind(this);

  readonly credentialChanged = Effect.fn("UsageLimitGate.credentialChanged")(function* (
    this: UsageLimitGate,
    provider: AgentProvider,
    accountId: string | null,
  ) {
    const account = limitKey(provider, accountId, "");
    for (const key of [...this.#refusals.keys()]) if (key.startsWith(account)) this.#refusals.delete(key);
    for (const [key, failure] of [...this.#failures])
      if ((failure.refused || failure.notOffered || failure.unlicensed) && key.startsWith(account))
        yield* this.#releaseFailure(key);
  }).bind(this);

  readonly dispose = Effect.fn("UsageLimitGate.dispose")(function* (this: UsageLimitGate) {
    for (const limit of this.#limits.values()) if (limit.timer) clearTimeout(limit.timer);
    this.#limits.clear();
    for (const failure of this.#failures.values()) clearTimeout(failure.timer);
    this.#failures.clear();
    this.#refusals.clear();
    this.#tries.clear();
    this.#readReleased.clear();
    for (const hold of this.#returnHolds.values()) if (hold.timer) clearTimeout(hold.timer);
    this.#returnHolds.clear();
    this.#seen.clear();
    this.#announced.clear();
    this.#roomReads.clear();
    yield* Scope.close(this.#scope, Exit.void);
    this.#scope = Scope.makeUnsafe();
  }).bind(this);

  #agent(agentId: string) {
    return this.#store.list().find((candidate) => candidate.id === agentId);
  }

  #announce(agentId: string, limit: UsageLimit): void {
    if (this.#announced.has(limit.provider)) return;
    this.#announced.add(limit.provider);
    this.#hooks.emit({
      type: "usage-limit-reached",
      agentId,
      provider: limit.provider,
      resetsAt: limit.resetsAt,
      agentCount: this.#heldAgents(limit).length,
    });
  }

  #arm(key: string, limit: UsageLimit): void {
    if (limit.timer) clearTimeout(limit.timer);
    const untilReset =
      limit.resetsAt === null ? USAGE_LIMIT_RECHECK_MS : limit.resetsAt * 1_000 - Date.now() + RESET_GRACE_MS;
    const delay = limit.readBlind ? untilReset : Math.min(untilReset, USAGE_LIMIT_RECHECK_MS);
    limit.timer = setTimeout(
      () => Effect.runFork(this.#fire(key, limit).pipe(Effect.forkIn(this.#scope))),
      Math.max(0, Math.min(delay, MAX_TIMER_MS)),
    );
  }

  readonly #fire = Effect.fn("UsageLimitGate.fire")(function* (this: UsageLimitGate, key: string, limit: UsageLimit) {
    if (this.#limits.get(key) !== limit) return;
    limit.timer = null;
    if (limit.resetsAt !== null && limit.resetsAt * 1_000 + RESET_GRACE_MS <= Date.now()) {
      yield* this.#release(key, true);
      return;
    }
    if (limit.readBlind) {
      this.#arm(key, limit);
      return;
    }
    const known = limit.resetsAt;
    const named = limit.resetFromUsage ? null : known;
    const resetsAt = yield* this.#readReset(key, limit);
    if (this.#limits.get(key) !== limit || limit.timer !== null || typeof resetsAt === "number") return;
    if (resetsAt === null || known === null) {
      if (named !== null) this.#readReleased.set(key, named);
      yield* this.#release(key);
    } else this.#arm(key, limit);
  });

  readonly #readReset = Effect.fn("UsageLimitGate.readReset")(function* (
    this: UsageLimitGate,
    key: string,
    limit: UsageLimit,
  ) {
    const named = limit.resetFromUsage ? null : limit.resetsAt;
    const usage = yield* this.#hooks
      .readUsage(limit.provider, limit.model, limit.accountId)
      .pipe(Effect.catch(() => Effect.succeed(null)));
    if (this.#limits.get(key) !== limit) return null;
    if (limit.resetsAt !== null && !limit.resetFromUsage && limit.resetsAt !== named) return limit.resetsAt;
    if (!usage?.limits.some((reading) => reading.primary || reading.secondary)) return undefined;
    const resetsAt = spentWindowReset(usage, limit.model);
    if (resetsAt === null) return null;
    if (named !== null) {
      this.#arm(key, limit);
      return named;
    }
    const changed = limit.resetsAt !== resetsAt;
    limit.resetsAt = resetsAt;
    limit.resetFromUsage = true;
    this.#arm(key, limit);
    if (changed) this.#hooks.emitRuntimeSnapshot();
    return resetsAt;
  });

  readonly #release = Effect.fn("UsageLimitGate.release")(function* (this: UsageLimitGate, key: string, reset = false) {
    const limit = this.#limits.get(key);
    if (!limit) return;
    if (limit.timer) clearTimeout(limit.timer);
    this.#limits.delete(key);
    this.#roomReads.delete(key);
    for (const [agentId, tryKey] of this.#tries) if (tryKey === key) this.#tries.delete(agentId);
    if (reset && ![...this.#limits.values()].some((other) => other.provider === limit.provider))
      this.#announced.delete(limit.provider);
    this.#hooks.emitRuntimeSnapshot();
    for (const agent of this.#heldAgents(limit)) this.#hooks.scheduleDrain(agent.id);
    yield* this.#hooks.released({ provider: limit.provider, accountId: limit.accountId, model: limit.model });
  });

  readonly #releaseFailure = Effect.fn("UsageLimitGate.releaseFailure")(function* (this: UsageLimitGate, key: string) {
    const failure = this.#failures.get(key);
    if (!failure) return;
    clearTimeout(failure.timer);
    this.#failures.delete(key);
    if (!this.#limits.has(key))
      for (const [agentId, tryKey] of this.#tries) if (tryKey === key) this.#tries.delete(agentId);
    this.#hooks.emitRuntimeSnapshot();
    yield* this.#hooks.released({ provider: failure.provider, accountId: failure.accountId, model: failure.model });
  });

  #readReturn(key: string, limit: UsageLimitKey, hold: ReturnHold): void {
    Effect.runFork(this.#confirmReturn(key, limit, hold).pipe(Effect.forkIn(this.#scope)));
  }

  readonly #confirmReturn = Effect.fn("UsageLimitGate.confirmReturn")(function* (
    this: UsageLimitGate,
    key: string,
    limit: UsageLimitKey,
    hold: ReturnHold,
  ) {
    hold.timer = null;
    const usage = yield* this.#hooks.readUsage(limit.provider, limit.model, limit.accountId).pipe(
      Effect.timeoutOrElse({ duration: RETURN_READ_TIMEOUT_MS, orElse: () => Effect.succeed(null) }),
      Effect.catch(() => Effect.succeed(null)),
    );
    if (this.#returnHolds.get(key) !== hold) return;
    const resetsAt = usage?.limits.some((reading) => reading.primary || reading.secondary)
      ? spentWindowReset(usage, limit.model)
      : hold.resetsAt;
    if (resetsAt !== null && resetsAt * 1_000 + RESET_GRACE_MS > Date.now()) {
      const waited = !hold.spent;
      hold.spent = true;
      hold.resetsAt = resetsAt;
      const untilReset = resetsAt * 1_000 - Date.now() + RESET_GRACE_MS;
      hold.timer = setTimeout(
        () => this.#readReturn(key, limit, hold),
        Math.max(0, Math.min(untilReset, USAGE_LIMIT_RECHECK_MS)),
      );
      if (waited) this.#wakeReturning(limit.provider, limit.model);
      return;
    }
    this.#forgetReturnHold(key);
    yield* this.#hooks.released({ provider: limit.provider, accountId: limit.accountId, model: limit.model });
  });

  #forgetReturnHold(key: string): boolean {
    this.#seen.add(key);
    const hold = this.#returnHolds.get(key);
    if (!hold) return false;
    if (hold.timer) clearTimeout(hold.timer);
    this.#returnHolds.delete(key);
    return true;
  }

  #wakeReturning(provider: AgentProvider, model: string): void {
    for (const agent of this.#store.list()) {
      const returnTo = agent.usageLimitReturn;
      if (returnTo?.provider === provider && returnTo.model === model) this.#hooks.scheduleDrain(agent.id);
    }
  }

  #heldAgents(limit: UsageLimit) {
    return this.#store
      .list()
      .filter(
        (agent) =>
          providerForAgent(agent) === limit.provider &&
          accountOf(agent) === limit.accountId &&
          agent.model === limit.model,
      );
  }
}

function limitKey(provider: AgentProvider, accountId: string | null, model: string): string {
  return `${provider}\u0000${accountId ?? ""}\u0000${model}`;
}

/** The latest future reset among the windows at or above the room mark, or null. */
function spentWindowReset(usage: AccountUsage, model: string | null = null): number | null {
  const now = Date.now() / 1_000;
  let latest: number | null = null;
  for (const window of fullWindows(usage, model, planRoomPercent())) {
    if (window.resetsAt === null || window.resetsAt <= now) continue;
    latest = Math.max(latest ?? window.resetsAt, window.resetsAt);
  }
  return latest;
}

/**
 * The windows of a reading at or above `mark` percent. A window that has already reset counts as empty.
 * Where the reading splits quota by model group (Antigravity), the agent's model picks the group.
 */
export function fullWindows(usage: AccountUsage, model: string | null, mark: number): AccountUsageWindow[] {
  const now = Date.now() / 1_000;
  return usage.limits.flatMap((limit) => {
    if (limit.readFailed) return [];
    const quota = usageQuotaForModel(limit, model) ?? limit;
    const windows =
      quota === limit ? [limit.primary, limit.secondary, limit.tertiary] : [quota.primary, quota.secondary];
    return windows.filter(
      (window): window is AccountUsageWindow =>
        window != null && window.usedPercent >= mark && !(window.resetsAt !== null && window.resetsAt <= now),
    );
  });
}

export class UsageReadFailed extends Schema.TaggedError<UsageReadFailed>()("UsageReadFailed", {
  cause: Schema.Defect(),
}) {}

export const { rewrap: toUsageReadFailed } = causeHelpers(UsageReadFailed);
