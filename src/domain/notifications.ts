import { activityEvents } from "./activity";
import { expenseBreakdown, MERCHANTS, type LedgerSnapshot } from "./ledger";
import { addPaise } from "./money";
import { recurringLink, recurringOccurrences } from "./recurring";

export type NotificationCategory = "payments" | "requests" | "spaces" | "savings" | "recurring" | "rewards";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  at: string;
  category: NotificationCategory;
  href?: string;
}

const formatMoney = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
const money = (amount: number) => formatMoney.format(amount / 100);
const record = (area: string, id: string) => "/" + area + "/detail/?id=" + encodeURIComponent(id);
const space = (group: string, expense: string) => record("spaces",group) + "&expense=" + encodeURIComponent(expense);
const awardHref = (id: string) => "/rewards/?award=" + encodeURIComponent(id);

export function notificationFeed(snapshot: LedgerSnapshot): NotificationItem[] {
  const transactions = new Map(snapshot.transactions.map(row=>[row.id,row]));
  const expenses = new Map(snapshot.expenses.map(expense=>[expense.paymentId,expense]));
  const settled = new Map<string,number>();
  const outcomes = new Map<string,boolean>();
  for (const tx of snapshot.transactions) {
    if ((tx.kind !== "reimbursement" && tx.kind !== "settlement-out") || !tx.sourceId) continue;
    const expense = expenses.get(tx.sourceId);
    if (!expense) continue;
    const breakdown = expenseBreakdown(expense);
    const total = tx.kind === "reimbursement" ? breakdown.originallyOwed : breakdown.personalShare;
    const cumulative = addPaise(settled.get(tx.sourceId) ?? 0,tx.amount);
    settled.set(tx.sourceId,cumulative);
    outcomes.set(tx.id,cumulative >= total);
  }
  const feed: NotificationItem[] = activityEvents(snapshot).map(event=>{
    const base = {id:event.id,title:event.title,message:event.message,at:event.at};
    const tx = event.transactionId ? transactions.get(event.transactionId) : undefined;
    const activity = event.transactionId ? record("activity",event.transactionId) : undefined;
    const amount = tx ? money(tx.amount) + " · " + event.message : event.message;
    if (event.requestId) return {...base,category:"requests",href:activity ?? "/?requests=1"};
    if (event.expenseId && event.spaceId) return {...base,category:"spaces",href:space(event.spaceId,event.expenseId)};
    if (event.kind === "reimbursement" || event.kind === "share-paid") {
      const full = tx && outcomes.get(tx.id);
      const title = event.kind === "share-paid" ? full ? "Shared expense settled" : "Partial share payment"
        : full ? "Reimbursement complete" : "Partial reimbursement received";
      return {...base,title,message:amount,category:"spaces",href:activity};
    }
    if (event.kind === "goal-funded" || event.kind === "goal-withdrawal") {
      return {...base,message:amount,category:"savings",href:tx?.sourceId ? record("goals",tx.sourceId) : activity};
    }
    if (event.kind === "cashback") return {...base,message:amount,category:"rewards",href:activity};
    if (event.kind === "recurring-paid") return {...base,message:amount,category:"recurring",href:activity};
    return {...base,message:amount,category:"payments",href:activity};
  });
  const expenseDates = new Map(feed.filter(item=>item.category === "spaces").map(item=>[item.id,item.at]));
  for (const expense of snapshot.expenses) {
    const originallyOwed = expenseBreakdown(expense).originallyOwed;
    if (!originallyOwed) continue;
    feed.push({id:"reimbursement-open:"+expense.paymentId,title:"Reimbursement expected",
      message:money(originallyOwed)+" originally owed for "+expense.name+". Open the expense for the current balance.",
      at:expenseDates.get("expense-recorded:"+expense.paymentId) ?? expense.at,
      category:"spaces",href:space(expense.groupId,expense.paymentId)});
  }
  for (const request of snapshot.requests) {
    if (request.status === "open") continue;
    feed.push({id:"request-open:"+request.id,title:"Request sent",message:money(request.amount)+" requested from "+request.party,
      at:request.createdAt,category:"requests",href:"/?requests=1"});
  }
  for (const goal of snapshot.goalCompletions) {
    feed.push({id:"goal-complete:"+goal.id,title:"Savings goal reached",message:goal.name,at:goal.at,
      category:"savings",href:record("goals",goal.goalId)});
  }
  for (const award of snapshot.awards) {
    const tx = transactions.get(award.paymentId);
    if (!tx) continue;
    feed.push({id:"reward-earned:"+award.id,title:"Cashback earned",message:money(award.amount)+" · "+tx.party,
      at:tx.at,category:"rewards",href:awardHref(award.id)});
  }
  const occurrences = recurringOccurrences(snapshot,0);
  const dueById = new Map(occurrences.map(item=>[item.id,item]));
  if (snapshot.notificationReminders) {
    for (const due of occurrences) {
      if (due.status === "upcoming") continue;
      feed.push({id:"recurring-due:"+due.id,title:"Recurring payment due",
        message:money(due.amount)+" · "+MERCHANTS[due.recipient], at:due.dueDate+"T00:00:00+05:30",
        category:"recurring",href:recurringLink(due.ruleId,due.id)});
    }
  }
  for (const intent of snapshot.intents) {
    if (intent.status !== "failed") continue;
    const at = intent.resolvedAt ?? intent.createdAt;
    if (!at) continue;
    const base = {id:"payment-failed:"+intent.id,at,message:intent.reason ?? "The simulated payment could not be completed."};
    if (intent.command.kind === "execute-recurring") {
      const due = dueById.get(intent.command.occurrenceId);
      feed.push({...base,title:"Recurring payment failed",category:"recurring",href:due ? recurringLink(due.ruleId,due.id) : "/recurring/"});
    } else if (intent.command.kind === "purchase" || intent.command.kind === "transfer") {
      feed.push({...base,title:"Payment failed",category:"payments",href:record("activity",intent.id)});
    }
  }
  return feed.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id));
}
