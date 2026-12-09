import { accountUsageCoversModel } from "@openbot/contracts/agent-providers";
import { describe, expect, it } from "vitest";
import { normalizeAccountUsage } from "./agent/account-usage";
import { providerResetAt, providerResetDelayMs } from "./agent/provider-diagnostics";
import {
  clineRateLimits,
  commandCodeRateLimits,
  decodeCredential,
  dotEnvValue,
  mistralRateLimits,
  PLAN_USAGE_PROVIDERS,
  readPlanUsage,
} from "./plan-usage";

// Plan usage for the three plans whose CLIs report none, so the usage-limit gate can see a spent
// window before an agent calls the model. Bodies are trimmed copies of real answers (2026-12-09).
describe("plan usage readers", () => {
  it("reads Mistral Vibe's monthly budget", () => {
    const body = {
      vibe_budget: {
        usage_percentage: 26.131139312,
        initial_budget: 300.0,
        currency: "USD",
        reset_at: "2027-01-01T00:00:00Z",
        payg_enabled: false,
      },
      api_budget: { usage_percentage: 14.6, initial_budget: 30.0, reset_at: "2027-01-01T00:00:00Z" },
    };
    const usage = normalizeAccountUsage(mistralRateLimits(body));
    expect(usage.limits).toEqual([
      {
        id: "mistral",
        primary: null,
        secondary: { usedPercent: 26.131139312, windowDurationMins: 43_200, resetsAt: 1_798_761_600 },
      },
    ]);
  });

  it("gives no Mistral reading without a Vibe budget", () => {
    expect(normalizeAccountUsage(mistralRateLimits({ usage_percentage: 14 })).limits).toEqual([]);
  });

  it("reads Command Code's 5-hour and weekly caps, with a spent week", () => {
    const body = {
      credits: { monthlyCredits: 34.99, purchasedCredits: 0 },
      windowLimits: {
        limited: true,
        exceeded: "weekly",
        fiveHour: { used: 0, cap: 14, exceeded: false, resetAt: 0 },
        weekly: { used: 35.0074533601, cap: 35, exceeded: true, resetAt: 1_796_870_121_964 },
      },
    };
    const usage = normalizeAccountUsage(commandCodeRateLimits(body));
    expect(usage.limits).toEqual([
      {
        id: "commandcode",
        primary: { usedPercent: 0, windowDurationMins: 300, resetsAt: null },
        secondary: { usedPercent: 100, windowDurationMins: 10_080, resetsAt: 1_796_870_122 },
      },
    ]);
  });

  it("counts a Command Code window as full when it says it is exceeded", () => {
    const body = { windowLimits: { weekly: { used: 34.5, cap: 35, exceeded: true, resetAt: 1_796_870_121_964 } } };
    expect(normalizeAccountUsage(commandCodeRateLimits(body)).limits[0]?.secondary?.usedPercent).toBe(100);
  });

  it("sums only Cline Pass calls in each rolling window", () => {
    const now = Date.parse("2026-12-09T12:00:00Z");
    const plan = {
      data: {
        plan: {
          entitlements: {
            cline_pass: {
              inferenceCapThreshold: {
                last5HoursUsageCostUSDPerUser: 1_000_000_000,
                last7daysUsageCostUSDPerUser: 2_500_000_000,
                last30daysUsageCostUSDPerUser: 5_000_000_000,
              },
            },
          },
        },
      },
    };
    const call = (hoursAgo: number, dollars: number, type = "cline") => ({
      createdAt: new Date(now - hoursAgo * 3_600_000).toISOString(),
      costUsd: dollars / 1e-8,
      aiModelTypeName: type,
    });
    const usages = {
      data: {
        items: [call(1, 9), call(2, 1), call(3, 100, "cline-free"), call(30, 5), call(24 * 10, 20)],
      },
    };
    const usage = normalizeAccountUsage(clineRateLimits(plan, usages, now));
    const limit = usage.limits[0];
    expect(limit?.id).toBe("cline");
    // 5 hours: $9 + $1 of $10, and room frees when the 2-hour-old call ages out.
    expect(limit?.primary?.usedPercent).toBeCloseTo(100);
    expect(limit?.primary?.resetsAt).toBe(Math.ceil((now - 2 * 3_600_000 + 5 * 3_600_000) / 1_000));
    // 7 days: $15 of $25 = 60%; 30 days: $35 of $50 = 70%, which binds.
    expect(limit?.secondary?.usedPercent).toBeCloseTo(70);
    expect(limit?.secondary?.windowDurationMins).toBe(30 * 24 * 60);
    expect(limit?.tertiary?.usedPercent).toBeCloseTo(60);
  });

  it("gives no Cline reading without Pass caps", () => {
    expect(clineRateLimits({ data: { plan: {} } }, { data: { items: [] } }, Date.now())).toEqual({
      rateLimits: null,
      rateLimitsByLimitId: null,
    });
  });

  it("decodes a Credential Manager key saved as UTF-16LE or UTF-8", () => {
    expect(decodeCredential(Buffer.from("abc123", "utf16le"))).toBe("abc123");
    expect(decodeCredential(Buffer.from("abc123", "utf8"))).toBe("abc123");
    expect(decodeCredential(Buffer.alloc(0))).toBeNull();
    expect(decodeCredential(null)).toBeNull();
  });

  it("reads a key from a .env file", () => {
    const text = '# Vibe\nOTHER=1\nexport MISTRAL_API_KEY="k-123"\n';
    expect(dotEnvValue(text, "MISTRAL_API_KEY")).toBe("k-123");
    expect(dotEnvValue(text, "MISSING")).toBeNull();
  });

  it("reads only the three plans", () => {
    expect([...PLAN_USAGE_PROVIDERS].sort()).toEqual(["cline", "commandcode", "mistral"]);
    expect(readPlanUsage("opencode")).toBeNull();
    expect(readPlanUsage("claude")).toBeNull();
  });

  it("keeps Cline's free models off the Pass reading", () => {
    expect(accountUsageCoversModel("cline", "cline-pass/deepseek-v4.1-flash-1017")).toBe(true);
    expect(accountUsageCoversModel("cline", "cline-free/nemotron-3.5-super-vl")).toBe(false);
  });
});

describe("a limit message that names its reset time", () => {
  const message =
    "[acp] request failed: AcpFailure: POST /alpha/generate → 429 error: You've reached your weekly usage limit for your plan. Your limit resets at 2099-12-10T02:35:21.964Z. Please wait for the window to reset.";

  it("reads Command Code's reset stamp", () => {
    const delay = providerResetDelayMs(message);
    expect(delay).not.toBeNull();
    expect(Math.abs((delay ?? 0) - (Date.parse("2099-12-10T02:35:21.964Z") - Date.now()))).toBeLessThan(5_000);
    expect(providerResetAt(message)).toBe(Math.ceil(Date.parse("2099-12-10T02:35:21.964Z") / 1_000));
  });

  it("ignores a stamp in the past", () => {
    expect(providerResetDelayMs(message.replace("2099", "2001"))).toBeNull();
  });

  it("still reads 'resets in' first", () => {
    expect(providerResetDelayMs("Usage limit reached. Resets in 2h 30m.")).toBe(9_000_000);
  });
});
