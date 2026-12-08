import { createServer, type IncomingHttpHeaders, type IncomingMessage, type Server } from "node:http";
import type { Socket } from "node:net";
import type { AppTextKey } from "@openbot/i18n";
import { createOpenBotLogger } from "@openbot/logging";
import type { LanguageService } from "./language-service";
import { listenLoopback, listenLoopbackExact } from "./listen-loopback";

const logger = createOpenBotLogger("loopback-callback-server");

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost"]);

export interface CallbackAnswer {
  status: number;
  message: Extract<AppTextKey, `error.mcp.redirect${string}`>;
}

export interface LoopbackCallbackServer {
  readonly port: number;
  close: () => Promise<void>;
}

export interface LoopbackCallbackServerOptions {
  paths: readonly string[];
  receive: (url: URL) => CallbackAnswer | Promise<CallbackAnswer>;
  language: Pick<LanguageService, "locale" | "translate">;
  port: { exact: number } | { preferred?: number | undefined };
  noPort: () => Error;
  /**
   * Accept only what a sign-in redirect is: a browser's top-level GET of the callback page. POST and
   * HEAD are refused, and so is anything a web page asks for in the background (a fetch, an image, a
   * frame) or sends with another site's Origin. The caller's state check still decides the rest.
   */
  navigationOnly?: boolean;
}

export async function startLoopbackCallbackServer(
  options: LoopbackCallbackServerOptions,
): Promise<LoopbackCallbackServer> {
  const sockets = new Set<Socket>();
  const answering = new Set<Socket>();
  const reading = new Set<Socket>();
  let closing = false;
  const server: Server = createServer((request, response) => {
    const socket = request.socket;
    answering.add(socket);
    response.on("close", () => {
      answering.delete(socket);
      if (closing) socket.destroy();
    });
    const send = (answer: CallbackAnswer) =>
      response
        .writeHead(answer.status, {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
        })
        .end(callbackPage(options.language.locale, options.language.translate(answer.message)));
    const answer = (result: CallbackAnswer | Promise<CallbackAnswer>) => {
      if (!(result instanceof Promise)) return send(result);
      reading.add(socket);
      void result
        .catch((): CallbackAnswer => ({ status: 500, message: "error.mcp.redirectNotSaved" }))
        .then((settled) => {
          reading.delete(socket);
          if (!socket.destroyed) send(settled);
        });
    };
    const checked = checkCallbackRequest(request.method, request.url, request.headers, options);
    if (!(checked instanceof URL)) return send(checked);
    if (request.method !== "POST") return answer(options.receive(checked));
    reading.add(socket);
    void readFormBody(request).then((form) => {
      reading.delete(socket);
      if (form === null) {
        logger.warn("A sign-in callback was posted with a body that OpenBot cannot read.", {
          contentType: request.headers["content-type"] ?? null,
        });
        return send({ status: 400, message: "error.mcp.redirectNotSignIn" });
      }
      for (const [name, value] of new URLSearchParams(form)) checked.searchParams.set(name, value);
      answer(options.receive(checked));
    });
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  const port =
    "exact" in options.port
      ? await listenLoopbackExact(server, options.noPort, options.port.exact)
      : await listenLoopback(server, options.noPort, options.port.preferred);
  return {
    port,
    close: async () => {
      closing = true;
      for (const socket of sockets) if (!answering.has(socket) || reading.has(socket)) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function checkCallbackRequest(
  method: string | undefined,
  target: string | undefined,
  headers: IncomingHttpHeaders,
  { paths, navigationOnly = false }: Pick<LoopbackCallbackServerOptions, "paths" | "navigationOnly">,
): URL | CallbackAnswer {
  if (!isLoopbackHost(headers.host)) return { status: 403, message: "error.mcp.redirectByName" };
  const methods = navigationOnly ? ["GET"] : ["GET", "HEAD", "POST"];
  if (method === undefined || !methods.includes(method)) {
    return { status: 405, message: "error.mcp.redirectNotSignIn" };
  }
  if (navigationOnly && !isTopLevelNavigation(headers)) {
    logger.warn("A web page tried to reach a sign-in callback in the background, so OpenBot refused it.", {
      site: headerValue(headers["sec-fetch-site"]) ?? null,
      mode: headerValue(headers["sec-fetch-mode"]) ?? null,
      dest: headerValue(headers["sec-fetch-dest"]) ?? null,
      crossOrigin: headers.origin !== undefined,
    });
    return { status: 403, message: "error.mcp.redirectNotSignIn" };
  }
  let url: URL;
  try {
    url = new URL(target ?? "/", "http://127.0.0.1");
  } catch {
    return { status: 404, message: "error.mcp.redirectNotSignIn" };
  }
  if (!paths.includes(url.pathname)) return { status: 404, message: "error.mcp.redirectNotSignIn" };
  return url;
}

const FORM_BODY_LIMIT = 16 * 1024;

function readFormBody(request: IncomingMessage): Promise<string | null> {
  const type = request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/x-www-form-urlencoded") {
    request.resume();
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= FORM_BODY_LIMIT) chunks.push(chunk);
      else resolve(null);
    });
    request.on("end", () => resolve(size <= FORM_BODY_LIMIT ? Buffer.concat(chunks).toString("utf8") : null));
    request.on("error", () => resolve(null));
    request.on("close", () => resolve(null));
  });
}

// A sign-in redirect from the provider's page is a cross-site top-level navigation, so Sec-Fetch-Site
// alone cannot tell it from an attack. Sec-Fetch-Mode and Sec-Fetch-Dest can: browsers that send Fetch
// Metadata mark a redirect "navigate" / "document", and a page's fetch, image or frame otherwise. A GET
// navigation carries no Origin, so an Origin from anywhere but this machine means a page's own request.
// Requests with no Fetch Metadata at all (an older browser, or a pasted address) are left to the
// caller's state check, as before.
function isTopLevelNavigation(headers: IncomingHttpHeaders): boolean {
  const mode = headerValue(headers["sec-fetch-mode"]);
  const dest = headerValue(headers["sec-fetch-dest"]);
  if (mode !== undefined && mode !== "navigate") return false;
  if (dest !== undefined && dest !== "document") return false;
  const origin = headerValue(headers.origin);
  return origin === undefined || isLoopbackOrigin(origin);
}

function headerValue(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return first?.trim().toLowerCase();
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  try {
    return LOOPBACK_HOSTS.has(new URL(`http://${host}`).hostname);
  } catch {
    return false;
  }
}

function callbackPage(locale: string, message: string): string {
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>OpenBot</title></head><body style="font-family:system-ui;padding:2rem"><p>${message}</p></body></html>`;
}
