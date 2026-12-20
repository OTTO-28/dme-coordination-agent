/** The guard on LLM-worded patient messages. */
import { describe, expect, it } from "vitest";
import { checkWording } from "@/core/rules/wording";

const template =
  "Eleanor, Northside CarePlus will deliver your wheelchair on Friday, 8 January. Your share is 20% of each monthly rental: $7.09 a month for 3 months, then $5.32 a month for 10 months ($74.42 in all).";
const keep = ["Eleanor", "Northside CarePlus", "Friday, 8 January"];

describe("checkWording", () => {
  it("accepts a rewording that keeps every figure, date and name", () => {
    const ok =
      "Hi Eleanor. Good news: Northside CarePlus will bring your wheelchair on Friday, 8 January. You pay 20% of the monthly rental. That is $7.09 a month for 3 months, then $5.32 a month for 10 months, $74.42 in all.";
    expect(checkWording(template, ok, keep, 400)).toEqual({ ok: true, problems: [] });
  });

  it("rejects a dropped or changed figure", () => {
    const r = checkWording(template, template.replace("$5.32", "$5.30"), keep, 400);
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual(expect.arrayContaining(["dropped $5.32", "added $5.30"]));
  });

  it("rejects a number the model added", () => {
    const r = checkWording(template, `${template} Call us within 24 hours.`, keep, 400);
    expect(r.problems).toContain("added 24");
  });

  it("rejects a dropped name or date, an empty answer, and an overlong one", () => {
    expect(checkWording(template, template.replace("Friday, 8 January", "Friday"), keep, 400).problems).toContain('dropped "Friday, 8 January"');
    expect(checkWording(template, "", keep, 400).ok).toBe(false);
    expect(checkWording(template, template, keep, 50).problems[0]).toMatch(/too long/);
  });
});
