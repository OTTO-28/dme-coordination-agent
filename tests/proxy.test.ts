/** The demo's passcode gate. */
import { describe, expect, it } from "vitest";
import { passcodeOk } from "@/proxy";

const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;

describe("passcode gate", () => {
  it("accepts the passcode with any user name, and nothing else", () => {
    expect(passcodeOk(basic("demo", "open sesame"), "open sesame")).toBe(true);
    expect(passcodeOk(basic("", "open sesame"), "open sesame")).toBe(true);
    expect(passcodeOk(basic("demo", "open sesam"), "open sesame")).toBe(false);
    expect(passcodeOk(basic("open sesame", ""), "open sesame")).toBe(false);
    expect(passcodeOk("Bearer open sesame", "open sesame")).toBe(false);
    expect(passcodeOk(null, "open sesame")).toBe(false);
  });
});
