/** Liveness plus which database the server is on. Used after a deploy. */
import { getHandle } from "@/engine/db.runtime";
import { getEngine } from "@/server/engine";
import { DEMO_CASE_ID } from "@/sim/fixtures";

export async function GET() {
  const { kind } = await getHandle();
  const engine = await getEngine();
  const status = await engine
    .loadState(DEMO_CASE_ID)
    .then((s) => s.status)
    .catch(() => "no case yet");
  return Response.json({ ok: true, database: kind, case: status });
}
