import { request as httpRequest, type OutgoingHttpHeaders } from "node:http";
import { translateFor } from "@openbot/i18n";
import { afterEach, describe, expect, it } from "vitest";
import { type LoopbackCallbackServer, startLoopbackCallbackServer } from "./loopback-callback-server";

// A web page could plant a code in a pending MCP sign-in by fetching, framing or posting to the
// loopback callback. The MCP listener now takes only a browser's top-level GET; the state check stays.
describe("loopback sign-in callback", () => {
  const servers: LoopbackCallbackServer[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
  });

  async function listen(navigationOnly: boolean) {
    const received: URL[] = [];
    const server = await startLoopbackCallbackServer({
      paths: ["/mcp-auth"],
      receive: (url) => {
        received.push(url);
        return { status: 200, message: "error.mcp.redirectSignedIn" };
      },
      language: { locale: "en", translate: translateFor("en") },
      port: {},
      noPort: () => new Error("no port"),
      navigationOnly,
    });
    servers.push(server);
    return { port: server.port, received };
  }

  function send(port: number, method: string, headers: OutgoingHttpHeaders = {}, body?: string) {
    return new Promise<number>((resolve, reject) => {
      const outgoing = httpRequest(
        { host: "127.0.0.1", port, method, path: "/mcp-auth?code=abc&state=pending", headers },
        (response) => {
          response.resume();
          response.on("end", () => resolve(response.statusCode ?? 0));
        },
      );
      outgoing.on("error", reject);
      outgoing.end(body);
    });
  }

  const redirect = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };

  it("takes the provider's redirect to the callback page", async () => {
    const { port, received } = await listen(true);
    expect(await send(port, "GET", redirect)).toBe(200);
    expect(received.map((url) => url.searchParams.get("code"))).toEqual(["abc"]);
  });

  it("takes a pasted address with no fetch metadata", async () => {
    const { port, received } = await listen(true);
    expect(await send(port, "GET")).toBe(200);
    expect(received).toHaveLength(1);
  });

  it.each([
    ["an image", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "image" }],
    ["a frame", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "iframe" }],
    ["a fetch", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" }],
    ["a request from another site's origin", { origin: "https://attacker.example" }],
  ])("refuses %s from a web page", async (_, headers) => {
    const { port, received } = await listen(true);
    expect(await send(port, "GET", headers)).toBe(403);
    expect(received).toEqual([]);
  });

  it("refuses a posted form and HEAD", async () => {
    const { port, received } = await listen(true);
    const form = {
      ...redirect,
      origin: "https://attacker.example",
      "content-type": "application/x-www-form-urlencoded",
    };
    expect(await send(port, "POST", form, "code=planted&state=pending")).toBe(405);
    expect(await send(port, "HEAD", redirect)).toBe(405);
    expect(received).toEqual([]);
  });

  it("still takes a posted form on listeners that did not ask for navigation only", async () => {
    const { port, received } = await listen(false);
    const form = { "content-type": "application/x-www-form-urlencoded" };
    expect(await send(port, "POST", form, "code=posted&state=pending")).toBe(200);
    expect(received.map((url) => url.searchParams.get("code"))).toEqual(["posted"]);
  });
});
