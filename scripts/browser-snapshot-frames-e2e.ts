import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { type DynamicRecord, isDynamicRecord, isNumber, isString } from "@openbot/contracts/runtime-values";
import { Effect } from "effect";
import { chromium } from "playwright-core";
import { collectBoundedSnapshot } from "../src/backend/browser-cdp-snapshot";
import type { SendCommand } from "../src/backend/browser-cdp-values";
import { browserFailure } from "../src/backend/browser-effects";
import { runCauseEffect } from "../src/backend/effect-boundary";

const OUT = resolve(import.meta.dirname, "../.openbot-build/browser-snapshot-frames-e2e");
const option = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const browserExecutable = option("browser-executable");

const frameServer = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch: () => new Response("<p>Framed report text</p>", { headers: { "content-type": "text/html" } }),
});
const framed = `http://localhost:${frameServer.port}/`;

const article = Array.from({ length: 20 }, (_, index) => `<p>Paragraph ${index + 1} of the article text.</p>`).join("");
const CASES = [
  { name: "no frame", body: article, hasFrame: false },
  {
    name: "small same-origin frame",
    body: `${article}<iframe srcdoc="ad" style="width:300px;height:60px"></iframe>`,
    hasFrame: false,
  },
  {
    name: "small cross-origin frame that the snapshot cannot read",
    body: `<iframe src="${framed}" style="width:300px;height:90px"></iframe>${article}`,
    hasFrame: true,
  },
  {
    name: "large frame below the fold",
    body: `${article}${article}<iframe srcdoc="x" style="width:900px;height:500px"></iframe>`,
    hasFrame: false,
  },
  {
    name: "large same-origin frame",
    body: `<iframe srcdoc="<p>Editor</p>" style="width:900px;height:500px"></iframe>${article}`,
    hasFrame: true,
  },
  {
    name: "large cross-origin frame",
    body: `<iframe src="${framed}" style="width:900px;height:500px"></iframe>${article}`,
    hasFrame: true,
  },
] as const;

const pageServer = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch: (request) => {
    const index = Number(new URL(request.url).pathname.slice(1));
    return new Response(`<!doctype html><body>${CASES[index]?.body ?? ""}</body>`, {
      headers: { "content-type": "text/html" },
    });
  },
});

const report: { passed: boolean; cases: { name: string; expected: boolean; hasFrame: boolean }[] } = {
  passed: false,
  cases: [],
};
const portProbe = Bun.serve({ port: 0, fetch: () => new Response() });
const debugPort = portProbe.port;
await portProbe.stop(true);
const browser = await chromium.launch({
  ...(browserExecutable ? { executablePath: resolve(browserExecutable) } : { channel: "chrome" }),
  args: [`--remote-debugging-port=${debugPort}`],
});

async function pageSocket(): Promise<WebSocket> {
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const page = Array.isArray(targets)
    ? targets.find((target) => isDynamicRecord(target) && target.type === "page")
    : undefined;
  if (!isDynamicRecord(page) || !isString(page.webSocketDebuggerUrl)) throw new Error("No page target.");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((open) => socket.addEventListener("open", open, { once: true }));
  return socket;
}

function cdpSender(socket: WebSocket): SendCommand {
  let nextId = 0;
  const pending = new Map<number, (reply: DynamicRecord) => void>();
  socket.addEventListener("message", (event) => {
    const reply = JSON.parse(String(event.data));
    if (isDynamicRecord(reply) && isNumber(reply.id)) pending.get(reply.id)?.(reply);
  });
  return (method, params = {}) =>
    Effect.flatMap(
      Effect.promise(
        () =>
          new Promise<DynamicRecord>((done) => {
            nextId += 1;
            pending.set(nextId, done);
            socket.send(JSON.stringify({ id: nextId, method, params }));
          }),
      ),
      (reply) =>
        isDynamicRecord(reply.result)
          ? Effect.succeed(reply.result)
          : Effect.fail(browserFailure(new Error(`${method} failed: ${JSON.stringify(reply.error)}`))),
    );
}

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const socket = await pageSocket();
  const send = cdpSender(socket);
  for (const [index, testCase] of CASES.entries()) {
    await page.goto(`http://127.0.0.1:${pageServer.port}/${index}`, { waitUntil: "load" });
    const snapshot = await runCauseEffect(collectBoundedSnapshot(send, [{}], index + 1, true));
    report.cases.push({ name: testCase.name, expected: testCase.hasFrame, hasFrame: snapshot.hasFrame });
  }
  for (const result of report.cases)
    assert.equal(result.hasFrame, result.expected, `${result.name}: hasFrame is ${result.expected}.`);
  report.passed = true;
} finally {
  await browser.close();
  await frameServer.stop(true);
  await pageServer.stop(true);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
