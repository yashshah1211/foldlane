import { SELF_ID } from "./demo";
import type { LedgerSnapshot, Transaction } from "./ledger";
import { addPaise } from "./money";

export const EXPENSE_CATEGORIES = ["dining", "shopping", "transport", "household", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type SpendingCategory = ExpenseCategory | "transfers";
export type SpendingView = "personal" | "gross";
export const CATEGORY_LABELS: Record<SpendingCategory, string> = {
  dining: "Dining",
  shopping: "Shopping",
  transport: "Transport",
  household: "Household",
  other: "Other spending",
  transfers: "Transfers",
};

export interface SpendingDateRange {
  from?: string;
  to?: string;
}

export interface SpendingEntry {
  id: string;
  title: string;
  date: string;
  category: SpendingCategory;
  personal: number;
  gross: number;
  transactionId?: string;
  expense?: { groupId: string; paymentId: string; total: number };
}

const localDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});

export function spendingDay(timestamp: string) {
  const parts = localDay.formatToParts(new Date(timestamp));
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-");
}

export function offsetSpendingDay(iso: string, days: number) {
  const date = new Date(iso + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function expenseCategory(transaction: Pick<Transaction,"category"|"payment"|"party">): ExpenseCategory {
  if (transaction.category) return transaction.category;
  if (transaction.payment?.contactId === "lake-cafe" || transaction.party === "Lake Café") return "dining";
  if (transaction.payment?.contactId === "corner-books" || transaction.party === "Corner Books") return "shopping";
  return "other";
}

/** Financial sources for both reporting views. Reimbursements and cash transfers with
 * no expenditure classification never change a previously assigned personal share. */
export function spendingEntries(snapshot: LedgerSnapshot, range: SpendingDateRange = {}): SpendingEntry[] {
  const expenses = new Map(snapshot.expenses.map(expense => [expense.paymentId, expense]));
  const entries: SpendingEntry[] = [];
  for (const tx of snapshot.transactions) {
    if (tx.kind !== "purchase" && tx.kind !== "recurring-payment" && tx.kind !== "transfer-out" && tx.kind !== "settlement-out") continue;
    const linked = expenses.get(tx.id);
    const associated = linked && { groupId: linked.groupId, paymentId: linked.paymentId, total: linked.total };
    const date = spendingDay(tx.at);
    if (tx.kind === "purchase" || tx.kind === "recurring-payment") {
      entries.push({
        id: tx.id, title: tx.party, date, category: linked?.category ?? expenseCategory(tx), gross: tx.amount,
        personal: linked ? linked.shares.find(share => share.member === SELF_ID)?.amount ?? 0 : tx.amount,
        transactionId: tx.id, ...(associated ? { expense: associated } : {}),
      });
    } else if (tx.kind === "transfer-out") {
      entries.push({ id: tx.id, title: tx.party, date, category: "transfers", gross: tx.amount, personal: 0, transactionId: tx.id });
    } else if (tx.kind === "settlement-out") {
      const expense = tx.sourceId ? expenses.get(tx.sourceId) : undefined;
      entries.push({
        id: tx.id, title: expense ? "Repayment for " + expense.name : tx.party, date,
        category: expense?.category ?? "other", gross: tx.amount, personal: 0, transactionId: tx.id,
        ...(expense ? { expense: { groupId: expense.groupId, paymentId: expense.paymentId, total: expense.total } } : {}),
      });
    }
  }
  for (const expense of snapshot.expenses) {
    if (expense.payer === SELF_ID) continue;
    const personal = expense.shares.find(share => share.member === SELF_ID)?.amount ?? 0;
    if (!personal) continue;
    entries.push({
      id: expense.paymentId, title: expense.name, date: spendingDay(expense.at), category: expense.category, gross: 0, personal,
      expense: { groupId: expense.groupId, paymentId: expense.paymentId, total: expense.total },
    });
  }
  return entries
    .filter(entry => (!range.from || entry.date >= range.from) && (!range.to || entry.date <= range.to))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function spendingTotals(snapshot: LedgerSnapshot, range?: SpendingDateRange) {
  return sumSpending(spendingEntries(snapshot, range));
}

export function sumSpending(entries: readonly SpendingEntry[]) {
  return entries.reduce((totals, entry) => ({
    grossOutflow: addPaise(totals.grossOutflow, entry.gross),
    personalExpenditure: addPaise(totals.personalExpenditure, entry.personal),
  }), { grossOutflow: 0, personalExpenditure: 0 });
}

export function spendingCategories(entries: readonly SpendingEntry[], view: SpendingView) {
  const totals = new Map<SpendingCategory, number>();
  for (const row of entries) {
    if (row[view]) totals.set(row.category, addPaise(totals.get(row.category) ?? 0, row[view]));
  }
  return [...totals].map(([category, amount]) => ({category, amount}))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
}

export function spendingTrend(entries: readonly SpendingEntry[], view: SpendingView) {
  const dated = entries.filter(entry => entry[view]);
  const days = dated.map(entry => entry.date).sort();
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return [];
  // Daily values for short spans. A long span uses truthful monthly buckets.
  const monthly = first < offsetSpendingDay(last, -13);
  const totals = new Map<string, number>();
  for (const row of dated) {
    const period = monthly ? row.date.slice(0, 7) : row.date;
    totals.set(period, addPaise(totals.get(period) ?? 0, row[view]));
  }
  return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([period, amount]) => ({period, amount}));
}
