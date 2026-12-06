import { describe, expect, test } from "vitest";
import { makeFixture } from "../../src/data/fixture";
import { movement } from "../../src/domain/ledger";
import {
  expenseCategory, offsetSpendingDay, spendingCategories, spendingDay,
  spendingEntries, spendingTotals, spendingTrend,
} from "../../src/domain/spending";

const cafeDate = "2026-12-05T18:29:00.000Z";
const peerDate = "2026-12-05T18:30:00.000Z";
const settleDate = "2026-12-08T04:30:00.000Z";

describe("committed spending attribution", () => {
  test("replaces a shared purchase with its personal allocation and excludes repayments, rewards and savings", () => {
    const snapshot=makeFixture();
    const purchase=movement("cafe1","purchase",90001,"Lake Café",cafeDate,"available","external");
    snapshot.transactions.push(
      purchase,
      movement("repayment1","reimbursement",30000,"Dev",settleDate,"external","available","cafe1"),
      movement("goal1","goal-contribution",20000,"Trip fund",settleDate,"available","trip-fund"),
      movement("cashback1","cashback",900,"Cashback",settleDate,"external","available"),
      movement("incoming1","transfer-in",10000,"Dev",settleDate,"external","available"),
      movement("outgoing1","transfer-out",17001,"Noor",settleDate,"available","external"),
    );
    expect(spendingTotals(snapshot)).toEqual({grossOutflow:107002,personalExpenditure:90001});
    snapshot.expenses.push({
      paymentId:"cafe1",groupId:"weekend-table",name:"Lunch",payer:"01",total:90001,at:cafeDate,category:"dining",
      shares:[{member:"01",amount:30001,settled:0},{member:"02",amount:30000,settled:30000},{member:"03",amount:30000,settled:0}],
    });
    expect(spendingTotals(snapshot)).toEqual({grossOutflow:107002,personalExpenditure:30001});
    expect(spendingEntries(snapshot).find(row=>row.id==="cafe1")).toMatchObject({
      transactionId:"cafe1",category:"dining",gross:90001,personal:30001,
      expense:{groupId:"weekend-table",paymentId:"cafe1",total:90001},
    });
    expect(spendingCategories(spendingEntries(snapshot),"gross")).toEqual([
      {category:"dining",amount:90001}, {category:"transfers",amount:17001},
    ]);
    expect(spendingCategories(spendingEntries(snapshot),"personal")).toEqual([{category:"dining",amount:30001}]);
  });

  test("attributes a peer-paid expense to the expense date and distinguishes later outflow", () => {
    const snapshot=makeFixture();
    snapshot.expenses.push({
      paymentId:"peer1",groupId:"weekend-table",name:"Shared pantry",payer:"02",total:36000,at:peerDate,category:"household",
      shares:[{member:"01",amount:12000,settled:12000},{member:"02",amount:12000,settled:0},{member:"03",amount:12000,settled:0}],
    });
    snapshot.transactions.push(movement("settle1","settlement-out",12000,"Dev",settleDate,"available","external","peer1"));
    expect(spendingTotals(snapshot)).toEqual({grossOutflow:12000,personalExpenditure:12000});
    expect(spendingTotals(snapshot,{from:"2026-12-06",to:"2026-12-06"})).toEqual({grossOutflow:0,personalExpenditure:12000});
    expect(spendingTotals(snapshot,{from:"2026-12-08",to:"2026-12-08"})).toEqual({grossOutflow:12000,personalExpenditure:0});
    expect(spendingCategories(spendingEntries(snapshot),"gross")).toEqual([{category:"household",amount:12000}]);
  });

  test("groups only observed amounts by day or month and includes range endpoints in IST", () => {
    const snapshot=makeFixture();
    snapshot.transactions.push(
      movement("cafe1","purchase",12001,"Lake Café",cafeDate,"available","external"),
      movement("book1","purchase",3000,"Corner Books",peerDate,"available","external"),
    );
    expect(spendingDay(cafeDate)).toBe("2026-12-05");
    expect(spendingDay(peerDate)).toBe("2026-12-06");
    expect(offsetSpendingDay("2027-01-01",-1)).toBe("2026-12-31");
    expect(spendingTotals(snapshot,{to:"2026-12-05"}).personalExpenditure).toBe(12001);
    expect(spendingTotals(snapshot,{from:"2026-12-06"}).personalExpenditure).toBe(3000);
    expect(spendingTrend(spendingEntries(snapshot),"personal")).toEqual([
      {period:"2026-12-05",amount:12001},{period:"2026-12-06",amount:3000},
    ]);
    snapshot.transactions.push(movement("cafe0","purchase",300,"Lake Café","2026-10-31T16:00:00.000Z","available","external"));
    expect(spendingTrend(spendingEntries(snapshot),"gross")).toEqual([
      {period:"2026-10",amount:300},{period:"2026-12",amount:15001},
    ]);
    expect(spendingEntries(snapshot,{from:"2027-01-01"})).toEqual([]);
    expect(expenseCategory(snapshot.transactions.find(tx=>tx.id==="book1")!)).toBe("shopping");
  });
});
