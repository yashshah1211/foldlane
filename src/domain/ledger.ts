import { addPaise, allocateEqually, validateAmount } from "./money";
import { cleanDemoNote, DEMO_IDENTITIES, PRIORITIES, resolveContactId, SELF_ID, WALLET_PRESETS, type DemoProfile, type Priority, type TransferRail, type WalletPreset } from "./demo";
import { expenseCategory, EXPENSE_CATEGORIES, spendingDay, spendingTotals, type ExpenseCategory } from "./spending";
import { endFutureRevision, recurringOccurrence, scenarioDay, shiftDay, validateRecurringTerms, type RecurringRule, type RecurringTerms } from "./recurring";
import { cashbackAmount, cashbackEligibility, CASHBACK_OFFER } from "./rewards";

export const MIRA = SELF_ID;
export const MERCHANTS = { "lake-cafe": "Lake Café", "corner-books": "Corner Books" } as const;
export type Command =
  | { kind: "purchase"; amount: number; merchant: keyof typeof MERCHANTS; rail?: "qr"; note?: string }
  | { kind: "transfer"; amount: number; contactId: string; rail: TransferRail; note?: string }
  | { kind: "request"; amount: number; contactId: string; note?: string }
  | { kind: "settle-request" | "cancel-request"; requestId: string }
  | { kind: "onboard"; identityId: string; preset: WalletPreset | "keep"; priority: Priority }
  | { kind: "preferences"; priority: Priority }
  | { kind: "split"; paymentId: string; groupId: string; members?: string[]; custom?: Allocation[]; name?: string }
  | { kind: "peer-expense"; groupId: string; name: string; payer: string; amount: number; category: ExpenseCategory; members: string[]; custom?: Allocation[]; date?: string }
  | { kind: "reimburse" | "settle-expense"; paymentId: string; member: string; amount: number; expectedSettled?: number }
  | { kind: "contribute" | "withdraw"; goalId: string; amount: number; repaymentId?: string; review?: GoalMovementReview }
  | { kind: "claim"; awardId: string }
  | { kind: "create-group"; name: string; members?: string[] }
  | { kind: "edit-group"; groupId: string; name: string; members: string[] }
  | { kind: "create-goal"; name: string; target: number; targetDate?: string }
  | { kind: "edit-goal"; goalId: string; name: string; target: number; targetDate?: string }
  | { kind: "close-goal"; goalId: string; release: boolean; expectedBalance?: number }
  | { kind: "advance-day"; day: string }
  | { kind: "create-recurring"; terms: RecurringTerms }
  | { kind: "edit-recurring"; ruleId: string; terms: RecurringTerms }
  | { kind: "change-recurring"; ruleId: string; action: "pause" | "resume" | "cancel" }
  | { kind: "execute-recurring"; occurrenceId: string };

export interface Intent {
  id: string;
  command: Command;
  status: "review" | "committed" | "cancelled" | "failed";
  createdAt?: string;
  reference?: string;
  reason?: string;
  resolvedAt?: string;
}

export interface Posting { account: string; delta: number }
export type TransactionKind = "opening" | "purchase" | "transfer-in" | "transfer-out" | "reimbursement" | "settlement-out" | "goal-contribution" | "goal-withdrawal" | "cashback" | "recurring-payment";
export interface PaymentFacts {
  readonly rail: "merchant" | "qr" | TransferRail | "request" | "recurring";
  readonly contactId: string;
  readonly handle?: string;
  readonly walletName?: string;
}
export interface Transaction {
  id: string;
  kind: TransactionKind;
  amount: number;
  party: string;
  at: string;
  status: "completed";
  postings: readonly Posting[];
  sourceId?: string;
  readonly payment?: PaymentFacts;
  readonly note?: string;
  readonly repaymentId?: string;
  readonly category?: ExpenseCategory;
}
export interface MoneyRequest {
  id: string;
  contactId: string;
  party: string;
  amount: number;
  createdAt: string;
  expiresAt: string;
  status: "open" | "paid" | "cancelled" | "expired";
  transactionId?: string;
  resolvedAt?: string;
  readonly note?: string;
}
export interface Allocation { member: string; amount: number }
export interface Share extends Allocation { settled: number }
export interface Expense {
  paymentId: string;
  groupId: string;
  name: string;
  payer: string;
  total: number;
  at: string;
  category: ExpenseCategory;
  shares: Share[];
}
export interface SavingsGoal { id: string; name: string; target: number; targetDate?: string; closed?: boolean }
export interface GoalMovementReview { available: number; allocated: number; target: number }
export interface LedgerSnapshot {
  walletId: string;
  generation: number;
  revision: number;
  transactions: Transaction[];
  profile: DemoProfile;
  requests: MoneyRequest[];
  groups: { id: string; name: string; members: string[] }[];
  goals: SavingsGoal[];
  expenses: Expense[];
  awards: { id: string; paymentId: string; amount: number; creditId?: string }[];
  intents: Intent[];
  scenarioDay: string;
  recurringRules: RecurringRule[];
  readNotifications: string[];
  notificationReminders: boolean;
  goalCompletions: {id:string; goalId:string; name:string; at:string}[];
}

export function movement(id: string, kind: TransactionKind, amount: number, party: string, at: string, debit: string, credit: string, sourceId?: string, payment?: PaymentFacts, note?: string): Transaction {
  validateAmount(amount);
  if (debit === credit) throw new Error("A movement requires two distinct accounts.");
  return {
    id, kind, amount, party, at, status: "completed",
    postings: [{ account: debit, delta: -amount }, { account: credit, delta: amount }],
    ...(sourceId ? { sourceId } : {}),
    ...(payment ? { payment } : {}),
    ...(note ? { note } : {}),
  };
}

export function balance(snapshot: LedgerSnapshot, account: string) {
  return snapshot.transactions.reduce((total, tx) => tx.postings.reduce(
    (sum, leg) => leg.account === account ? addPaise(sum, leg.delta) : sum, total), 0);
}

// Lives only for one replay. Both replay and direct commands still validate the same postings.
export function replayBalances(transactions: readonly Transaction[]) {
  const amounts = new Map<string,number>();
  function apply(transaction: Transaction, direction: 1 | -1 = 1) {
    for (const leg of transaction.postings) {
      if (leg.account !== "external") amounts.set(leg.account,addPaise(get(leg.account),direction * leg.delta));
    }
  }
  function get(account: string) { return amounts.get(account) ?? 0; }
  for (const transaction of transactions) apply(transaction);
  return { get,apply };
}

export function outstandingReimbursements(snapshot: LedgerSnapshot) {
  return snapshot.expenses.reduce((sum, expense)=>addPaise(sum,expenseBreakdown(expense).outstanding),0);
}

export function totals(snapshot: LedgerSnapshot) {
  const available = balance(snapshot, "available");
  const saved = snapshot.goals.reduce((sum, goal) => addPaise(sum, balance(snapshot, goal.id)), 0);
  let reimbursements = 0, cashback = 0;
  for (const tx of snapshot.transactions) {
    if (tx.kind === "reimbursement") reimbursements = addPaise(reimbursements, tx.amount);
    if (tx.kind === "cashback") cashback = addPaise(cashback, tx.amount);
  }
  const receivables = outstandingReimbursements(snapshot);
  // The foundation models seed capital, reimbursements and cashback. None is earned income.
  return { available, saved, wallet: addPaise(available, saved), ...spendingTotals(snapshot), receivables, reimbursements, cashback, income: 0 };
}

export function expenseBreakdown(expense: Expense) {
  const self = expense.shares.find(share => share.member === MIRA);
  const owed = expense.payer === MIRA ? expense.shares.filter(share => share.member !== MIRA) : [];
  const originallyOwed = owed.reduce((sum, share) => addPaise(sum, share.amount), 0);
  const repaid = owed.reduce((sum, share) => addPaise(sum, share.settled), 0);
  const outstanding = originallyOwed - repaid;
  const payable = expense.payer !== MIRA && self ? self.amount - self.settled : 0;
  const status = outstanding + payable === 0 ? "settled" : repaid + (expense.payer !== MIRA ? self?.settled ?? 0 : 0) > 0 ? "partial" : "outstanding";
  return { personalShare:self?.amount ?? 0, originallyOwed, repaid, outstanding, payable, status } as const;
}

export function allocateExpense(total: number, members: readonly string[], custom?: readonly Allocation[]): Allocation[] {
  const equal = allocateEqually(total, members);
  if (!custom) return equal;
  if (custom.length !== equal.length || new Set(custom.map(share => share.member)).size !== equal.length ||
    custom.some(share => !members.includes(share.member) || !Number.isSafeInteger(share.amount) || share.amount < 0)) {
    throw new Error("Enter one nonnegative amount for each selected participant.");
  }
  if (custom.reduce((sum, share) => addPaise(sum, share.amount),0) !== total) {
    throw new Error("Custom shares must add up to the exact payment amount.");
  }
  return [...custom].sort((a,b)=>a.member.localeCompare(b.member));
}

export function demoDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Choose a valid calendar date.");
  const parsed = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(parsed.valueOf()) || !parsed.toISOString().startsWith(value)) throw new Error("Choose a valid calendar date.");
  return value;
}

function spaceMembers(members: readonly string[]) {
  if (!members.includes(MIRA) || members.some(member=>member!==MIRA && !resolveContactId(member)) || new Set(members).size!==members.length) {
    throw new Error("Choose distinct demo participants and keep yourself in the space.");
  }
  return [...members].sort();
}

function validatedName(name: string) {
  if (typeof name !== "string" || !name.trim() || name.trim().length > 48) {
    throw new Error("Enter a demo name of 1–48 characters.");
  }
  return name.trim();
}

export function expireRequests(requests: MoneyRequest[], at: string) {
  for (const request of requests) {
    if (request.status === "open" && request.expiresAt <= at) request.status = "expired";
  }
}

// The caller owns this freshly reconstructed snapshot inside a repository transaction.
// A rejected command is discarded together with the temporary projection.
export function applyCommand(snapshot: LedgerSnapshot, command: Command, intentId: string, at: string,
  balances?: ReturnType<typeof replayBalances>): string {
  const id = "record-" + intentId;
  const currentBalance = (account: string)=>balances ? balances.get(account) : balance(snapshot,account);
  const post = (kind: TransactionKind, amount: number, party: string, debit: string, credit: string, sourceId?: string, payment?: PaymentFacts, note?: string, repaymentId?: string) => {
    validateAmount(amount);
    if (debit !== "external" && currentBalance(debit) < amount) throw new Error("Insufficient available funds.");
    if (credit !== "external") addPaise(currentBalance(credit), amount);
    const transaction = {...movement(id, kind, amount, party, at, debit, credit, sourceId, payment, cleanDemoNote(note)),
      ...(repaymentId ? { repaymentId } : {})};
    snapshot.transactions.push(transaction);
    balances?.apply(transaction);
    return id;
  };
  switch (command.kind) {
    case "purchase": {
      if (!Object.hasOwn(MERCHANTS, command.merchant)) throw new Error("Select a demo merchant.");
      const payment: PaymentFacts | undefined = command.rail === "qr"
        ? { rail: "qr", contactId: command.merchant, walletName: snapshot.profile.name }
        : undefined;
      post("purchase", command.amount, MERCHANTS[command.merchant], "available", "external", undefined, payment, command.note);
      const awardAmount = cashbackAmount(command.amount);
      if (awardAmount && cashbackEligibility(snapshot,command.merchant,at) === "available") {
        snapshot.awards.push({ id:CASHBACK_OFFER.id, paymentId:id, amount:awardAmount });
      }
      return id;
    }
    case "transfer": {
      const peer = resolveContactId(command.contactId);
      if (!peer) throw new Error("Choose a demo contact.");
      const facts: PaymentFacts = { rail: command.rail, contactId: peer.id, handle: peer.handle, walletName: snapshot.profile.name };
      if (command.rail === "simulated-incoming") {
        return post("transfer-in", command.amount, peer.name, "external", "available", undefined, facts, command.note);
      }
      if (command.rail !== "contact" && command.rail !== "upi") throw new Error("Choose a demo payment method.");
      return post("transfer-out", command.amount, peer.name, "available", "external", undefined, facts, command.note);
    }
    case "request": {
      const peer = resolveContactId(command.contactId);
      if (!peer) throw new Error("Choose a demo contact.");
      validateAmount(command.amount);
      const expiresAt = new Date(Date.parse(at) + 7 * 24 * 60 * 60 * 1000).toISOString();
      const note = cleanDemoNote(command.note);
      snapshot.requests.push({ id, contactId: peer.id, party: peer.name, amount: command.amount, createdAt: at, expiresAt, status: "open", ...(note ? { note } : {}) });
      return id;
    }
    case "settle-request":
    case "cancel-request": {
      const request = snapshot.requests.find(item => item.id === command.requestId);
      if (!request) throw new Error("This local request could not be found.");
      if (command.kind === "settle-request" && request.status === "paid" && request.transactionId) return request.transactionId;
      if (command.kind === "cancel-request" && request.status === "cancelled") return request.id;
      if (request.status !== "open" || request.expiresAt <= at) throw new Error("This request is no longer open.");
      if (command.kind === "cancel-request") {
        request.status = "cancelled";
        request.resolvedAt = at;
        return request.id;
      }
      const peer = resolveContactId(request.contactId);
      if (!peer) throw new Error("The demo payer is unavailable.");
      request.transactionId = post("transfer-in", request.amount, request.party, "external", "available", request.id,
        { rail: "request", contactId: peer.id, handle: peer.handle, walletName: snapshot.profile.name }, request.note);
      request.status = "paid";
      request.resolvedAt = at;
      return request.transactionId;
    }
    case "onboard": {
      const identity = DEMO_IDENTITIES.find(item => item.id === command.identityId);
      if (!identity || !PRIORITIES.includes(command.priority)) throw new Error("Choose a demo identity and priority.");
      if (snapshot.profile.completed) throw new Error("The demo profile has already been set up.");
      if (command.preset !== "keep") {
        if (!Object.hasOwn(WALLET_PRESETS, command.preset)) throw new Error("Choose an initial demo balance.");
        if (snapshot.transactions.some(tx => !tx.id.startsWith("seed-"))) {
          throw new Error("Keep the current wallet to preserve your existing activity.");
        }
        const opening = snapshot.transactions.findIndex(tx => tx.id === "seed-opening");
        const initial = snapshot.transactions[opening];
        if (!initial) throw new Error("The initial demo balance is unavailable.");
        const saved = snapshot.goals.reduce((sum,goal)=>addPaise(sum,currentBalance(goal.id)),0);
        const amount = addPaise(WALLET_PRESETS[command.preset],saved);
        if (amount !== initial.amount) {
          const replacement = movement(initial.id,initial.kind,amount,initial.party,initial.at,"external","available");
          balances?.apply(initial,-1);
          balances?.apply(replacement);
          snapshot.transactions[opening] = replacement;
        }
      }
      snapshot.profile = {
        identityId: identity.id, name: identity.name, completed: true,
        priority: command.priority, preset: command.preset === "keep" ? snapshot.profile.preset : command.preset,
      };
      return "demo-profile";
    }
    case "preferences":
      if (!PRIORITIES.includes(command.priority)) throw new Error("Choose a demo priority.");
      snapshot.profile = { ...snapshot.profile, priority: command.priority };
      return "demo-profile";
    case "create-group":
      snapshot.groups.push({ id, name: validatedName(command.name), members: spaceMembers(command.members ?? [MIRA, "02", "03"]) });
      return id;
    case "edit-group": {
      const group = snapshot.groups.find(item => item.id === command.groupId);
      if (!group) throw new Error("Choose an existing space.");
      group.name = validatedName(command.name);
      group.members = spaceMembers(command.members);
      return group.id;
    }
    case "create-goal":
      validateAmount(command.target);
      snapshot.goals.push({ id, name: validatedName(command.name), target: command.target, ...(command.targetDate ? {targetDate:demoDate(command.targetDate)} : {}) });
      return id;
    case "edit-goal": {
      const goal = snapshot.goals.find(item => item.id === command.goalId);
      if (!goal || goal.closed) throw new Error("Choose an open savings goal.");
      validateAmount(command.target);
      const allocated = currentBalance(goal.id);
      if (command.target < allocated) throw new Error("The target cannot be below current allocated savings.");
      goal.name = validatedName(command.name);
      if (allocated === command.target && allocated < goal.target) snapshot.goalCompletions.push({id,goalId:goal.id,name:goal.name,at});
      goal.target = command.target;
      if (command.targetDate) goal.targetDate = demoDate(command.targetDate);
      else delete goal.targetDate;
      return goal.id;
    }
    case "close-goal": {
      const goal = snapshot.goals.find(item => item.id === command.goalId);
      if (!goal) throw new Error("Choose an existing savings goal.");
      if (goal.closed) return goal.id;
      const allocated = currentBalance(goal.id);
      if (command.expectedBalance !== undefined && command.expectedBalance !== allocated) {
        throw new Error("Your allocation changed. Review the balance again before closing this goal.");
      }
      if (allocated > 0) {
        if (!command.release) throw new Error("Confirm that the full allocation returns to available funds.");
        post("goal-withdrawal",allocated,goal.name,goal.id,"available",goal.id);
      }
      goal.closed = true;
      return goal.id;
    }
    case "split":
    case "peer-expense": {
      const linked = command.kind === "split";
      const payment = linked ? snapshot.transactions.find(tx => tx.id === command.paymentId && tx.kind === "purchase") : undefined;
      const group = snapshot.groups.find(item => item.id === command.groupId);
      if (!group || (linked && !payment)) throw new Error("Choose an existing demo purchase and space.");
      const paymentId = payment?.id ?? id;
      if (snapshot.expenses.some(expense => expense.paymentId === paymentId)) throw new Error("This purchase is already split.");
      const members = spaceMembers(command.members ?? group.members);
      const payer = linked ? MIRA : command.payer;
      if (members.length < 2 || !members.includes(payer) || members.some(member => !group.members.includes(member)) ||
        (!linked && payer === MIRA)) throw new Error("Choose at least two current participants, including the payer.");
      const total = linked ? payment!.amount : command.amount;
      const category = linked ? expenseCategory(payment!) : command.category;
      if (!EXPENSE_CATEGORIES.includes(category)) throw new Error("Choose an expense category.");
      const name = validatedName(command.name ?? payment?.party ?? "");
      const day = !linked && command.date ? demoDate(command.date) : undefined;
      if (day && day > spendingDay(at)) throw new Error("Choose an expense date on or before the demo date.");
      const expenseTime = day ? new Date(day + "T00:00:00+05:30").toISOString() : payment?.at ?? at;
      const shares = allocateExpense(total,members,command.custom).map(share=>({...share,settled:0}));
      snapshot.expenses.push({ paymentId, groupId:group.id, name, payer, total, category, at:expenseTime, shares });
      return paymentId;
    }
    case "reimburse":
    case "settle-expense": {
      validateAmount(command.amount);
      const expense = snapshot.expenses.find(item => item.paymentId === command.paymentId);
      const share = expense?.shares.find(item => item.member === command.member);
      if (!expense || !share || share.member === expense.payer || (expense.payer !== MIRA && (share.member !== MIRA || command.kind === "reimburse"))) {
        throw new Error("Choose an outstanding share in this wallet.");
      }
      if (command.expectedSettled !== undefined && command.expectedSettled !== share.settled) {
        throw new Error("This share changed. Review the outstanding amount again.");
      }
      if (command.amount > share.amount - share.settled) throw new Error("The amount exceeds the outstanding share.");
      if (expense.payer === MIRA) {
        post("reimbursement",command.amount,resolveContactId(share.member)!.name,"external","available",command.paymentId);
      } else {
        post("settlement-out",command.amount,resolveContactId(expense.payer)!.name,"available","external",command.paymentId);
      }
      share.settled = addPaise(share.settled, command.amount);
      return id;
    }
    case "contribute":
    case "withdraw": {
      validateAmount(command.amount);
      const goal = snapshot.goals.find(item => item.id === command.goalId);
      if (!goal || goal.closed) throw new Error("Choose an open savings goal.");
      const allocated = currentBalance(goal.id);
      const available = currentBalance("available");
      if ((command.kind === "withdraw" ? allocated : available) < command.amount) throw new Error("Insufficient available funds.");
      if (command.review && (command.review.allocated !== allocated || command.review.available !== available || command.review.target !== goal.target)) {
        throw new Error("The balances or goal target changed. Open a fresh review.");
      }
      if (command.kind === "withdraw") return post("goal-withdrawal", command.amount, goal.name, goal.id, "available", goal.id);
      const remaining = goal.target - allocated;
      if (command.amount > remaining) throw new Error("The amount exceeds the remaining goal target.");
      if (command.repaymentId && !snapshot.transactions.some(tx=>tx.id === command.repaymentId && tx.kind === "reimbursement")) {
        throw new Error("This reimbursement could not be found.");
      }
      post("goal-contribution", command.amount, goal.name, "available", goal.id, goal.id, undefined, undefined, command.repaymentId);
      if (remaining === command.amount) snapshot.goalCompletions.push({id,goalId:goal.id,name:goal.name,at});
      return id;
    }
    case "advance-day": {
      const day = scenarioDay(command.day);
      if (day < snapshot.scenarioDay) throw new Error("Choose a demo date on or after today.");
      snapshot.scenarioDay = day;
      expireRequests(snapshot.requests,day + "T10:00:00+05:30");
      return day;
    }
    case "create-recurring": {
      const terms = validateRecurringTerms(command.terms,snapshot.scenarioDay);
      snapshot.recurringRules.push({ id,status:"active",terms,revisions:[{...terms,id,from:snapshot.scenarioDay}] });
      return id;
    }
    case "edit-recurring":
    case "change-recurring": {
      const rule = snapshot.recurringRules.find(item=>item.id === command.ruleId);
      if (!rule || rule.status === "cancelled") throw new Error("Choose an open recurring schedule.");
      const from = shiftDay(snapshot.scenarioDay,1);
      if (command.kind === "edit-recurring") {
        rule.terms = validateRecurringTerms(command.terms,from,rule.terms.firstDue);
        if (rule.status === "active") {
          endFutureRevision(rule,from);
          rule.revisions.push({...rule.terms,id,from});
        }
      } else if (command.action === "resume") {
        if (rule.status === "paused") {
          rule.status = "active";
          rule.revisions.push({...rule.terms,id,from});
        }
      } else {
        endFutureRevision(rule,from);
        rule.status = command.action === "pause" ? "paused" : "cancelled";
      }
      return rule.id;
    }
    case "execute-recurring": {
      const due = recurringOccurrence(snapshot,command.occurrenceId);
      if (due?.transactionId) return due.transactionId;
      if (!due || (due.status !== "due" && due.status !== "overdue")) throw new Error("This occurrence is no longer eligible to pay.");
      return post("recurring-payment",due.amount,MERCHANTS[due.recipient],"available","external",due.id,
        { rail:"recurring", contactId:due.recipient, walletName:snapshot.profile.name });
    }
    case "claim": {
      const award = snapshot.awards.find(item => item.id === command.awardId);
      if (!award) throw new Error("This payment has no eligible award.");
      if (award.creditId) return award.creditId;
      award.creditId = post("cashback", award.amount, "Lake Café cashback", "external", "available", award.paymentId);
      return award.creditId;
    }
    default:
      throw new Error("Unknown demo operation.");
  }
}
