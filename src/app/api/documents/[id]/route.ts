/** Serves a faxed page as the PDF the reader saw. */
import { eq } from "drizzle-orm";
import { getDb } from "@/engine/db.runtime";
import { documents } from "@/engine/schema";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const [doc] = await (await getDb()).select().from(documents).where(eq(documents.id, id));
  const pdf = (doc?.content as { pdfBase64?: string } | undefined)?.pdfBase64;
  if (!pdf) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(pdf, "base64"), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${id}.pdf"` },
  });
}
