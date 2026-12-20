/**
 * An optional passcode in front of the whole app, for the deployed demo.
 *
 * The page's buttons place real voice calls and model requests on the owner's
 * accounts, and call recordings include the voices of the people who answered.
 * With DEMO_PASSCODE set, every request must carry it (HTTP Basic: any user
 * name, the passcode as password; the browser asks once). Without it the app
 * is open, which is what local development wants.
 *
 * This is a shared secret for a demo, not user accounts. The write-up's cut
 * list says what real access control would be.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

export function passcodeOk(header: string | null, passcode: string): boolean {
  if (!header?.startsWith("Basic ")) return false;
  let given: string;
  try {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    given = decoded.slice(decoded.indexOf(":") + 1);
  } catch {
    return false;
  }
  const a = Buffer.from(given);
  const b = Buffer.from(passcode);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function proxy(request: NextRequest) {
  const passcode = process.env.DEMO_PASSCODE?.trim();
  if (!passcode || passcodeOk(request.headers.get("authorization"), passcode)) return NextResponse.next();
  return new NextResponse("Passcode required.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="DME coordination agent demo"' } });
}

export const config = {
  // Everything except static assets and Vapi's webhook, which proves itself with its own secret header.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/vapi/webhook).*)"],
};
