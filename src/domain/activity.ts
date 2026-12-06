import { resolveContactId } from './demo';
import { MERCHANTS, totals, type Intent, type LedgerSnapshot, type MoneyRequest, type Transaction, type TransactionKind } from './ledger';
import { recurringOccurrence } from './recurring';
import { expenseCategory, type SpendingCategory } from './spending';

export type ActivityStatus = 'completed' | 'review' | 'failed' | 'cancelled' | 'pending' | 'expired';
export type ActivityDirection = 'incoming' | 'outgoing' | 'internal';
export type ActivityKind = TransactionKind | 'request';
type Rail = NonNullable<Transaction['payment']>['rail'];

export interface ActivityRow {
  id: string;
  kind: ActivityKind;
  party: string;
  amount: number;
  at: string;
  status: ActivityStatus;
  direction: ActivityDirection;
  handle?: string;
  rail?: Rail;
  reason?: string;
  transaction?: Transaction;
  category?: SpendingCategory;
  requestId?: string;
  expiresAt?: string;
}

export interface ActivityQuery {
  query?: string;
  type?: ActivityKind | 'all';
  category?: SpendingCategory | 'all';
  status?: ActivityStatus | 'all';
  direction?: ActivityDirection | 'all';
  sort?: 'newest' | 'oldest' | 'largest';
  from?: string;
  to?: string;
}

export interface ActivityEvent {
  id: string;
  kind: 'payment-sent' | 'payment-received' | 'request-open' | 'request-paid' | 'request-cancelled' | 'request-expired' | 'reimbursement' | 'cashback' | 'share-paid' | 'goal-funded' | 'goal-withdrawal' | 'expense-recorded' | 'recurring-paid';
  at: string;
  title: string;
  message: string;
  transactionId?: string;
  requestId?: string;
  expenseId?: string;
  spaceId?: string;
}

function transactionRow(transaction: Transaction): ActivityRow {
  const { id, kind, party, amount, at, payment } = transaction;
  const direction = kind === 'purchase' || kind === 'recurring-payment' || kind === 'transfer-out' || kind === 'settlement-out' ? 'outgoing'
    : kind === 'transfer-in' || kind === 'reimbursement' || kind === 'cashback' ? 'incoming'
    : 'internal';
  return {
    id, kind, party, amount, at, status: 'completed', direction, transaction,
    rail: payment?.rail ?? (kind === 'purchase' ? 'merchant' : undefined),
    handle: payment?.handle,
    ...(kind === 'purchase' || kind === 'recurring-payment' ? {category:expenseCategory(transaction)} : {}),
    ...(kind === 'transfer-out' ? {category:'transfers' as const} : {}),
    ...(payment?.rail === 'request' ? {requestId:transaction.sourceId} : {}),
  };
}

function requestRow(request: MoneyRequest): ActivityRow {
  const {id,party,amount,createdAt,expiresAt,status,resolvedAt} = request;
  return {id,party,amount,kind:'request',direction:'incoming',at:resolvedAt ?? (status === 'expired' ? expiresAt : createdAt),
    status:status === 'open' ? 'pending' : status === 'paid' ? 'completed' : status,
    handle:resolveContactId(request.contactId)?.handle,requestId:id,expiresAt};
}

function attemptRow(intent: Intent, snapshot: LedgerSnapshot): ActivityRow | undefined {
  if (intent.status === 'committed') return undefined;
  const { command } = intent;
  const base = {
    id: intent.id, status: intent.status, at: intent.resolvedAt ?? intent.createdAt ?? '', reason: intent.reason,
  };
  if (command.kind === 'purchase') {
    return {
      ...base, kind: 'purchase', direction: 'outgoing',
      amount: command.amount, party: MERCHANTS[command.merchant], rail: command.rail ?? 'merchant',
      category:expenseCategory({party:MERCHANTS[command.merchant]}),
    };
  }
  if (command.kind === 'execute-recurring' && intent.status === 'failed') {
    const occurrence = recurringOccurrence(snapshot,command.occurrenceId);
    if (occurrence) return {...base, kind:'recurring-payment', direction:'outgoing', rail:'recurring',
      amount:occurrence.amount, party:MERCHANTS[occurrence.recipient],category:expenseCategory({party:MERCHANTS[occurrence.recipient]})};
  }
  if (command.kind !== 'transfer') return undefined;
  const contact = resolveContactId(command.contactId);
  const incoming = command.rail === 'simulated-incoming';
  return {
    ...base, kind: incoming ? 'transfer-in' : 'transfer-out',
    direction: incoming ? 'incoming' : 'outgoing',
    party: contact?.name ?? 'Demo contact', amount: command.amount, handle: contact?.handle, rail: command.rail,
    ...(incoming ? {} : {category:'transfers' as const}),
  };
}

function newest(a: { at: string; id: string }, b: { at: string; id: string }) {
  const timeA = Date.parse(a.at) || 0;
  const timeB = Date.parse(b.at) || 0;
  return timeB - timeA || (a.id === b.id ? 0 : a.id < b.id ? 1 : -1);
}

function oldest(a: ActivityRow, b: ActivityRow) {
  return a.at && b.at ? newest(b, a) : newest(a, b);
}

const dayInMilliseconds = 86_400_000;

function normalized(text: string) {
  return text.trim().normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

export function activityRows(snapshot: LedgerSnapshot) {
  const attempts = snapshot.intents.map(intent=>attemptRow(intent,snapshot)).filter(row=>row!==undefined);
  const expenses = new Map(snapshot.expenses.map(expense=>[expense.paymentId,expense.category]));
  const transactions = snapshot.transactions.map(tx=>{
    const row=transactionRow(tx);
    if (tx.kind === 'settlement-out') row.category = expenses.get(tx.sourceId ?? '') ?? 'other';
    if (tx.kind === 'purchase') row.category = expenses.get(tx.id) ?? row.category;
    return row;
  });
  const requests=snapshot.requests.filter(request=>request.status!=='paid').map(requestRow);
  return [...transactions,...attempts,...requests].sort(newest);
}

export function filterActivity(records: readonly ActivityRow[], options: ActivityQuery = {}) {
  const input = normalized(options.query ?? '');
  const from = options.from ? Date.parse(options.from + 'T00:00:00+05:30') : -Infinity;
  const to = options.to ? Date.parse(options.to + 'T00:00:00+05:30') + dayInMilliseconds : Infinity;
  const results = records.filter(row => {
    if (options.type && options.type !== 'all' && row.kind !== options.type && !(options.type === 'request' && row.requestId)) return false;
    if (options.category && options.category !== 'all' && row.category !== options.category) return false;
    if (options.status && options.status !== 'all' && row.status !== options.status) return false;
    if (options.direction && options.direction !== 'all' && row.direction !== options.direction) return false;
    if ((options.from || options.to) && !(Date.parse(row.at) >= from && Date.parse(row.at) < to)) return false;
    return !input || [row.party,row.id,row.handle,row.rail,row.kind,row.requestId].some(value=>value && normalized(value).includes(input));
  });
  if (options.sort === 'largest') return results.sort((a, b) => b.amount - a.amount || newest(a, b));
  return options.sort === 'oldest' ? results.sort(oldest) : results;
}

export function queryActivity(snapshot: LedgerSnapshot, options: ActivityQuery = {}) {
  return filterActivity(activityRows(snapshot),options);
}

export function findActivity(snapshot: LedgerSnapshot, id: string) {
  const transaction = snapshot.transactions.find(tx => tx.id === id);
  if (transaction) return transactionRow(transaction);
  const request = snapshot.requests.find(item=>item.id===id);
  if (request) {
    const payment = request.transactionId && snapshot.transactions.find(tx=>tx.id===request.transactionId);
    return payment ? transactionRow(payment) : requestRow(request);
  }
  const intent = snapshot.intents.find(candidate => candidate.id === id);
  return intent ? attemptRow(intent,snapshot) : undefined;
}

const transactionEvents = {
  purchase: ['payment-sent', 'Payment sent'],
  'transfer-out': ['payment-sent', 'Payment sent'],
  'transfer-in': ['payment-received', 'Payment received'],
  reimbursement: ['reimbursement', 'Reimbursement received'],
  'settlement-out': ['share-paid', 'Shared expense paid'],
  'goal-contribution': ['goal-funded', 'Moved to savings'],
  'goal-withdrawal': ['goal-withdrawal', 'Returned from savings'],
  cashback: ['cashback', 'Cashback received'],
  'recurring-payment': ['recurring-paid', 'Recurring payment completed'],
} as const;

const requestEvents = {
  open: ['request-open', 'Request sent'],
  paid: ['request-paid', 'Request paid'],
  cancelled: ['request-cancelled', 'Request cancelled'],
  expired: ['request-expired', 'Request expired'],
} as const;

export function activityEvents(snapshot: LedgerSnapshot): ActivityEvent[] {
  const events: ActivityEvent[] = [];
  const requestPayments = new Set(snapshot.requests.map(request => request.transactionId));
  const byId = new Map(snapshot.transactions.map(transaction => [transaction.id, transaction]));
  for (const transaction of snapshot.transactions) {
    // A paid request already has a receipt-linked event for this same posting.
    if (transaction.id.startsWith('seed-') || requestPayments.has(transaction.id) || !(transaction.kind in transactionEvents)) continue;
    const [kind, title] = transactionEvents[transaction.kind as keyof typeof transactionEvents];
    events.push({
      id: kind + ':' + transaction.id, kind, title,
      at: transaction.at, message: transaction.party, transactionId: transaction.id,
    });
  }
  for (const expense of snapshot.expenses) {
    const at = snapshot.intents.find(intent=>intent.status==='committed' &&
      (intent.command.kind==='peer-expense' || intent.command.kind==='split') && intent.reference===expense.paymentId)?.createdAt ?? expense.at;
    events.push({id:'expense-recorded:'+expense.paymentId,kind:'expense-recorded',at,title:'Shared expense recorded',
      message:expense.name,spaceId:expense.groupId,expenseId:expense.paymentId});
  }
  for (const request of snapshot.requests) {
    const [kind, title] = requestEvents[request.status];
    const payment = request.transactionId ? byId.get(request.transactionId) : undefined;
    events.push({
      id: kind + ':' + request.id, kind, title,
      at: payment?.at ?? request.resolvedAt ?? (request.status === 'expired' ? request.expiresAt : request.createdAt),
      message: request.party, requestId: request.id, transactionId: payment?.id,
    });
  }
  return events.sort(newest);
}

export function dashboard(snapshot: LedgerSnapshot) {
  const rows = snapshot.transactions.map(transactionRow).sort(newest);
  return {
    ...totals(snapshot),
    recent: rows.slice(0, 4),
    incoming: rows.filter(row => row.direction === 'incoming'),
    outgoing: rows.filter(row => row.direction === 'outgoing'),
    events: activityEvents(snapshot),
  };
}
