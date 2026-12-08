import { request as httpRequest, type OutgoingHttpHeaders } from "node:http";
import { translateFor } from "@openbot/i18n";
import { Deferred, Effect } from "effect";
import { describe, expect, it } from "vitest";
import { awaitCompanySignIn, type CompanySignInBrowser } from "./company-sign-in-browser";

// The sign-in service answers with a 303 from a GET-only route, so the browser always returns to the
// company sign-in listener by top-level navigation. A web page's fetch, image or post is refused.
describe("company sign-in listener", () => {
  function send(address: string, method: string, headers: OutgoingHttpHeaders) {
    const url = new URL(address);
    return new Promise<number>((resolve, reject) => {
      const outgoing = httpRequest(
        { host: url.hostname, port: url.port, method, path: `${url.pathname}${url.search}`, headers },
        (response) => {
          response.resume();
          response.on("end", () => resolve(response.statusCode ?? 0));
        },
      );
      outgoing.on("error", reject);
      outgoing.end();
    });
  }

  it("refuses a page's fetch or post and takes the browser's return", async () => {
    const answers: number[] = [];
    const browser: CompanySignInBrowser = {
      language: () => ({ locale: "en", translate: translateFor("en") }),
      open: async (address) => {
        answers.push(await send(address, "GET", { "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" }));
        answers.push(await send(address, "POST", {}));
        answers.push(
          await send(address, "GET", {
            "sec-fetch-site": "cross-site",
            "sec-fetch-mode": "navigate",
            "sec-fetch-dest": "document",
          }),
        );
      },
    };
    const cancel = Deferred.makeUnsafe<void>();
    const params = await Effect.runPromise(
      awaitCompanySignIn(browser, cancel, (returnTo, clientState) =>
        Effect.succeed(`${returnTo}?state=${encodeURIComponent(clientState)}&code=abc`),
      ),
    );
    expect(answers).toEqual([403, 405, 200]);
    expect(params.get("code")).toBe("abc");
  });
});
