/**
 * A short-lived Vapi token for one browser call.
 *
 * The browser never sees a long-lived key. The server signs a public JWT
 * (HS256, private key as the secret, per https://docs.vapi.ai/customization/jwt-authentication)
 * that expires in 15 minutes and may only start calls to our coordinator
 * assistant. With that restriction Vapi accepts only `variableValues` as
 * overrides, so a page cannot rewrite the assistant's prompt either.
 */
import { createHmac } from "node:crypto";

const b64url = (data: string | Buffer) => Buffer.from(data).toString("base64url");

export function signJwt(payload: Record<string, unknown>, secret: string): string {
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

export function browserCallToken(input: { privateKey: string; orgId: string; assistantId: string; nowSeconds: number; ttlSeconds?: number }) {
  return signJwt(
    {
      orgId: input.orgId,
      exp: input.nowSeconds + (input.ttlSeconds ?? 15 * 60),
      token: { tag: "public", name: "dme-browser-call", restrictions: { allowedAssistantIds: [input.assistantId] } },
    },
    input.privateKey,
  );
}
