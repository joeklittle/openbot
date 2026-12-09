/**
 * Plan usage for providers whose CLI reports none: Mistral Vibe, Command Code and the Cline Pass.
 * Each reader calls the plan's own billing endpoint with the sign-in its CLI saved, and answers in
 * the account/rateLimits/read shape, so the usage-limit gate can see a spent window (and when it
 * resets) without an agent first calling the model and hitting the limit.
 *
 * The readers never renew or write a sign-in. A missing or expired sign-in gives no reading.
 */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { type DynamicRecord, isDynamicRecord } from "@openbot/contracts/runtime-values";
import { Effect, Schema } from "effect";
import type { AgentProvider } from "./agent-client";
import { readWindowsCredentialBytes } from "./claude-stored-sign-in";
import { commandCodeHomeDirectory, mistralHomeDirectory } from "./process-confinement";
import {
  type AccountRateLimitsReadResult,
  type AccountRateLimitWindowResult,
  bindingWindow,
  getRecord,
  getString,
} from "./protocol";

const PLAN_USAGE_TIMEOUT_MS = 10_000;
const FIVE_HOURS_MINS = 300;
const WEEK_MINS = 10_080;
const MONTH_MINS = 43_200;
/** Cline reports caps and costs in units of 1e-8 USD. */
const CLINE_UNIT = 1e-8;
/** A Cline access token this close to expiry is left for Cline itself to renew. */
const CLINE_TOKEN_MARGIN_MS = 60_000;
const CLINE_USAGE_PAGE = 1_000;
const MISTRAL_CREDENTIAL_TARGET = "ai.mistral.vibe";

const NO_USAGE: AccountRateLimitsReadResult = { rateLimits: null, rateLimitsByLimitId: null };

export class PlanUsageFailed extends Schema.TaggedError<PlanUsageFailed>()("PlanUsageFailed", {
  cause: Schema.Defect(),
}) {}

type UsageWindow = AccountRateLimitWindowResult & { usedPercent: number };

/** The providers read here; their descriptors say `reportsUsage: false` because their CLIs report none. */
export const PLAN_USAGE_PROVIDERS: ReadonlySet<AgentProvider> = new Set<AgentProvider>([
  "mistral",
  "commandcode",
  "cline",
]);

export function readPlanUsage(
  provider: AgentProvider,
  env: NodeJS.ProcessEnv = process.env,
): Effect.Effect<AccountRateLimitsReadResult, PlanUsageFailed> | null {
  if (provider === "mistral") return readMistralPlanUsage(env);
  if (provider === "commandcode") return readCommandCodePlanUsage();
  if (provider === "cline") return readClinePlanUsage(env);
  return null;
}

// ---------------------------------------------------------------- Mistral Vibe

export const readMistralPlanUsage = Effect.fn("PlanUsage.mistral")(function* (env: NodeJS.ProcessEnv) {
  const key = yield* mistralKey(env);
  if (!key) return NO_USAGE;
  const body = yield* getJson("https://api.mistral.ai/v1/billing/budget", key);
  return body === null ? NO_USAGE : mistralRateLimits(body);
});

/** Vibe's budget is monthly: `vibe_budget` is the coding plan OpenBot's Vibe turns spend. */
export function mistralRateLimits(body: unknown): AccountRateLimitsReadResult {
  const monthly = percentWindow(getRecord(body, "vibe_budget"), "usage_percentage", "reset_at", MONTH_MINS);
  if (!monthly) return NO_USAGE;
  return { rateLimits: { limitId: "mistral", primary: null, secondary: monthly }, rateLimitsByLimitId: null };
}

const mistralKey = Effect.fn("PlanUsage.mistralKey")(function* (env: NodeJS.ProcessEnv) {
  const fromEnv = env.MISTRAL_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  const dotEnv = yield* readText(join(mistralHomeDirectory(env), ".env"));
  const fromFile = dotEnv ? dotEnvValue(dotEnv, "MISTRAL_API_KEY") : null;
  if (fromFile) return fromFile;
  return yield* Effect.sync(() => decodeCredential(readWindowsCredentialBytes(MISTRAL_CREDENTIAL_TARGET))).pipe(
    Effect.orElseSucceed(() => null),
  );
});

export function dotEnvValue(text: string, name: string): string | null {
  for (const line of text.split(/\r?\n/u)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][\w]*)\s*=\s*(.*)$/u.exec(line);
    if (!match || match[1] !== name) continue;
    const value = (match[2] ?? "")
      .trim()
      .replace(/^(['"])(.*)\1$/u, "$2")
      .trim();
    return value || null;
  }
  return null;
}

/** Python's keyring saves UTF-16LE; other tools save UTF-8. */
export function decodeCredential(bytes: Buffer | null): string | null {
  if (!bytes || bytes.length === 0) return null;
  const utf16 = bytes.length % 2 === 0 && bytes.length >= 2 && bytes[1] === 0;
  const text = (utf16 ? bytes.toString("utf16le") : bytes.toString("utf8")).replace(/\0+$/u, "").trim();
  return text || null;
}

// ---------------------------------------------------------------- Command Code

export const readCommandCodePlanUsage = Effect.fn("PlanUsage.commandcode")(function* () {
  const auth = yield* readText(join(commandCodeHomeDirectory(homedir()), "auth.json"));
  const key = auth ? jsonString(auth, "apiKey") : null;
  if (!key) return NO_USAGE;
  const body = yield* getJson("https://api.commandcode.ai/alpha/billing/credits", key);
  return body === null ? NO_USAGE : commandCodeRateLimits(body);
});

/** Command Code meters dollars against a 5-hour and a weekly cap (`windowLimits`). */
export function commandCodeRateLimits(body: unknown): AccountRateLimitsReadResult {
  const limits = getRecord(body, "windowLimits");
  const fiveHour = capWindow(getRecord(limits, "fiveHour"), FIVE_HOURS_MINS);
  const weekly = capWindow(getRecord(limits, "weekly"), WEEK_MINS);
  if (!fiveHour && !weekly) return NO_USAGE;
  return { rateLimits: { limitId: "commandcode", primary: fiveHour, secondary: weekly }, rateLimitsByLimitId: null };
}

function capWindow(window: DynamicRecord | null, windowDurationMins: number): UsageWindow | null {
  if (!window) return null;
  const used = finite(window.used);
  const cap = finite(window.cap);
  if (used === null || cap === null || cap <= 0) return null;
  const resetAt = finite(window.resetAt);
  const usedPercent = window.exceeded === true ? 100 : clampPercent((used / cap) * 100);
  return { usedPercent, windowDurationMins, resetsAt: resetAt && resetAt > 0 ? epochSeconds(resetAt) : null };
}

// ---------------------------------------------------------------- Cline Pass

export const readClinePlanUsage = Effect.fn("PlanUsage.cline")(function* (env: NodeJS.ProcessEnv) {
  const text = yield* readText(clineProvidersFile(env));
  const auth = text ? clineAuth(text) : null;
  if (!auth || auth.expiresAt < Date.now() + CLINE_TOKEN_MARGIN_MS) return NO_USAGE;
  const base = "https://api.cline.bot/api/v1";
  const plan = yield* getJson(`${base}/users/me/plan`, auth.accessToken);
  if (plan === null) return NO_USAGE;
  const usages = yield* getJson(
    `${base}/users/${encodeURIComponent(auth.accountId)}/usages?limit=${CLINE_USAGE_PAGE}`,
    auth.accessToken,
  );
  if (usages === null) return NO_USAGE;
  return clineRateLimits(plan, usages, Date.now());
});

function clineProvidersFile(env: NodeJS.ProcessEnv): string {
  const home = env.CLINE_DIR?.trim() || join(homedir(), ".cline");
  const data = env.CLINE_DATA_DIR?.trim() || join(home, "data");
  return join(data, "settings", "providers.json");
}

function clineAuth(text: string): { accessToken: string; accountId: string; expiresAt: number } | null {
  const parsed = parseJson(text);
  const auth = getRecord(getRecord(getRecord(getRecord(parsed, "providers"), "cline"), "settings"), "auth");
  const accessToken = typeof auth?.accessToken === "string" ? auth.accessToken.trim() : "";
  const accountId = typeof auth?.accountId === "string" ? auth.accountId.trim() : "";
  if (!accessToken || !accountId) return null;
  const expires = finite(auth?.expiresAt);
  return { accessToken, accountId, expiresAt: expires === null ? Number.POSITIVE_INFINITY : epochMs(expires) };
}

const CLINE_WINDOWS = [
  { mins: FIVE_HOURS_MINS, cap: "last5HoursUsageCostUSDPerUser" },
  { mins: 7 * 24 * 60, cap: "last7daysUsageCostUSDPerUser" },
  { mins: 30 * 24 * 60, cap: "last30daysUsageCostUSDPerUser" },
] as const;

/**
 * The Cline Pass caps spend over rolling 5-hour, 7-day and 30-day windows; only calls to Pass models
 * (`aiModelTypeName` "cline") count. A rolling window frees room when its oldest call ages out, so that
 * is its reset time.
 */
export function clineRateLimits(plan: unknown, usages: unknown, nowMs: number): AccountRateLimitsReadResult {
  const caps = getRecord(
    getRecord(getRecord(getRecord(getRecord(plan, "data"), "plan"), "entitlements"), "cline_pass"),
    "inferenceCapThreshold",
  );
  const items = getRecord(usages, "data")?.items;
  if (!caps || !Array.isArray(items)) return NO_USAGE;
  const calls = items.flatMap((record: unknown) => {
    if (!isDynamicRecord(record) || record.aiModelTypeName !== "cline") return [];
    const at = Date.parse(typeof record.createdAt === "string" ? record.createdAt : "");
    const cost = finite(record.costUsd);
    return Number.isFinite(at) && cost !== null ? [{ at, cost: cost * CLINE_UNIT }] : [];
  });
  const windows = CLINE_WINDOWS.map(({ mins, cap }) => {
    const capUsd = (finite(caps[cap]) ?? 0) * CLINE_UNIT;
    if (capUsd <= 0) return null;
    const spanMs = mins * 60_000;
    const inside = calls.filter((call) => call.at >= nowMs - spanMs);
    const spent = inside.reduce((sum, call) => sum + call.cost, 0);
    const oldest = inside.reduce((min, call) => Math.min(min, call.at), Number.POSITIVE_INFINITY);
    return {
      usedPercent: clampPercent((spent / capUsd) * 100),
      windowDurationMins: mins,
      resetsAt: Number.isFinite(oldest) ? Math.ceil((oldest + spanMs) / 1_000) : null,
    } satisfies UsageWindow;
  });
  const [fiveHour, week, month] = windows;
  const secondary = week && month ? bindingWindow(week, month) : (week ?? month ?? null);
  const tertiary = week && month ? (secondary === week ? month : week) : undefined;
  if (!fiveHour && !secondary) return NO_USAGE;
  return {
    rateLimits: { limitId: "cline", primary: fiveHour ?? null, secondary },
    ...(tertiary ? { tertiary } : {}),
    rateLimitsByLimitId: null,
  };
}

// ---------------------------------------------------------------- shared

function percentWindow(
  window: DynamicRecord | null,
  percentKey: string,
  resetKey: string,
  windowDurationMins: number,
): UsageWindow | null {
  const percent = finite(window?.[percentKey]);
  if (percent === null) return null;
  const reset = Date.parse(getString(window, resetKey) ?? "");
  return {
    usedPercent: clampPercent(percent),
    windowDurationMins,
    resetsAt: Number.isFinite(reset) ? Math.ceil(reset / 1_000) : null,
  };
}

const getJson = Effect.fn("PlanUsage.getJson")(function* (url: string, bearer: string) {
  return yield* Effect.acquireUseRelease(
    Effect.sync(() => new AbortController()),
    (controller) =>
      Effect.gen(function* () {
        const response = yield* Effect.tryPromise({
          try: () =>
            fetch(url, {
              headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json", "User-Agent": "node" },
              signal: AbortSignal.any([controller.signal, AbortSignal.timeout(PLAN_USAGE_TIMEOUT_MS)]),
            }),
          catch: (cause) => new PlanUsageFailed({ cause }),
        });
        if (response.status === 401 || response.status === 403) return null;
        if (!response.ok)
          return yield* new PlanUsageFailed({
            cause: new Error(`${new URL(url).host} usage returned HTTP ${response.status}.`),
          });
        return yield* Effect.tryPromise({
          try: (): Promise<unknown> => response.json(),
          catch: (cause) => new PlanUsageFailed({ cause }),
        });
      }),
    (controller) => Effect.sync(() => controller.abort()),
  );
});

function readText(path: string): Effect.Effect<string | null> {
  return Effect.tryPromise({
    try: () => readFile(path, "utf8"),
    catch: (cause) => new PlanUsageFailed({ cause }),
  }).pipe(Effect.orElseSucceed(() => null));
}

function parseJson(text: string): DynamicRecord | null {
  try {
    return recordOrNull(JSON.parse(text.replace(/^\uFEFF/u, "")));
  } catch {
    return null;
  }
}

function recordOrNull(value: unknown): DynamicRecord | null {
  return isDynamicRecord(value) ? value : null;
}

function jsonString(text: string, key: string): string | null {
  const value = getString(parseJson(text), key)?.trim();
  return value || null;
}

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

/** Epoch seconds from seconds or milliseconds. */
function epochSeconds(value: number): number {
  return Math.ceil(value > 1e12 ? value / 1_000 : value);
}

function epochMs(value: number): number {
  return value > 1e12 ? value : value * 1_000;
}
