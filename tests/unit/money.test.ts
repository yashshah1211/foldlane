import { describe, expect, it } from "vitest";
import { addPaise, allocateEqually, parseRupees } from "../../src/domain/money";
import { applyCommand } from "../../src/domain/ledger";
import { makeFixture, SCENARIO_START } from "../../src/data/fixture";

describe("paise and deterministic allocation", () => {
  it.each([["0.01", 1], ["8", 800], ["8.1", 810], ["900.01", 90001], ["100000.00", 10000000]])(
    "parses %s exactly", (text, expected) => expect(parseRupees(String(text))).toBe(expected));
  it.each(["0", "-1", "1.001", "1e2", "1,000", "", "NaN", "Infinity", "+1", "100000.01"])(
    "rejects invalid amount %s", text => expect(() => parseRupees(text)).toThrow());
  it("rejects unsafe accumulation", () => {
    expect(() => addPaise(Number.MAX_SAFE_INTEGER, 1)).toThrow();
  });
  it("allocates even a single paise and rejects duplicate members", () => {
    expect(allocateEqually(1, ["03", "01", "02"]).map(s => s.amount)).toEqual([1, 0, 0]);
    expect(() => allocateEqually(1, ["02", "02"])).toThrow();
  });
  it("conserves every paise independent of input order", () => {
    for (const amount of [1, 99, 100, 101, 90001, 10000000]) {
      for (let count = 1; count <= 12; count++) {
        const members = Array.from({ length: count }, (_, i) => String(i).padStart(2, "0"));
        const shares = allocateEqually(amount, members);
        expect(shares).toEqual(allocateEqually(amount, members.reverse()));
        const amounts = shares.map(s => s.amount);
        expect(amounts.reduce((sum, n) => sum + n, 0)).toBe(amount);
        expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1);
      }
    }
  });
  it("checks qualifying merchant, amount, offer window and cap", () => {
    const pay = (amount: number, merchant: "lake-cafe" | "corner-books", at = SCENARIO_START) => {
      const state = makeFixture();
      applyCommand(state, { kind: "purchase", amount, merchant }, "p", at);
      return state.awards;
    };
    expect(pay(9999, "lake-cafe")).toEqual([]);
    expect(pay(10000, "corner-books")).toEqual([]);
    expect(pay(10000, "lake-cafe", "2026-12-12T04:30:00.000Z")).toEqual([]);
    expect(pay(10000, "lake-cafe", "2026-12-04T18:29:59.000Z")).toEqual([]);
    expect(pay(10000, "lake-cafe", "2026-12-04T18:30:00.000Z")[0]?.amount).toBe(100);
    expect(pay(125000, "lake-cafe")[0]?.amount).toBe(1000);
  });
});
