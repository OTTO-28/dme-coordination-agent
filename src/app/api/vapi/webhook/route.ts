/**
 * Vapi's end-of-call report, when the app is deployed with a public URL.
 *
 * The request is only a nudge: after checking the shared secret we do not
 * trust its body, but read the finished call from Vapi with the private key
 * (the same path the page's polling uses). Duplicate deliveries are harmless.
 */
import { timingSafeEqual } from "node:crypto";
import { syncCalls } from "@/server/calls";
import { getEngine } from "@/server/engine";

export const maxDuration = 60;

function authorised(header: string | null): boolean {
  const secret = process.env.VAPI_WEBHOOK_SECRET?.trim();
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!authorised(request.headers.get("x-dme-secret"))) return new Response("Unauthorized", { status: 401 });
  const body = (await request.json().catch(() => null)) as { message?: { type?: string } } | null;
  if (body?.message?.type !== "end-of-call-report") return Response.json({ ok: true, ignored: true });
  const completed = await syncCalls(await getEngine());
  return Response.json({ ok: true, completed });
}
