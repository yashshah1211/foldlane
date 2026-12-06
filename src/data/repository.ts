import { applyCommand, expireRequests, replayBalances, type Command, type Intent, type LedgerSnapshot, type Transaction } from "../domain/ledger";
import { cleanDemoNote, DEMO_IDENTITIES, PRIORITIES, resolveContactId, WALLET_PRESETS } from "../domain/demo";
import { makeFixture, SCENARIO_START, SEED_VERSION } from "./fixture";
import { EXPENSE_CATEGORIES } from "../domain/spending";
import { FIRST_SCENARIO_DAY, isRecurringTerms, scenarioDay } from "../domain/recurring";

const STORE = "wallet";
const KEY = "ledger";
export const DATABASE_NAME = "foldlane-demo";
const DB_VERSION = 1;

export const staleWalletMessage = "The demo wallet was reset or replaced. Close this review and start a new one.";

interface Document {
  version: 7;
  walletId: string;
  seedVersion: 1;
  generation: number;
  revision: number;
  intents: Intent[];
  journal: string[];
  transactions: Transaction[];
  scenarioDay: string;
  readNotifications: string[];
  notificationReminders: boolean;
}

function blank(generation: number): Document {
  return { version:7, walletId:crypto.randomUUID(), seedVersion:SEED_VERSION, generation, revision:0, intents:[], journal:[],
    transactions:makeFixture(generation).transactions, scenarioDay:FIRST_SCENARIO_DAY,
    readNotifications:[], notificationReminders:true };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function nonnegativeInteger(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function stringList(value: unknown) {
  return Array.isArray(value) && value.every(item=>typeof item==="string");
}

function optionalString(value: unknown) {
  return value === undefined || typeof value === "string";
}

function optionalAllocations(value: unknown) {
  return value === undefined || (Array.isArray(value) && value.every(item=>isObject(item) &&
    typeof item.member === "string" && nonnegativeInteger(item.amount)));
}

function commandFingerprint(value: Command) {
  return JSON.stringify(value, (_key, item: unknown) =>
    isObject(item) ? Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])) : item);
}

function knownCommand(value: unknown): value is Command {
  if (!isObject(value)) return false;
  if (value.note !== undefined) {
    if (typeof value.note !== "string") return false;
    try { cleanDemoNote(value.note); } catch { return false; }
  }
  switch (value.kind) {
    case "purchase": return positiveInteger(value.amount) && ["lake-cafe", "corner-books"].includes(String(value.merchant)) &&
      (value.rail === undefined || value.rail === "qr");
    case "transfer": return positiveInteger(value.amount) && typeof value.contactId === "string" && !!resolveContactId(value.contactId) &&
      (value.rail === "contact" || value.rail === "upi" || value.rail === "simulated-incoming");
    case "request": return positiveInteger(value.amount) && typeof value.contactId === "string" && !!resolveContactId(value.contactId);
    case "settle-request":
    case "cancel-request": return typeof value.requestId === "string" && !!value.requestId;
    case "onboard": return DEMO_IDENTITIES.some(item => item.id === value.identityId) &&
      typeof value.preset === "string" && (value.preset === "keep" || Object.hasOwn(WALLET_PRESETS, value.preset)) &&
      PRIORITIES.some(priority => priority === value.priority);
    case "preferences": return PRIORITIES.some(priority => priority === value.priority);
    case "split": return typeof value.paymentId === "string" && typeof value.groupId === "string" &&
      (value.members === undefined || stringList(value.members)) && optionalAllocations(value.custom) && optionalString(value.name);
    case "peer-expense": return typeof value.groupId === "string" && typeof value.name === "string" &&
      typeof value.payer === "string" && positiveInteger(value.amount) && stringList(value.members) &&
      EXPENSE_CATEGORIES.some(category=>category===value.category) && optionalAllocations(value.custom) && optionalString(value.date);
    case "reimburse":
    case "settle-expense": return typeof value.paymentId === "string" && typeof value.member === "string" && positiveInteger(value.amount) &&
      (value.expectedSettled === undefined || nonnegativeInteger(value.expectedSettled));
    case "contribute":
    case "withdraw": return positiveInteger(value.amount) && typeof value.goalId === "string" && optionalString(value.repaymentId) &&
      (value.review === undefined || (isObject(value.review) && nonnegativeInteger(value.review.available) &&
        nonnegativeInteger(value.review.allocated) && positiveInteger(value.review.target)));
    case "claim": return typeof value.awardId === "string";
    case "create-group": return typeof value.name === "string" && (value.members === undefined || stringList(value.members));
    case "edit-group": return typeof value.groupId === "string" && typeof value.name === "string" && stringList(value.members);
    case "create-goal": return typeof value.name === "string" && positiveInteger(value.target) && optionalString(value.targetDate);
    case "edit-goal": return typeof value.goalId === "string" && typeof value.name === "string" && positiveInteger(value.target) && optionalString(value.targetDate);
    case "close-goal": return typeof value.goalId === "string" && typeof value.release === "boolean" &&
      (value.expectedBalance === undefined || nonnegativeInteger(value.expectedBalance));
    case "advance-day": return typeof value.day === "string";
    case "create-recurring": return isRecurringTerms(value.terms);
    case "edit-recurring": return typeof value.ruleId === "string" && isRecurringTerms(value.terms);
    case "change-recurring": return typeof value.ruleId === "string" &&
      (value.action === "pause" || value.action === "resume" || value.action === "cancel");
    case "execute-recurring": return typeof value.occurrenceId === "string";
    default: return false;
  }
}

function parseDocument(value: unknown): { doc: Document; migrated: boolean } {
  if (!isObject(value)) throw new Error("Demo storage is incomplete. Existing data has been preserved.");
  if (![1,2,3,4,5,6,7].some(version=>version===value.version)) throw new Error("This demo storage version requires an app update.");
  const current = value.version === 7;
  const hasCalendar = current || value.version === 6;
  if (current && (typeof value.walletId !== "string" || !/^[a-f0-9-]{36}$/.test(value.walletId))) {
    throw new Error("Demo wallet identity is invalid. Existing data has been preserved.");
  }
  if (hasCalendar && (typeof value.scenarioDay !== "string" || !stringList(value.readNotifications) ||
      typeof value.notificationReminders !== "boolean")) throw new Error("Demo calendar or notification metadata is invalid.");
  const legacyJournal = value.version === 1;
  // V1 stored commit order as committedOrder. V2 already includes immutable transaction facts.
  const doc = legacyJournal ? { ...value, seedVersion: SEED_VERSION, journal: value.committedOrder, transactions: [] } : value;
  if (doc.seedVersion !== SEED_VERSION || !positiveInteger(doc.generation) ||
    typeof doc.revision !== "number" || !Number.isSafeInteger(doc.revision) || doc.revision < 0 ||
    !Array.isArray(doc.intents) || !Array.isArray(doc.journal) || !Array.isArray(doc.transactions)) throw new Error("Demo ledger metadata is invalid.");
  const seen = new Set<string>();
  for (const intent of doc.intents as unknown[]) {
    if (!isObject(intent) || typeof intent.id !== "string" || !intent.id || seen.has(intent.id) ||
      !knownCommand(intent.command) || !["review", "committed", "cancelled", "failed"].includes(String(intent.status)) ||
      (intent.createdAt !== undefined && (typeof intent.createdAt !== "string" || !Number.isFinite(Date.parse(intent.createdAt)))) ||
      (intent.resolvedAt !== undefined && (typeof intent.resolvedAt !== "string" || !Number.isFinite(Date.parse(intent.resolvedAt)))) ||
      (intent.status === "committed" && typeof intent.reference !== "string") ||
      (intent.status === "failed" && typeof intent.reason !== "string")) throw new Error("Demo intent data is invalid.");
    seen.add(intent.id);
  }
  const committed = new Set((doc.intents as Intent[]).filter(i => i.status === "committed").map(i => i.id));
  for (const key of doc.journal as unknown[]) {
    if (typeof key !== "string" || !committed.delete(key)) throw new Error("Demo journal is inconsistent.");
  }
  if (committed.size) throw new Error("Demo journal is incomplete.");
  const parsed: Document = {
    version:7, walletId:current ? value.walletId as string : crypto.randomUUID(), seedVersion:SEED_VERSION, generation:doc.generation as number, revision:doc.revision,
    intents: doc.intents as Intent[], journal: doc.journal as string[], transactions: doc.transactions as Transaction[],
    scenarioDay:hasCalendar ? scenarioDay(value.scenarioDay as string) : FIRST_SCENARIO_DAY,
    readNotifications:hasCalendar ? value.readNotifications as string[] : [],
    notificationReminders:hasCalendar ? value.notificationReminders as boolean : true,
  };
  if (legacyJournal) parsed.transactions = replay(parsed).transactions;
  return { doc:parsed, migrated:!current };
}

function atSequence(sequence: number, day = FIRST_SCENARIO_DAY) {
  const start = day === FIRST_SCENARIO_DAY ? SCENARIO_START : day + "T10:00:00+05:30";
  return new Date(Date.parse(start) + sequence * 1000).toISOString();
}

function replay(doc: Document): LedgerSnapshot {
  const snapshot = makeFixture(doc.generation,doc.walletId);
  const balances = replayBalances(snapshot.transactions);
  const intents = new Map(doc.intents.map(intent => [intent.id, intent]));
  for (const [index, id] of doc.journal.entries()) {
    const intent = intents.get(id);
    if (!intent || applyCommand(snapshot,intent.command,id,atSequence(index + 1,snapshot.scenarioDay),balances) !== intent.reference) {
      throw new Error("Demo ledger references could not be reconciled.");
    }
  }
  expireRequests(snapshot.requests,atSequence(doc.journal.length,snapshot.scenarioDay));
  snapshot.revision = doc.revision;
  snapshot.intents = doc.intents;
  snapshot.readNotifications = doc.readNotifications;
  snapshot.notificationReminders = doc.notificationReminders;
  return snapshot;
}

function project(doc: Document): LedgerSnapshot {
  const snapshot = replay(doc);
  if (snapshot.scenarioDay !== doc.scenarioDay) throw new Error("The demo calendar could not be reconciled.");
  if (snapshot.transactions.length !== doc.transactions.length) throw new Error("Demo transaction history is incomplete.");
  for (const [index, tx] of doc.transactions.entries()) {
    const expected = snapshot.transactions[index];
    if (!tx || !expected || tx.id !== expected.id || tx.kind !== expected.kind || tx.status !== "completed" ||
      typeof tx.party !== "string" || !tx.party || tx.amount !== expected.amount ||
      tx.at !== expected.at || tx.sourceId !== expected.sourceId || tx.note !== expected.note ||
      tx.repaymentId !== expected.repaymentId || tx.category !== expected.category ||
      tx.payment?.rail !== expected.payment?.rail || tx.payment?.contactId !== expected.payment?.contactId ||
      (tx.payment?.handle !== undefined && typeof tx.payment.handle !== "string") ||
      (tx.payment?.walletName !== undefined && typeof tx.payment.walletName !== "string") ||
      !Array.isArray(tx.postings) ||
      tx.postings.length !== expected.postings.length || tx.postings.some((leg, i) =>
        !leg || leg.account !== expected.postings[i]?.account || leg.delta !== expected.postings[i]?.delta)) {
      throw new Error("Demo transaction facts could not be reconciled.");
    }
  }
  // Historical display names and receipt facts come from the durable posting, not today's directory.
  snapshot.transactions = [...doc.transactions];
  return snapshot;
}

type Mutation<T> = (doc: Document) => { result: T; changed: boolean };

export class WalletRepository {
  private connection?: Promise<IDBDatabase>;
  constructor(private readonly name = DATABASE_NAME, private readonly factory?: IDBFactory) {}

  private open(): Promise<IDBDatabase> {
    if (this.connection) return this.connection;
    this.connection = new Promise<IDBDatabase>((resolve, reject) => {
      const factory = this.factory ?? globalThis.indexedDB;
      if (!factory) { reject(new Error("Local storage is unavailable in this browser.")); return; }
      const request = factory.open(this.name, DB_VERSION);
      let blocked = false;
      request.onupgradeneeded = event => {
        if (event.oldVersion === 0) request.result.createObjectStore(STORE).add(blank(1), KEY);
      };
      request.onblocked = () => {
        blocked = true;
        reject(new Error("Close other Foldlane tabs to finish updating local storage."));
      };
      request.onerror = () => reject(request.error ?? new Error("Demo storage could not open."));
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => { db.close(); this.connection = undefined; };
        resolve(db);
      };
    }).catch((error: unknown) => { this.connection = undefined; throw error; });
    return this.connection;
  }

  async close() {
    const connection = this.connection;
    this.connection = undefined;
    if (connection) (await connection).close();
  }

  // The shared read/write scope covers scheduling, balance revalidation, intent and journal.
  // Requests can succeed before the encompassing transaction aborts. Only oncomplete resolves.
  private async transact<T>(mutation: Mutation<T>, signal?: AbortSignal): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      let result: T;
      let cause: unknown;
      const abort = () => { try { tx.abort(); } catch { /* Transaction is already complete. */ } };
      const cleanup = () => signal?.removeEventListener("abort", abort);
      tx.oncomplete = () => { cleanup(); resolve(result); };
      tx.onabort = () => {
        cleanup();
        reject(cause ?? tx.error ?? new Error("The local operation was interrupted before it was saved."));
      };
      if (signal?.aborted) { abort(); return; }
      signal?.addEventListener("abort", abort, { once: true });
      const read = store.get(KEY);
      read.onsuccess = () => {
        try {
          const { doc, migrated } = parseDocument(read.result);
          if (migrated) project(doc);
          const outcome = mutation(doc);
          result = outcome.result;
          if (outcome.changed || migrated) store.put(doc, KEY);
        } catch (error) { cause = error; abort(); }
      };
    });
  }

  snapshot() {
    return this.transact(doc => ({ result: project(doc), changed: false }));
  }

  prepare(command: Command, walletId: string, id = crypto.randomUUID() as string) {
    return this.transact(doc => {
      if (doc.walletId !== walletId) throw new Error(staleWalletMessage);
      if (!knownCommand(command) || !id.trim()) throw new Error("Invalid demo operation.");
      const previous = doc.intents.find(intent => intent.id === id);
      if (previous) {
        if (commandFingerprint(previous.command) !== commandFingerprint(command)) throw new Error("This intent ID belongs to another operation.");
        return { result: id, changed: false };
      }
      doc.intents.push({ id, command, status:"review", createdAt:atSequence(doc.journal.length + 1,doc.scenarioDay) });
      doc.revision++;
      return { result: id, changed: true };
    });
  }

  async confirm(id: string, walletId: string, signal?: AbortSignal) {
    const outcome = await this.transact<{ reference: string } | { reason: string }>(doc => {
      if (doc.walletId !== walletId) throw new Error(staleWalletMessage);
      const intent = doc.intents.find(item => item.id === id);
      if (!intent) throw new Error("This local review could not be found.");
      if (intent.status === "committed" && intent.reference) return { result: { reference: intent.reference }, changed: false };
      if (intent.status !== "review") throw new Error(intent.reason ?? "This review was cancelled.");
      const snapshot = project(doc);
      const at = atSequence(doc.journal.length + 1,snapshot.scenarioDay);
      try {
        const reference = applyCommand(snapshot,intent.command,id,at);
        doc.scenarioDay = snapshot.scenarioDay;
        doc.transactions = snapshot.transactions;
        doc.journal.push(id);
        intent.reference = reference;
        intent.status = "committed";
        doc.revision++;
        return { result: { reference }, changed: true };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "This operation could not be completed.";
        intent.reason = reason;
        intent.resolvedAt = at;
        intent.status = "failed";
        doc.revision++;
        return { result: { reason }, changed: true };
      }
    }, signal);
    if ("reason" in outcome) throw new Error(outcome.reason);
    return outcome.reference;
  }

  cancel(id: string, walletId: string) {
    return this.transact(doc => {
      if (doc.walletId !== walletId) throw new Error(staleWalletMessage);
      const intent = doc.intents.find(item => item.id === id);
      if (!intent) throw new Error("This review could not be found.");
      const changed = intent.status === "review";
      if (changed) { intent.status = "cancelled"; doc.revision++; }
      return { result: intent.status, changed };
    });
  }

  updateNotifications(walletId: string, updates: { ids?: readonly string[]; reminders?: boolean }) {
    return this.transact(doc => {
      if (doc.walletId !== walletId) throw new Error(staleWalletMessage);
      const next = [...new Set([...doc.readNotifications,...(updates.ids ?? [])])];
      const reminders = updates.reminders ?? doc.notificationReminders;
      const changed = next.length !== doc.readNotifications.length || reminders !== doc.notificationReminders;
      if (changed) {
        doc.readNotifications = next;
        doc.notificationReminders = reminders;
        doc.revision++;
      }
      return {result:undefined,changed};
    });
  }

  reset(walletId: string) {
    return this.transact(doc => {
      if (doc.walletId !== walletId) throw new Error(staleWalletMessage);
      Object.assign(doc, blank(doc.generation + 1));
      return { result: undefined, changed: true };
    });
  }

  loadSharedLunch(walletId: string) {
    return this.transact(doc => {
      if (doc.walletId !== walletId) throw new Error(staleWalletMessage);
      const next = blank(doc.generation + 1);
      const snapshot = makeFixture(next.generation,next.walletId);
      const purchaseId = "shared-lunch-" + next.generation;
      const paymentId = "record-" + purchaseId;
      const steps: readonly [string, Command][] = [
        ["example-profile", { kind:"onboard", identityId:"mira", preset:"standard", priority:"shared" }],
        [purchaseId, { kind:"purchase", merchant:"lake-cafe", amount:90001, note:"Weekend lunch" }],
        ["example-split", { kind:"split", paymentId, groupId:"weekend-table" }],
        ["example-repayment", { kind:"reimburse", paymentId, member:"02", amount:30000 }],
        ["example-savings", { kind:"contribute", goalId:"trip-fund", amount:20000, repaymentId:"record-example-repayment" }],
      ];
      for (const [index, [id, command]] of steps.entries()) {
        const at = atSequence(index + 1);
        const reference = applyCommand(snapshot, command, id, at);
        next.intents.push({ id, command, status:"committed", reference, createdAt:at });
        next.journal.push(id);
      }
      next.revision = steps.length;
      next.transactions = snapshot.transactions;
      Object.assign(doc, next);
      return { result: paymentId, changed: true };
    });
  }
}
