import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { HttpError, invalidRequestText, MAX_PAGE, ROW_PAGE } from "@murmur/shared";
import { ZodError, type ZodType } from "zod";
import { createLogger, errorMessage } from "./log";

const log = createLogger("http");

export { HttpError };

/**
 * Services created at boot live in Next's instrumentation bundle, which has its own copy
 * of this module, so `instanceof` fails across bundles. Match by shape instead.
 */
export function isHttpError(err: unknown): err is HttpError {
  return err instanceof Error && err.name === "HttpError" && typeof (err as HttpError).status === "number";
}

/** Rejects un-awaited promises at compile time; they would serialise as `{}`. */
type NotPromise<T> = T extends PromiseLike<unknown> ? never : T;

export function json<T>(data: NotPromise<T>, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

/**
 * JSON with a weak ETag. Clients that already hold the same data get an empty
 * 304, which keeps library refreshes cheap on slow connections. Next compresses the body
 * (route handlers too, since 16.4.6), so it isn't gzipped here, which would gzip it twice.
 */
export function jsonWithEtag<T>(req: Request, data: NotPromise<T>): Response {
  const body = JSON.stringify(data);
  const etag = `W/"${crypto.createHash("sha1").update(body).digest("base64url").slice(0, 22)}"`;
  const headers = { ETag: etag, "Cache-Control": "private, no-cache" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(body, { headers: { ...headers, "Content-Type": "application/json" } });
}

export async function readJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "Request body must be JSON.");
  }
  return schema.parse(raw);
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wraps a route handler so errors always come back as `{ error }` JSON with the right status. */
export function route<C>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (isHttpError(err)) return json({ error: err.message }, { status: err.status, headers: err.headers });
      if (err instanceof ZodError) return json({ error: invalidRequestText(err) }, { status: 400 });
      // A cast link carries its token in the path; it stays out of the log.
      const url = req.url.replace(/\/api\/cast\/[^/]+/, "/api/cast/…");
      log.error("unhandled error", { method: req.method, url, error: errorMessage(err) });
      return json({ error: "Something went wrong on the server." }, { status: 500 });
    }
  };
}

/**
 * What page a list call asks for, or null when it doesn't page (no `cursor`), as apps from before
 * paging don't. An empty cursor is the first page.
 */
export function pageParams(url: URL, fallback = ROW_PAGE): { cursor: string; limit: number } | null {
  const cursor = url.searchParams.get("cursor");
  if (cursor === null) return null;
  const limit = Number(url.searchParams.get("limit") ?? fallback);
  if (!Number.isInteger(limit) || limit < 1) throw new HttpError(400, "limit has to be a whole number above 0.");
  return { cursor: cursor.slice(0, 500), limit: Math.min(limit, MAX_PAGE) };
}

/** Longest text a search box may send. */
const MAX_QUERY_CHARS = 200;

/** A search box's text from the URL, or undefined when it's missing; refuses one past MAX_QUERY_CHARS. */
export function queryText(url: URL, name: string): string | undefined {
  const value = url.searchParams.get(name) ?? undefined;
  if (value !== undefined && value.length > MAX_QUERY_CHARS) throw new HttpError(400, "That search is too long.");
  return value;
}
