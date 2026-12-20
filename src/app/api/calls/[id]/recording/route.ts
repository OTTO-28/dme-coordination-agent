/**
 * Plays a call recording. Vapi keeps recordings in private (HIPAA) storage;
 * we keep only the Vapi call id and fetch a fresh short-lived link with the
 * private key each time, so no recording URL is ever stored or made public.
 */
import { eq } from "drizzle-orm";
import { getDb } from "@/engine/db.runtime";
import { calls } from "@/engine/schema";
import { vapiSetup } from "@/server/engine";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const [call] = await (await getDb()).select({ recordingUrl: calls.recordingUrl }).from(calls).where(eq(calls.id, id));
  const vapiId = call?.recordingUrl?.startsWith("vapi:") ? call.recordingUrl.slice(5) : null;
  const vapi = vapiSetup();
  if (!vapiId || !vapi) return new Response("No recording", { status: 404 });
  const vc = await vapi.api.getCall(vapiId);
  const url = vc.artifact?.presignedMonoUrl;
  if (!url) return new Response("Recording not ready", { status: 404 });
  return Response.redirect(url, 302);
}
