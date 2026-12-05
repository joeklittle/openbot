import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isCauseCode } from "@openbot/telemetry";
import { CONTINUE_CAUSES, FAILOVER_CAUSES } from "../src/backend/agent/turn-lifecycle";

const OUT = resolve(import.meta.dirname, "../.openbot-build/turn-stall-failover-e2e");

const REQUIRED = ["stalled", "timeout", "provider_unavailable", "network", "rate_limit"] as const;
const UNCHANGED = ["billing", "usage_limit", "authentication", "network", "timeout"] as const;

const checks: Array<{ name: string; pass: boolean; detail: string }> = [];

for (const cause of REQUIRED) {
  const known = isCauseCode(cause);
  const eligible = FAILOVER_CAUSES.has(cause);
  checks.push({
    name: `stalled-failover:${cause}`,
    pass: known && eligible,
    detail: `isCauseCode=${known} FAILOVER_CAUSES.has=${eligible}`,
  });
}

for (const cause of UNCHANGED) {
  checks.push({
    name: `unchanged:${cause}`,
    pass: FAILOVER_CAUSES.has(cause),
    detail: `FAILOVER_CAUSES.has=${FAILOVER_CAUSES.has(cause)}`,
  });
}

checks.push({
  name: "stalled-continues-on-backup",
  pass: CONTINUE_CAUSES.has("stalled"),
  detail: `CONTINUE_CAUSES.has=${CONTINUE_CAUSES.has("stalled")} (a stall after tools ran hands the work to the backup model)`,
});

checks.push({
  name: "unknown-not-failover",
  pass: !FAILOVER_CAUSES.has("unknown"),
  detail: "unknown cause is not failover-eligible",
});

const failed = checks.filter((check) => !check.pass);
const report = {
  completed: new Date().toISOString(),
  pass: failed.length === 0,
  checks,
};

await mkdir(OUT, { recursive: true });
await writeFile(resolve(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);

for (const check of checks)
  process.stdout.write(`${check.pass ? "PASS" : "FAIL"} ${check.name} ${check.detail}
`);
process.stdout.write(`report: ${resolve(OUT, "report.json")}
`);

assert.equal(failed.length, 0, `failover checks failed: ${failed.map((check) => check.name).join(", ")}`);
