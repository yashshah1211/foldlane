import type { LedgerSnapshot } from "./ledger";
import { validateAmount } from "./money";

export const FIRST_SCENARIO_DAY = "2026-12-05";
export const LAST_SCENARIO_DAY = "2100-12-31";

export interface RecurringTerms {
  recipient: "lake-cafe" | "corner-books";
  amount: number;
  cadence: "weekly" | "monthly";
  firstDue: string;
}

export interface RecurringRevision extends RecurringTerms { id: string; from: string; until?: string }
export interface RecurringRule {
  id: string;
  status: "active" | "paused" | "cancelled";
  terms: RecurringTerms;
  revisions: RecurringRevision[];
}
export interface RecurringOccurrence {
  id: string;
  ruleId: string;
  dueDate: string;
  recipient: RecurringTerms["recipient"];
  amount: number;
  cadence: RecurringTerms["cadence"];
  status: "upcoming" | "due" | "overdue" | "paid" | "cancelled";
  transactionId?: string;
}

export function recurringLink(ruleId: string, occurrenceId?: string) {
  return "/recurring/detail/?id=" + encodeURIComponent(ruleId) +
    (occurrenceId ? "&occurrence=" + encodeURIComponent(occurrenceId) : "");
}

const DAY = 86_400_000;
const utcDay = (date: string) => Date.parse(date + "T00:00:00Z");
const dayString = (time: number) => new Date(time).toISOString().slice(0, 10);

export function shiftDay(date: string, days: number) {
  return dayString(utcDay(date) + days * DAY);
}

export function scenarioDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < FIRST_SCENARIO_DAY || value > LAST_SCENARIO_DAY ||
    !Number.isFinite(utcDay(value)) || dayString(utcDay(value)) !== value) {
    throw new Error("Choose a valid demo calendar date between December 2026 and December 2100.");
  }
  return value;
}

function monthDate(anchor: string, months: number) {
  const date = new Date(utcDay(anchor));
  const originalDay = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
  date.setUTCDate(Math.min(originalDay, date.getUTCDate()));
  return dayString(date.valueOf());
}

function monthDistance(a: string, b: string) {
  return (Number(b.slice(0,4)) - Number(a.slice(0,4))) * 12 + Number(b.slice(5,7)) - Number(a.slice(5,7));
}

function dateAt(terms: RecurringTerms, step: number) {
  return terms.cadence === "weekly" ? shiftDay(terms.firstDue,step * 7) : monthDate(terms.firstDue,step);
}

function stepAt(terms: RecurringTerms, day: string) {
  const offset = terms.cadence === "weekly"
    ? Math.floor((utcDay(day) - utcDay(terms.firstDue)) / (7 * DAY))
    : monthDistance(terms.firstDue,day);
  return Math.max(0,offset);
}

export function isRecurringTerms(value: unknown): value is RecurringTerms {
  if (typeof value !== "object" || value === null) return false;
  const terms = value as Partial<RecurringTerms>;
  return (terms.recipient === "lake-cafe" || terms.recipient === "corner-books") &&
    (terms.cadence === "weekly" || terms.cadence === "monthly") &&
    typeof terms.amount === "number" && Number.isSafeInteger(terms.amount) && terms.amount > 0 &&
    typeof terms.firstDue === "string";
}

export function validateRecurringTerms(terms: RecurringTerms, earliest: string, currentAnchor?: string) {
  if (!isRecurringTerms(terms)) throw new Error("Choose an eligible demo recipient and recurrence.");
  validateAmount(terms.amount);
  const firstDue = scenarioDay(terms.firstDue);
  if (firstDue < earliest && firstDue !== currentAnchor) throw new Error("Choose a first due date on or after " + earliest + ".");
  return { recipient:terms.recipient, amount:terms.amount, cadence:terms.cadence, firstDue };
}

export function endFutureRevision(rule: RecurringRule, cutoff: string) {
  const latest = rule.revisions.at(-1);
  if (!latest || latest.until) return;
  if (latest.from >= cutoff) rule.revisions.pop();
  else latest.until = cutoff;
}

function occurrence(rule: RecurringRule, terms: RecurringTerms, dueDate: string, today: string, transactionId?: string): RecurringOccurrence {
  const status = transactionId ? "paid" : rule.status === "cancelled" ? "cancelled"
    : dueDate === today ? "due" : dueDate < today ? "overdue" : "upcoming";
  return { id:rule.id + ":" + dueDate, ruleId:rule.id, dueDate, recipient:terms.recipient,
    amount:terms.amount, cadence:terms.cadence, status, ...(transactionId ? {transactionId} : {}) };
}

export function recurringOccurrence(snapshot: LedgerSnapshot, key: string): RecurringOccurrence | undefined {
  const separator = key.lastIndexOf(":");
  const dueDate = key.slice(separator + 1);
  const rule = snapshot.recurringRules.find(candidate=>candidate.id === key.slice(0,separator));
  if (!rule || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || dueDate > LAST_SCENARIO_DAY || !Number.isFinite(utcDay(dueDate))) return undefined;
  const revision = rule.revisions.find(candidate=>dueDate >= candidate.from && (!candidate.until || dueDate < candidate.until));
  if (!revision || dateAt(revision,stepAt(revision,dueDate)) !== dueDate) return undefined;
  const paid = snapshot.transactions.find(row=>row.kind === "recurring-payment" && row.sourceId === key);
  return occurrence(rule,revision,dueDate,snapshot.scenarioDay,paid?.id);
}

export function recurringOccurrences(snapshot: LedgerSnapshot, horizonDays = 30): RecurringOccurrence[] {
  const today = snapshot.scenarioDay;
  const requested = shiftDay(today,horizonDays);
  const horizon = requested < LAST_SCENARIO_DAY ? requested : LAST_SCENARIO_DAY;
  const paid = new Map(snapshot.transactions.filter(tx=>tx.kind === "recurring-payment").map(tx=>[tx.sourceId,tx.id]));
  const entries: RecurringOccurrence[] = [];
  for (const rule of snapshot.recurringRules) {
    for (const revision of rule.revisions) {
      for (let index = stepAt(revision,revision.from); ; index++) {
        const due = dateAt(revision,index);
        if (due > horizon || (revision.until && due >= revision.until)) break;
        if (due >= revision.from) entries.push(occurrence(rule,revision,due,today,paid.get(rule.id + ":" + due)));
      }
    }
  }
  return entries.sort((a,b)=>a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
}
