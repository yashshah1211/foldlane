import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WalletRepository } from "../../src/data/repository";
import { applyCommand, expireRequests, totals, type Command } from "../../src/domain/ledger";
import { resolveRecipient } from "../../src/domain/demo";
import { makeFixture, SCENARIO_START } from "../../src/data/fixture";

let factory: IDBFactory;
let repo: WalletRepository;
let walletId: string;
const name = "foldlane-test";
const purchase = (amount = 90001): Command => ({ kind: "purchase", amount, merchant: "lake-cafe" });

async function execute(command: Command, key: string) {
  await repo.prepare(command, walletId, key);
  return repo.confirm(key, walletId);
}

async function editDocument(change: (value: Record<string, unknown>) => void) {
  const request = factory.open(name, 1);
  await new Promise<void>((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("wallet", "readwrite");
      const store = tx.objectStore("wallet");
      const get = store.get("ledger");
      get.onsuccess = () => { change(get.result); store.put(get.result, "ledger"); };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

beforeEach(async () => {
  factory = new IDBFactory();
  repo = new WalletRepository(name, factory);
  walletId = (await repo.snapshot()).walletId;
});

describe("local financial foundation", () => {
  it("reconciles the approved example across payment, shares, reserve and claim", async () => {
    expect(totals(await repo.snapshot())).toMatchObject({ available: 600000, saved: 100000, wallet: 700000 });
    const paymentId = await execute(purchase(), "cafe");
    expect(totals(await repo.snapshot())).toMatchObject({ available: 509999, personalExpenditure: 90001, grossOutflow: 90001, cashback: 0 });
    await execute({ kind: "split", groupId: "weekend-table", paymentId }, "split");
    expect((await repo.snapshot()).expenses[0]?.shares.map(s => s.amount)).toEqual([30001, 30000, 30000]);
    expect(totals(await repo.snapshot())).toMatchObject({ available: 509999, personalExpenditure: 30001, receivables: 60000 });
    await execute({ kind: "reimburse", paymentId, member: "02", amount: 12500 }, "partial");
    expect(totals(await repo.snapshot())).toMatchObject({ receivables: 47500, income: 0, personalExpenditure: 30001 });
    await execute({ kind: "reimburse", paymentId, member: "02", amount: 17500 }, "remaining");
    await expect(execute({ kind: "reimburse", paymentId, member: "02", amount: 1 }, "too-much")).rejects.toThrow("outstanding");
    await execute({ kind: "contribute", goalId: "trip-fund", amount: 20000 }, "save");
    expect(totals(await repo.snapshot())).toMatchObject({ available: 519999, saved: 120000, wallet: 639999, grossOutflow: 90001 });
    await execute({ kind: "claim", awardId: "cafe-week-one" }, "claim");
    const end = await repo.snapshot();
    expect(totals(end)).toEqual({
      available: 520899, saved: 120000, wallet: 640899, personalExpenditure: 30001,
      grossOutflow: 90001, reimbursements: 30000, receivables: 30000, income: 0, cashback: 900,
    });
    expect(end.transactions.find(tx => tx.id === paymentId)).toMatchObject({ amount: 90001, party: "Lake Café", status: "completed" });
    for (const tx of end.transactions) expect(tx.postings.reduce((sum, p) => sum + p.delta, 0)).toBe(0);
    await repo.close();
    expect(await new WalletRepository(name, factory).snapshot()).toEqual(end);
  });

  it("migrates v6 once and preserves the demo date, notification metadata and committed records",async()=>{
    const paid=await execute(purchase(),"v6-cafe");
    await execute({kind:"advance-day",day:"2026-12-08"},"v6-calendar");
    await repo.updateNotifications(walletId,{ids:["payment-sent:"+paid],reminders:false});
    const prior=await repo.snapshot();
    await editDocument(doc=>{doc.version=6;delete doc.walletId;});
    const peer=new WalletRepository(name,factory);
    const [first,second]=await Promise.all([repo.snapshot(),peer.snapshot()]);
    expect(first.walletId).not.toBe(prior.walletId);
    expect(first).toEqual({...prior,walletId:first.walletId});
    expect(second).toEqual(first);
    await expect(repo.prepare(purchase(),prior.walletId)).rejects.toThrow("wallet was reset or replaced");
    await peer.close();
  });

  it("permits an intentional repeat, binds idempotency keys and issues one award per offer", async () => {
    const a = await execute(purchase(), "a");
    expect(await repo.prepare(purchase(), walletId, "a")).toBe("a");
    expect(await repo.confirm("a", walletId)).toBe(a);
    await expect(repo.prepare(purchase(5000), walletId, "a")).rejects.toThrow("another operation");
    await execute(purchase(), "b");
    expect((await repo.snapshot()).awards).toHaveLength(1);
    const first = await execute({ kind: "claim", awardId: "cafe-week-one" }, "c");
    expect(await execute({ kind: "claim", awardId: "cafe-week-one" }, "d")).toBe(first);
    expect((await repo.snapshot()).transactions.filter(tx => tx.kind === "cashback")).toHaveLength(1);
  });

  it("serializes competing connections and prevents overspending", async () => {
    await execute(purchase(590000), "setup");
    const other = new WalletRepository(name, factory);
    await Promise.all([repo.prepare(purchase(8000), walletId, "x"), other.prepare(purchase(8000), walletId, "y")]);
    const results = await Promise.allSettled([repo.confirm("x", walletId), other.confirm("y", walletId)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(totals(await other.snapshot()).available).toBe(2000);
    expect((await repo.snapshot()).intents.filter(i => i.status === "failed")).toHaveLength(1);
    await other.close();
  });

  it("resumes simultaneous confirmations with one reference and exact-balance debit", async () => {
    const other = new WalletRepository(name, factory);
    await repo.prepare(purchase(600000), walletId, "all");
    const results = await Promise.all([repo.confirm("all", walletId), other.confirm("all", walletId)]);
    expect(new Set(results).size).toBe(1);
    expect(totals(await other.snapshot()).available).toBe(0);
    expect((await other.snapshot()).transactions.filter(t => t.kind === "purchase")).toHaveLength(1);
    await other.close();
  });

  it("prevents parallel settlement of the same remaining share and duplicate split", async () => {
    const paymentId = await execute(purchase(), "group-purchase");
    const split: Command = { kind: "split", paymentId, groupId: "weekend-table" };
    await execute(split, "split-1");
    await expect(execute(split, "split-2")).rejects.toThrow("already split");
    const other = new WalletRepository(name, factory);
    const repay: Command = { kind: "reimburse", paymentId, amount: 30000, member: "03" };
    await Promise.all([repo.prepare(repay, walletId, "r1"), other.prepare(repay, walletId, "r2")]);
    const results = await Promise.allSettled([repo.confirm("r1", walletId), other.confirm("r2", walletId)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(totals(await repo.snapshot())).toMatchObject({ available: 539999, receivables: 30000 });
    await other.close();
  });

  it("returns snapshotted receipt metadata and detects inconsistent stored posting legs", async () => {
    const id = await execute(purchase(), "historical");
    await editDocument(doc => {
      const rows = doc.transactions as { id: string; party: string }[];
      const row = rows.find(t => t.id === id)!;
      row.party = "Lake Café at time of purchase";
    });
    expect((await repo.snapshot()).transactions.find(t => t.id === id)?.party).toBe("Lake Café at time of purchase");
    await editDocument(doc => {
      const rows = doc.transactions as { id: string; postings: { delta: number }[] }[];
      rows.find(t => t.id === id)!.postings[0]!.delta++;
    });
    await expect(repo.snapshot()).rejects.toThrow("reconciled");
  });

  it("records cancellation, rejects insufficient funds and keeps goal movements out of spend", async () => {
    await repo.prepare(purchase(), walletId, "cancel");
    await repo.cancel("cancel", walletId);
    await expect(repo.confirm("cancel", walletId)).rejects.toThrow("cancelled");
    await expect(execute(purchase(600001), "failed")).rejects.toThrow("Insufficient");
    await expect(repo.confirm("failed", walletId)).rejects.toThrow("Insufficient");
    await expect(execute({ kind: "withdraw", amount: 100001, goalId: "trip-fund" }, "overdraw")).rejects.toThrow();
    await execute({ kind: "withdraw", amount: 100000, goalId: "trip-fund" }, "withdraw");
    expect(totals(await repo.snapshot())).toMatchObject({ available: 700000, saved: 0, personalExpenditure: 0, grossOutflow: 0 });
    await expect(execute({ kind: "contribute", amount: 500001, goalId: "trip-fund" }, "overfill")).rejects.toThrow();
    expect((await repo.snapshot()).transactions).toHaveLength(3);
  });

  it("never returns success for an IDB request whose encompassing transaction aborts", async () => {
    await repo.prepare(purchase(), walletId, "interrupted");
    const original = IDBObjectStore.prototype.put;
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(function (
      this: IDBObjectStore, ...args: Parameters<typeof original>
    ) {
      const request = original.apply(this, args);
      request.onsuccess = () => this.transaction.abort();
      return request;
    });
    try {
      await expect(repo.confirm("interrupted", walletId)).rejects.toThrow();
    } finally { spy.mockRestore(); }
    await repo.close();
    expect((await repo.snapshot()).intents[0]?.status).toBe("review");
    expect(totals(await repo.snapshot()).available).toBe(600000);
    const committed = await repo.confirm("interrupted", walletId);
    await repo.close();
    expect(await repo.confirm("interrupted", walletId)).toBe(committed);
    expect((await repo.snapshot()).transactions.filter(t => t.kind === "purchase")).toHaveLength(1);
  });

  it("migrates an earlier envelope and protects incompatible or corrupt storage", async () => {
    await execute(purchase(), "legacy");
    const expected = await repo.snapshot();
    await editDocument(doc => { doc.version = 1; doc.committedOrder = doc.journal; delete doc.journal; delete doc.seedVersion; });
    const migrated = await repo.snapshot();
    expect(migrated.walletId).not.toBe(expected.walletId);
    expect(migrated).toEqual({...expected,walletId:migrated.walletId});
    expect((await repo.snapshot()).walletId).toBe(migrated.walletId);
    await editDocument(doc => { expect(doc.version).toBe(7); doc.version = 99; });
    await expect(repo.snapshot()).rejects.toThrow("update");
    await editDocument(doc => { expect(doc.version).toBe(99); doc.version = 2; doc.journal = ["missing"]; });
    await expect(repo.snapshot()).rejects.toThrow("inconsistent");
    await editDocument(doc => { expect(doc.journal).toEqual(["missing"]); });
  });

  it("keeps locally created records addressable after restart and invalidates stale reviews on reset", async () => {
    const group = await execute({ kind: "create-group", name: "Goa trip" }, "new-group");
    const goal = await execute({ kind: "create-goal", name: "Train tickets", target: 45000 }, "new-goal");
    await repo.prepare(purchase(), walletId, "old-review");
    await repo.close();
    expect((await repo.snapshot()).groups.find(item => item.id === group)?.name).toBe("Goa trip");
    expect((await repo.snapshot()).goals.find(item => item.id === goal)?.target).toBe(45000);
    await repo.reset(walletId);
    await expect(repo.confirm("old-review", walletId)).rejects.toThrow("reset");
    const reset = await repo.snapshot();
    expect(reset.generation).toBe(2);
    expect(reset.intents).toEqual([]);
    expect(totals(reset).available).toBe(600000);
  });
});

describe("PAY-03A payments and profile", () => {
  it("resolves only synthetic peers and records distinct, immutable payment rails", async () => {
    const dev = resolveRecipient(" DEV@FOLDLANE-DEMO ", "upi");
    expect(dev.id).toBe("02");
    expect(() => resolveRecipient("mira@foldlane-demo", "upi")).toThrow("directory");
    expect(() => resolveRecipient("dev@bank", "upi")).toThrow("directory");
    expect(() => resolveRecipient("fake-contact", "contact")).toThrow("directory");
    await expect(repo.prepare({kind:"transfer", contactId:"01", rail:"contact", amount:20}, walletId)).rejects.toThrow("Invalid");
    await expect(repo.prepare({kind:"transfer", contactId:dev.id, rail:"upi", amount:1.01}, walletId)).rejects.toThrow("Invalid");
    const upi = await execute({kind:"transfer", contactId:dev.id, rail:"upi", amount:8025}, "upi");
    const contact = await execute({kind:"transfer", contactId:"03", rail:"contact", amount:1299}, "contact");
    const qr = await execute({kind:"purchase", merchant:"lake-cafe", rail:"qr", amount:9999}, "qr");
    const incoming = await execute({kind:"transfer", contactId:"02", rail:"simulated-incoming", amount:2674}, "in");
    await repo.close();
    const stored = await repo.snapshot();
    expect(totals(stored)).toMatchObject({available:583351, wallet:683351, grossOutflow:19323, personalExpenditure:9999, income:0});
    expect(stored.transactions.find(tx=>tx.id===upi)).toMatchObject({party:"Dev", amount:8025, kind:"transfer-out", payment:{rail:"upi",handle:dev.handle}});
    expect(stored.transactions.find(tx=>tx.id===contact)).toMatchObject({party:"Noor", payment:{rail:"contact"}});
    expect(stored.transactions.find(tx=>tx.id===qr)).toMatchObject({payment:{rail:"qr",contactId:"lake-cafe"}});
    expect(stored.transactions.find(tx=>tx.id===incoming)).toMatchObject({kind:"transfer-in", payment:{rail:"simulated-incoming",walletName:"Mira"}});
  });

  it("makes requests non-financial until settlement and deduplicates peer responses from competing connections", async () => {
    const requestId = await execute({kind:"request", contactId:"03", amount:45001}, "request");
    const other = new WalletRepository(name, factory);
    expect((await other.snapshot()).requests[0]).toMatchObject({id:requestId, status:"open", party:"Noor", amount:45001});
    expect(totals(await other.snapshot())).toMatchObject({available:600000, receivables:0});
    const settle: Command = {kind:"settle-request", requestId};
    await repo.prepare(settle, walletId,"response-a");
    await other.prepare(settle, walletId,"response-b");
    const [first, second] = await Promise.all([repo.confirm("response-a", walletId), other.confirm("response-b", walletId)]);
    expect(first).toBe(second);
    await repo.close();
    const stored = await repo.snapshot();
    expect(stored.requests[0]).toMatchObject({transactionId:first, status:"paid"});
    expect(stored.transactions.filter(tx=>tx.sourceId===requestId)).toEqual([
      expect.objectContaining({id:first, kind:"transfer-in", amount:45001, payment:expect.objectContaining({rail:"request"})}),
    ]);
    expect(totals(stored)).toMatchObject({available:645001, income:0, personalExpenditure:0, reimbursements:0});
    await expect(execute({kind:"cancel-request", requestId}, "cancel-paid")).rejects.toThrow("no longer open");
    await other.close();
  });

  it("keeps a cancelled or expired request from posting, and handles retry after insufficient funds", async () => {
    const requestId = await execute({kind:"request", contactId:"02", amount:5000}, "request");
    await execute({kind:"cancel-request", requestId}, "cancel");
    expect(await execute({kind:"cancel-request", requestId}, "cancel-again")).toBe(requestId);
    await expect(execute({kind:"settle-request", requestId}, "closed")).rejects.toThrow("no longer open");
    const live = makeFixture();
    const expired = applyCommand(live, {kind:"request", contactId:"02", amount:50}, "future", SCENARIO_START);
    expireRequests(live.requests, "2026-12-12T04:30:00.000Z");
    expect(live.requests[0]?.status).toBe("expired");
    expect(()=>applyCommand(live, {kind:"settle-request", requestId:expired}, "too-late", "2026-12-12T04:30:00.000Z")).toThrow("no longer open");
    const send:Command = {kind:"transfer", contactId:"02", rail:"contact", amount:600001};
    await repo.prepare(send, walletId,"draft");
    await repo.cancel("draft", walletId);
    await expect(repo.confirm("draft", walletId)).rejects.toThrow("cancelled");
    await expect(execute(send,"too-high")).rejects.toThrow("Insufficient");
    await execute({kind:"transfer", contactId:"02", rail:"simulated-incoming", amount:1}, "one-paise");
    await expect(repo.confirm("too-high", walletId)).rejects.toThrow("Insufficient");
    expect(await execute(send,"retry")).toBe("record-retry");
    expect(totals(await repo.snapshot())).toMatchObject({available:0, saved:100000});
  });

  it("serializes profile setup, retains it across restart and safely reinitializes on reset", async () => {
    const other = new WalletRepository(name, factory);
    const profile:Command = {kind:"onboard", identityId:"kavya", preset:"practice", priority:"saving"};
    await repo.prepare(profile, walletId,"profile-a");
    await other.prepare(profile, walletId,"profile-b");
    const results = await Promise.allSettled([repo.confirm("profile-a", walletId),other.confirm("profile-b", walletId)]);
    expect(results.filter(result=>result.status==="fulfilled")).toHaveLength(1);
    await execute({kind:"preferences",priority:"shared"}, "preferences");
    await repo.close();
    expect((await repo.snapshot()).profile).toEqual({identityId:"kavya",name:"Kavya",completed:true,preset:"practice",priority:"shared"});
    expect(totals(await repo.snapshot())).toMatchObject({available:50000,saved:100000,wallet:150000});
    await repo.reset(walletId);
    expect((await other.snapshot()).profile).toMatchObject({name:"Mira",completed:false,preset:"standard",priority:"everyday"});
    expect(totals(await other.snapshot()).available).toBe(600000);
    await other.close();
  });

  it("preserves the v2 receipt and requires keep when setting up an existing wallet", async () => {
    const id = await execute(purchase(11501), "old-payment");
    await editDocument(doc => {
      doc.version = 2;
      const intents=doc.intents as {createdAt?:string}[];
      for (const intent of intents) delete intent.createdAt;
    });
    walletId = (await repo.snapshot()).walletId;
    await expect(execute({kind:"onboard",identityId:"kavya",preset:"practice",priority:"everyday"}, "wrong-preset")).rejects.toThrow("Keep");
    await execute({kind:"onboard",identityId:"kavya",preset:"keep",priority:"everyday"}, "keep");
    const snapshot = await repo.snapshot();
    expect(snapshot.transactions.find(tx=>tx.id===id)).toMatchObject({amount:11501,party:"Lake Café"});
    expect(snapshot.profile).toMatchObject({name:"Kavya",completed:true});
    expect(totals(snapshot).available).toBe(588499);
    await editDocument(doc => expect(doc.version).toBe(7));
  });
});

describe("Paper Ledger financial additions", () => {
  it("migrates PAY-03A and preserves validated notes across request settlement and restart", async () => {
    const legacy = await execute(purchase(725), "legacy-note-free");
    await editDocument(doc => { doc.version = 3; });
    walletId = (await repo.snapshot()).walletId;
    const requestId = await execute({kind:"request", contactId:"03", amount:3075, note:"  Lunch share  "}, "note-request");
    const paymentId = await execute({kind:"settle-request", requestId}, "note-settlement");
    await expect(repo.prepare({kind:"purchase", merchant:"lake-cafe", amount:1, note:"\u202e"}, walletId)).rejects.toThrow("Invalid");
    await expect(repo.prepare({kind:"purchase", merchant:"lake-cafe", amount:1, note:"x".repeat(81)}, walletId)).rejects.toThrow("Invalid");
    await repo.close();
    const snapshot = await repo.snapshot();
    expect(snapshot.requests[0]).toMatchObject({note:"Lunch share", transactionId:paymentId});
    expect(snapshot.transactions.find(tx=>tx.id===paymentId)).toMatchObject({note:"Lunch share",amount:3075});
    expect(snapshot.transactions.find(tx=>tx.id===legacy)?.note).toBeUndefined();
    expect(totals(snapshot).available).toBe(602350);
  });

  it("commits the exact shared-lunch scenario atomically and rejects stale generation reviews", async () => {
    await repo.prepare(purchase(), walletId,"old-review");
    const other = new WalletRepository(name,factory);
    const outcomes = await Promise.allSettled([repo.loadSharedLunch(walletId),other.loadSharedLunch(walletId)]);
    expect(outcomes.filter(outcome=>outcome.status==="fulfilled")).toHaveLength(1);
    await expect(repo.confirm("old-review", walletId)).rejects.toThrow("reset");
    await repo.close();
    const snapshot = await repo.snapshot();
    expect(totals(snapshot)).toMatchObject({available:519999, saved:120000, wallet:639999,
      grossOutflow:90001, personalExpenditure:30001, reimbursements:30000, receivables:30000, cashback:0, income:0});
    const paymentId = snapshot.expenses[0]?.paymentId;
    expect(snapshot.transactions.find(tx=>tx.id===paymentId)).toMatchObject({amount:90001, note:"Weekend lunch"});
    expect(snapshot.intents.every(intent=>intent.status==="committed")).toBe(true);
    await other.close();
  });
});

describe("PAY-04 shared expenses and savings", () => {
  it("binds nested custom allocations to the review key and preserves commitments after roster edits", async () => {
    const paymentId = await execute(purchase(90001),"pay-04");
    const groupId = await execute({kind:"create-group",name:"Lunch",members:["01","02","03"]},"group-04");
    const split: Command = {kind:"split",paymentId,groupId,members:["01","02","03"],
      custom:[{member:"01",amount:30001},{member:"02",amount:60000},{member:"03",amount:0}]};
    await repo.prepare(split, walletId,"custom-04");
    await expect(repo.prepare({...split, custom:[{member:"01",amount:30000},{member:"02",amount:60001},{member:"03",amount:0}]}, walletId,"custom-04")).rejects.toThrow("another operation");
    await repo.confirm("custom-04", walletId);
    await expect(execute({kind:"split",paymentId,groupId},"duplicate-04")).rejects.toThrow("already split");
    await execute({kind:"edit-group",groupId,name:"Lunch club",members:["01","03"]},"remove-04");
    const stored=await repo.snapshot();
    expect(stored.groups.find(group=>group.id===groupId)?.members).toEqual(["01","03"]);
    expect(stored.expenses[0]?.shares).toContainEqual({member:"02",amount:60000,settled:0});
    expect(totals(stored)).toMatchObject({available:509999,personalExpenditure:30001,receivables:60000});
    const second = await execute(purchase(1001),"second-04");
    await expect(execute({kind:"split",paymentId:second,groupId,members:["01","03"],
      custom:[{member:"01",amount:500},{member:"03",amount:500}]},"invalid-04")).rejects.toThrow("exact payment");
    expect((await repo.snapshot()).expenses).toHaveLength(1);
  });

  it("counts a peer-paid share on the purchase date and a later settlement only in wallet outflow",async()=>{
    const paymentId=await execute({kind:"peer-expense",groupId:"weekend-table",name:"Train tickets",payer:"02",amount:60001,
      category:"transport",date:"2026-12-03",members:["01","02","03"]},"peer-04");
    expect(totals(await repo.snapshot())).toMatchObject({available:600000,grossOutflow:0,personalExpenditure:20001,receivables:0});
    await expect(execute({kind:"settle-expense",paymentId,member:"03",amount:1},"foreign-04")).rejects.toThrow("outstanding share");
    await execute({kind:"settle-expense",paymentId,member:"01",amount:50,expectedSettled:0},"peer-pay-04");
    await expect(execute({kind:"settle-expense",paymentId,member:"01",amount:19952},"peer-overpay-04")).rejects.toThrow("exceeds");
    const stored=await repo.snapshot();
    expect(stored.transactions.at(-1)).toMatchObject({kind:"settlement-out",party:"Dev",amount:50,sourceId:paymentId});
    expect(totals(stored)).toMatchObject({available:599950,grossOutflow:50,personalExpenditure:20001,reimbursements:0,income:0});
  });

  it("permits one partial repayment from concurrent reviews of the same share",async()=>{
    const id=await execute(purchase(),"sale-04");
    await execute({kind:"split",paymentId:id,groupId:"weekend-table"},"allocate-04");
    const other=new WalletRepository(name,factory);
    const command:Command={kind:"settle-expense",paymentId:id,member:"02",amount:10000,expectedSettled:0};
    await Promise.all([repo.prepare(command, walletId,"first-04"),other.prepare(command, walletId,"racing-04")]);
    const outcomes=await Promise.allSettled([repo.confirm("first-04", walletId),other.confirm("racing-04", walletId)]);
    expect(outcomes.filter(outcome=>outcome.status==="fulfilled")).toHaveLength(1);
    await execute({...command,amount:20000,expectedSettled:10000},"finish-04");
    const stored=await repo.snapshot();
    expect(totals(stored)).toMatchObject({available:539999,receivables:30000,personalExpenditure:30001});
    await other.close();
  });

  it("keeps goal funds conserved through duplicate attempts, concurrent overdraw, edit, withdrawal and closure",async()=>{
    const goalId=await execute({kind:"create-goal",name:"Monsoon trip",target:900000,targetDate:"2027-06-15"},"goal-04");
    const contribute:Command={kind:"contribute",goalId,amount:350000};
    const other=new WalletRepository(name,factory);
    await Promise.all([repo.prepare(contribute, walletId,"move-04"),other.prepare(contribute, walletId,"race-move-04")]);
    const received=await Promise.allSettled([repo.confirm("move-04", walletId),other.confirm("race-move-04", walletId)]);
    const winner=received[0]?.status==="fulfilled" ? "move-04" : "race-move-04";
    expect(received.filter(outcome=>outcome.status==="fulfilled")).toHaveLength(1);
    expect(await repo.confirm(winner, walletId)).toBe("record-"+winner);
    await expect(execute({kind:"edit-goal",goalId,name:"Short trip",target:349999},"bad-edit-04")).rejects.toThrow("below");
    await execute({kind:"edit-goal",goalId,name:"Short trip",target:400000,targetDate:"2027-03-01"},"edit-04");
    await execute({kind:"withdraw",goalId,amount:250},"withdraw-04");
    await expect(execute({kind:"close-goal",goalId,release:true,expectedBalance:350000},"stale-close-04")).rejects.toThrow("changed");
    await expect(execute({kind:"close-goal",goalId,release:false,expectedBalance:349750},"decline-close-04")).rejects.toThrow("return");
    await execute({kind:"close-goal",goalId,release:true,expectedBalance:349750},"close-04");
    await repo.close();
    const stored=await repo.snapshot();
    expect(stored.goals.find(goal=>goal.id===goalId)).toMatchObject({name:"Short trip",closed:true,targetDate:"2027-03-01"});
    expect(stored.transactions.at(-1)).toMatchObject({kind:"goal-withdrawal",amount:349750,sourceId:goalId});
    expect(totals(stored)).toMatchObject({available:600000,saved:100000,wallet:700000,grossOutflow:0,personalExpenditure:0});
    await other.close();
  });
});
