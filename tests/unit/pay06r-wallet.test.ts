import { IDBFactory } from "fake-indexeddb";
import { expect,it } from "vitest";
import { WalletRepository } from "../../src/data/repository";
import { notificationFeed } from "../../src/domain/notifications";
import { totals,type Command } from "../../src/domain/ledger";

const fixtureCommands: Command[] = [
  {kind:"purchase",merchant:"lake-cafe",amount:90001},
  {kind:"transfer",contactId:"02",rail:"simulated-incoming",amount:30000},
  {kind:"settle-request",requestId:"request"},
  {kind:"peer-expense",groupId:"weekend-table",name:"Dinner",payer:"02",amount:90001,category:"dining",members:["01","02","03"]},
  {kind:"split",groupId:"weekend-table",paymentId:"payment"},
  {kind:"settle-expense",paymentId:"payment",member:"02",amount:30000,expectedSettled:0},
  {kind:"execute-recurring",occurrenceId:"rule:2026-12-05"},
  {kind:"claim",awardId:"cafe-week-one"},
  {kind:"contribute",goalId:"trip-fund",amount:12345},
  {kind:"withdraw",goalId:"trip-fund",amount:12345},
  {kind:"close-goal",goalId:"trip-fund",release:true,expectedBalance:100000},
];

for (const mode of ["reset","loadSharedLunch"] as const) {
  it("rejects old prepared and unprepared authorizations after "+mode,async()=>{
    const factory=new IDBFactory();
    const a=new WalletRepository("pay06r",factory);
    const b=new WalletRepository("pay06r",factory);
    const old=await a.snapshot();
    for (const [index,command] of fixtureCommands.entries()) await a.prepare(command,old.walletId,"old-"+index);
    await b[mode](old.walletId);
    const current=await b.snapshot();
    expect(current.walletId).not.toBe(old.walletId);
    for (const [index,command] of fixtureCommands.entries()) {
      await expect(a.confirm("old-"+index,old.walletId)).rejects.toThrow("wallet was reset or replaced");
      await expect(a.prepare(command,old.walletId,"late-"+index)).rejects.toThrow("wallet was reset or replaced");
    }
    await a.close();
    await b.close();
    const restarted=new WalletRepository("pay06r",factory);
    const persisted=await restarted.snapshot();
    expect(persisted).toEqual(current);
    expect(notificationFeed(persisted)).toEqual(notificationFeed(current));
    expect(totals(persisted)).toMatchObject(mode==="reset" ? {available:600000,saved:100000}
      : {available:519999,saved:120000,personalExpenditure:30001,receivables:30000});
    const fresh=await restarted.prepare({kind:"contribute",goalId:"trip-fund",amount:12345},persisted.walletId);
    const result=await restarted.confirm(fresh,persisted.walletId);
    expect(await restarted.confirm(fresh,persisted.walletId)).toBe(result);
    expect(totals(await restarted.snapshot()).saved).toBe(totals(persisted).saved+12345);
  });
}

it("initialization does not reuse the identity of a previous wallet with the same generation number",async()=>{
  const first=await new WalletRepository("pay06r",new IDBFactory()).snapshot();
  const repo=new WalletRepository("pay06r",new IDBFactory());
  const second=await repo.snapshot();
  expect(second.generation).toBe(first.generation);
  expect(second.walletId).not.toBe(first.walletId);
  await expect(repo.prepare({kind:"withdraw",goalId:"trip-fund",amount:1},first.walletId)).rejects.toThrow("wallet was reset or replaced");
});

it("requires new consent after a same-wallet change to reviewed goal balances",async()=>{
  const repo=new WalletRepository("pay06r",new IDBFactory());
  const {walletId}=await repo.snapshot();
  const input={kind:"withdraw",goalId:"trip-fund",amount:10001,review:{available:600000,allocated:100000,target:500000}} as const;
  const old=await repo.prepare(input,walletId);
  const payment=await repo.prepare({kind:"purchase",merchant:"lake-cafe",amount:100},walletId);
  await repo.confirm(payment,walletId);
  await expect(repo.confirm(old,walletId)).rejects.toThrow("Open a fresh review");
  expect(totals(await repo.snapshot())).toMatchObject({available:599900,saved:100000});
});
