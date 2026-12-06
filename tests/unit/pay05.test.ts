import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { WalletRepository } from "../../src/data/repository";
import { totals, type Command } from "../../src/domain/ledger";
import { notificationFeed } from "../../src/domain/notifications";
import { recurringOccurrences } from "../../src/domain/recurring";

function wallet() {
  const factory = new IDBFactory();
  const main = new WalletRepository("pay05",factory);
  let sequence = 0;
  const identity = main.snapshot().then(snapshot=>snapshot.walletId);
  async function execute(command: Command, repo = main) {
    const walletId = await identity;
    const key = await repo.prepare(command, walletId,"action-"+ ++sequence);
    return repo.confirm(key, walletId);
  }
  return {main,execute,newConnection:()=>new WalletRepository("pay05",factory)};
}

describe("release financial contracts",()=>{
  it("clamps the monthly anchor, restores it after clamping and yields all missed active dates",async()=>{
    const {main,execute} = wallet();
    const ruleId = await execute({kind:"create-recurring",terms:{recipient:"corner-books",amount:12_345,cadence:"monthly",firstDue:"2028-01-31"}});
    await execute({kind:"advance-day",day:"2028-03-31"});
    expect(recurringOccurrences(await main.snapshot(),0)).toMatchObject([
      {dueDate:"2028-01-31",status:"overdue"},{dueDate:"2028-02-29",status:"overdue"},{dueDate:"2028-03-31",status:"due"},
    ]);
    const receipt = await execute({kind:"execute-recurring",occurrenceId:ruleId+":2028-02-29"});
    expect((await main.snapshot()).transactions.find(tx=>tx.id===receipt)).toMatchObject({at:"2028-03-31T04:30:03.000Z",amount:12_345});
    await execute({kind:"advance-day",day:"2029-03-01"});
    expect(recurringOccurrences(await main.snapshot(),0)).toContainEqual(expect.objectContaining({dueDate:"2029-02-28",status:"overdue"}));
  });

  it("keeps due terms through editing and pause, resumes the anchor and closes unpaid occurrences",async()=>{
    const {main,execute} = wallet();
    const terms = {recipient:"lake-cafe",amount:5_000,cadence:"weekly",firstDue:"2026-12-05"} as const;
    const ruleId = await execute({kind:"create-recurring",terms});
    await execute({kind:"advance-day",day:"2026-12-12"});
    await execute({kind:"edit-recurring",ruleId,terms:{...terms,amount:7_000}});
    const receipt = await execute({kind:"execute-recurring",occurrenceId:ruleId+":2026-12-12"});
    await execute({kind:"change-recurring",ruleId,action:"pause"});
    await execute({kind:"advance-day",day:"2026-12-26"});
    await execute({kind:"change-recurring",ruleId,action:"resume"});
    expect(recurringOccurrences(await main.snapshot(),8)).toMatchObject([
      {dueDate:"2026-12-05",amount:5_000,status:"overdue"},
      {dueDate:"2026-12-12",amount:5_000,status:"paid",transactionId:receipt},
      {dueDate:"2027-01-02",amount:7_000,status:"upcoming"},
    ]);
    await execute({kind:"change-recurring",ruleId,action:"cancel"});
    expect(recurringOccurrences(await main.snapshot())).toMatchObject([{status:"cancelled"},{status:"paid"}]);
    await expect(execute({kind:"execute-recurring",occurrenceId:ruleId+":2026-12-05"})).rejects.toThrow("no longer eligible");
  });

  it("rejects early and unfunded execution, then returns one receipt across competing authorized writes",async()=>{
    const {main,execute,newConnection} = wallet();
    const ruleId = await execute({kind:"create-recurring",terms:{recipient:"lake-cafe",amount:610_000,cadence:"weekly",firstDue:"2026-12-06"}});
    const charge = {kind:"execute-recurring",occurrenceId:ruleId+":2026-12-06"} as const;
    await expect(execute(charge)).rejects.toThrow("no longer eligible");
    await execute({kind:"advance-day",day:"2026-12-06"});
    await expect(execute(charge)).rejects.toThrow("Insufficient available funds");
    expect(totals(await main.snapshot())).toMatchObject({available:600_000,personalExpenditure:0,grossOutflow:0,cashback:0});
    expect((await main.snapshot()).awards).toEqual([]);
    await execute({kind:"transfer",contactId:"02",rail:"simulated-incoming",amount:25_000});
    const second = newConnection();
    const results = await Promise.all([execute(charge),execute(charge,second)]);
    expect(results[0]).toBe(results[1]);
    const later = await newConnection().snapshot();
    expect(totals(later)).toMatchObject({available:15_000,personalExpenditure:610_000,grossOutflow:610_000,cashback:0});
    expect(later.transactions.filter(tx=>tx.kind==="recurring-payment")).toHaveLength(1);
    expect(notificationFeed(later).filter(item=>item.title==="Recurring payment completed")).toHaveLength(1);
    expect(notificationFeed(later).filter(item=>item.title==="Recurring payment due")).toHaveLength(1);
    await second.close();
  });

  it("keeps the cap, minimum and IST offer window, and merges reads across tabs without money movement",async()=>{
    const {main,execute,newConnection} = wallet();
    await execute({kind:"purchase",merchant:"lake-cafe",amount:9_999});
    expect((await main.snapshot()).awards).toEqual([]);
    const purchase = await execute({kind:"purchase",merchant:"lake-cafe",amount:110_001});
    await execute({kind:"advance-day",day:"2026-12-12"});
    await execute({kind:"purchase",merchant:"lake-cafe",amount:90_001});
    const before = await main.snapshot();
    expect(before.awards).toEqual([{id:"cafe-week-one",paymentId:purchase,amount:1_000}]);
    expect(totals(before)).toMatchObject({available:389_999,cashback:0});
    const peer = newConnection();
    const [a,b] = await Promise.all([execute({kind:"claim",awardId:"cafe-week-one"}),execute({kind:"claim",awardId:"cafe-week-one"},peer)]);
    expect(a).toBe(b);
    const claimed = await main.snapshot();
    expect(totals(claimed)).toMatchObject({available:390_999,cashback:1_000,personalExpenditure:210_001,grossOutflow:210_001});
    const feed = notificationFeed(claimed);
    expect(new Set(feed.map(event=>event.id)).size).toBe(feed.length);
    const walletId = claimed.walletId;
    const ids = feed.slice(0,2).map(item=>item.id);
    await Promise.all([main.updateNotifications(walletId,{ids:ids.slice(0,1)}),peer.updateNotifications(walletId,{ids:ids.slice(1),reminders:false})]);
    const replayed = await newConnection().snapshot();
    expect(replayed.readNotifications).toEqual(expect.arrayContaining(ids));
    expect(replayed.notificationReminders).toBe(false);
    expect(totals(replayed)).toEqual(totals(claimed));
  });
});
