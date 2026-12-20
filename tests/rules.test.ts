import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { estimateCost } from "@/core/rules/cost";
import { validateOrder } from "@/core/rules/order";
import { judgeSupplier } from "@/core/rules/suppliers";
import { addBusinessHours, endOfBusinessDay, nextBusinessMoment } from "@/core/time";
import { DIRECTORY, ELEANOR } from "@/sim/fixtures";

describe("supplier directory", () => {
  it("matches data/suppliers.csv exactly", () => {
    const rows = readFileSync("data/suppliers.csv", "utf8").trim().split("\n").slice(1);
    expect(DIRECTORY.map((d) => `${d.name},${d.phone},"${d.address}"`)).toEqual(rows);
  });
});

describe("supplier qualification", () => {
  const yes = { acceptingNewMedicare: "yes", stocksK0001: "yes", servesPatientZip: "yes", acceptsAssignment: "yes", deliveryBusinessDays: 2 } as const;
  it("needs four explicit yeses and a delivery time", () => {
    expect(judgeSupplier(yes)).toEqual({ status: "qualified" });
    expect(judgeSupplier({ ...yes, acceptsAssignment: "unknown" })).toEqual({ status: "incomplete", missing: ["acceptsAssignment"] });
  });
  it("rejects a substitute billing code even when everything else is yes", () => {
    expect(judgeSupplier({ ...yes, offeredHcpcs: "k0003" }).status).toBe("disqualified");
  });
});

describe("order validation", () => {
  const ok = { beneficiaryName: "Eleanor Martinez", mbi: null, orderDate: "2027-01-06", itemDescription: "Standard manual wheelchair", hcpcs: "K0001", quantity: 1, practitionerName: "Dr. Sarah Chen", practitionerNpi: null, signature: "handwritten", signatureDate: "2027-01-06" } as const;
  it("passes a complete order", () => expect(validateOrder(ok, ELEANOR)).toEqual([]));
  it("accepts an electronic signature and a middle initial", () =>
    expect(validateOrder({ ...ok, signature: "electronic", beneficiaryName: "MARTINEZ, ELEANOR R." }, ELEANOR)).toEqual([]));
  it("catches each defect", () => {
    expect(validateOrder({ ...ok, hcpcs: "K0003" }, ELEANOR)).toEqual(["wrong_hcpcs"]);
    expect(validateOrder({ ...ok, hcpcs: null, itemDescription: "Power wheelchair" }, ELEANOR)).toEqual(["description_mismatch"]);
    expect(validateOrder({ ...ok, signature: "stamp" }, ELEANOR)).toEqual(["stamped_signature"]);
    expect(validateOrder({ ...ok, signature: "none", orderDate: null }, ELEANOR)).toEqual(["missing_order_date", "missing_signature"]);
    expect(validateOrder({ ...ok, beneficiaryName: "Elena Martin" }, ELEANOR)).toEqual(["beneficiary_mismatch"]);
  });
});

describe("patient cost", () => {
  it("matches the Medicare fee schedule arithmetic for 2027", () => {
    const c = estimateCost(2027, "unknown");
    expect([c.approvedMonths1to3, c.approvedMonths4to13, c.approvedTotal]).toEqual([35.44, 26.58, 372.12]);
    expect([c.shareMonths1to3, c.shareMonths4to13, c.shareTotal]).toEqual([7.09, 5.32, 74.42]);
    expect(c.worstCaseTotal).toBe(308.02);
  });
});

describe("business hours (Chicago)", () => {
  it("moves a Saturday to Monday 9am and skips New Year's Day", () => {
    expect(nextBusinessMoment("2027-01-09T18:00:00.000Z")).toBe("2027-01-11T15:00:00.000Z");
    expect(nextBusinessMoment("2026-12-31T23:30:00.000Z")).toBe("2027-01-04T15:00:00.000Z");
  });
  it("counts only open hours", () => {
    expect(addBusinessHours("2027-01-04T22:00:00.000Z", 3)).toBe("2027-01-05T17:00:00.000Z");
    expect(endOfBusinessDay("2027-01-04T15:00:00.000Z", 2)).toBe("2027-01-06T23:00:00.000Z");
  });
});
