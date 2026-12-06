"use client";

import { useId,useMemo,useState } from "react";
import Link from "next/link";
import { Search, SlidersHorizontal } from "lucide-react";
import { activityRows, filterActivity, findActivity, type ActivityDirection, type ActivityKind, type ActivityQuery, type ActivityRow, type ActivityStatus } from "../domain/activity";
import { MIRA, type LedgerSnapshot, type Transaction } from "../domain/ledger";
import { recurringLink } from "../domain/recurring";
import { CATEGORY_LABELS } from "../domain/spending";
import ReceiptActions from "../platform/ReceiptActions";
import { hasPaymentReceipt, receiptFields } from "../platform/receipt";
import { FoldMark } from "./brand";
import { Icon, type IconName } from "./icons";
import { Action, Field, Pair, SelectField } from "./primitives";
import { RecordPageControls,recordsPerPage } from "./RecordPageControls";
import "./records.css";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const date = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const groupDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
export function money(paise: number) { return currency.format(paise / 100); }
export function day(at: string) { return at ? date.format(new Date(at)) : "Date unavailable"; }
export function detail(area: "activity" | "spaces" | "goals", id: string) { return "/" + area + "/detail/?id=" + encodeURIComponent(id); }
export function expenseLink(groupId: string, expenseId: string) {
  return detail("spaces",groupId) + "&expense=" + encodeURIComponent(expenseId) + "#expense-" + encodeURIComponent(expenseId);
}
export function splitLink(paymentId: string) { return "/spaces/?paymentId=" + encodeURIComponent(paymentId); }

const categories: Record<ActivityKind, string> = {
  opening: "Opening balance", purchase: "Merchant payment", reimbursement: "Reimbursement", "settlement-out": "Shared expense settlement",
  "transfer-in": "Money received", "transfer-out": "Money sent",
  "goal-contribution": "Moved to savings", "goal-withdrawal": "Moved from savings", cashback: "Cashback",
  "recurring-payment": "Recurring payment",
  request: "Money request",
};
const statuses: Record<ActivityStatus, string> = { completed: "Completed", pending:"Pending", review: "In review", failed: "Failed", cancelled: "Cancelled", expired:"Expired" };
const methods: Record<NonNullable<Transaction["payment"]>["rail"], string> = {
  merchant: "Local demo wallet", qr: "Demo QR", contact: "Demo contact", upi: "Demo UPI ID",
  "simulated-incoming": "Simulated peer transfer", request: "Simulated request settlement", recurring:"Simulated recurring payment",
};

function transactionLabel(row: ActivityRow) {
  if (row.kind === "request") return "Requested from "+row.party;
  return ["purchase", "transfer-out", "transfer-in", "reimbursement","settlement-out","recurring-payment"].includes(row.kind) ? row.party : categories[row.kind];
}

function transactionIcon(row: ActivityRow): IconName {
  if (row.status === "failed" || row.status === "cancelled") return "close";
  if (row.kind.startsWith("goal-")) return "leaf";
  if (row.kind === "opening") return "wallet";
  if (row.kind === "reimbursement") return "split";
  if (row.kind === "cashback") return "check";
  if (row.kind === "request") return "request";
  return row.direction === "outgoing" ? "up" : "down";
}

function rowAmount(row: ActivityRow) {
  if (row.status !== "completed" || row.direction === "internal") return money(row.amount);
  return (row.direction === "outgoing" ? "−" : "+") + money(row.amount);
}

function Status({ value }: { value: ActivityStatus }) {
  return <span className="fl-record-status" data-status={value}>{statuses[value]}</span>;
}

export function ListRow({ href, icon, title, description, value, status, direction }: {
  href: string; icon: IconName; title: string; description: string; value?: string; status?: ActivityStatus; direction?: ActivityDirection;
}) {
  return <a className="fl-list-row" href={href}>
    <span className="fl-row-icon" data-icon={icon}><Icon name={icon}/></span>
    <span className="fl-row-name"><strong>{title}</strong><small>{description}</small></span>
    {(value || status) && <span className="fl-entry-result" data-direction={status === "completed" ? direction : undefined}>
      {value && <span className="fl-row-value">{value}</span>}
      {status && status !== "completed" && <Status value={status}/>}
    </span>}
    <Icon name="chevron" size={15}/>
  </a>;
}

function Entry({ row, dateHeading }: { row: ActivityRow; dateHeading: boolean }) {
  const category = categories[row.kind];
  const title = transactionLabel(row);
  const secondary = title === category
    ? dateHeading ? row.party : day(row.at)
    : dateHeading ? category : category + " · " + day(row.at);
  return <ListRow href={detail("activity", row.id)} icon={transactionIcon(row)} title={title}
    description={secondary} value={rowAmount(row)} status={row.status} direction={row.direction}/>;
}

export function ActivityList({ rows, grouped = false }: { rows: readonly ActivityRow[]; grouped?: boolean }) {
  if (!rows.length) return <p className="fl-empty">No matching transactions.</p>;
  if (!grouped) return <div className="fl-list" role="region" aria-label="Transaction records">{rows.map(row => <Entry key={row.id} row={row} dateHeading={false}/>)}</div>;
  const groups = new Map<string, ActivityRow[]>();
  for (const row of rows) {
    const label = row.at ? groupDate.format(new Date(row.at)) : "Date unavailable";
    const items = groups.get(label);
    if (items) items.push(row);
    else groups.set(label, [row]);
  }
  return <div className="fl-date-groups" role="region" aria-label="Transaction records">{Array.from(groups, ([label, items]) =>
    <section className="fl-date-group" key={label}>
      <h2>{label}</h2>
      <div className="fl-list">{items.map(row => <Entry key={row.id} row={row} dateHeading={true}/>)}</div>
    </section>
  )}</div>;
}

const filterKey = "foldlane:activity-filters";
const pageKey = "foldlane:activity-page";
const initialFilters: ActivityQuery = { query: "", direction: "all", status: "all", type: "all", category:"all", sort: "newest", from: "", to: "" };
function readFilters(): ActivityQuery {
  try {
    const saved = sessionStorage.getItem(filterKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      const filters = { ...initialFilters };
      for (const name of ["query", "from", "to"] as const) {
        if (typeof parsed?.[name] === "string") filters[name] = parsed[name];
      }
      if (["all", "incoming", "outgoing", "internal"].includes(parsed?.direction)) filters.direction = parsed.direction;
      if (parsed?.status === "all" || Object.hasOwn(statuses, parsed?.status)) filters.status = parsed.status;
      if (parsed?.type === "all" || Object.hasOwn(categories, parsed?.type)) filters.type = parsed.type;
      if (parsed?.category === "all" || Object.hasOwn(CATEGORY_LABELS,parsed?.category)) filters.category = parsed.category;
      if (["newest", "oldest", "largest"].includes(parsed?.sort)) filters.sort = parsed.sort;
      return filters;
    }
  } catch { /* Filters remain available in this page if session storage is unavailable. */ }
  return initialFilters;
}

export function ActivityHistory({ snapshot }: { snapshot: LedgerSnapshot }) {
  const [filters, setFilters] = useState<ActivityQuery>(readFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterPanel = useId();
  const [page,setPage] = useState(()=>{
    try {
      const saved=JSON.parse(sessionStorage.getItem(pageKey) ?? "null");
      if (saved?.walletId === snapshot.walletId && Number.isSafeInteger(saved.index) && saved.index>=0) return Number(saved.index);
    } catch { /* Use the first page when saving view state is unavailable. */ }
    return 0;
  });
  function selectPage(next: number) {
    setPage(next);
    try { sessionStorage.setItem(pageKey,JSON.stringify({walletId:snapshot.walletId,index:next})); }
    catch { /* Keep the current page in memory. */ }
  }
  function apply(next: ActivityQuery) {
    setFilters(next);
    selectPage(0);
    try { sessionStorage.setItem(filterKey, JSON.stringify(next)); } catch { /* Keep the in-memory view. */ }
  }
  const invalidRange = Boolean(filters.from && filters.to && filters.from > filters.to);
  const records = useMemo(()=>activityRows(snapshot),[snapshot]);
  const rows = useMemo(()=>invalidRange ? [] : filterActivity(records,filters),[invalidRange,records,filters]);
  const index = Math.min(page,Math.max(0,Math.ceil(rows.length/recordsPerPage)-1));
  const visible = rows.slice(index*recordsPerPage,(index+1)*recordsPerPage);
  const changed = Object.keys(filters).filter(key => filters[key as keyof ActivityQuery] !== initialFilters[key as keyof ActivityQuery]);
  const advancedCount = changed.filter(key => key !== "query").length;
  return <div className="fl-activity-history">
    <div className="fl-record-filters">
      <div className="fl-record-toolbar">
        <div className="fl-record-search">
          <Search aria-hidden="true" size={19}/>
          <Field label="Search transactions" type="search" placeholder="Name, ID or reference" maxLength={160}
            value={filters.query} onChange={event => apply({ ...filters, query: event.target.value })}/>
        </div>
        <button type="button" className="fl-action fl-action-secondary fl-filter-toggle" aria-expanded={filtersOpen}
          aria-controls={filterPanel} onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontal aria-hidden="true" size={17}/> Filters{advancedCount > 0 && <span className="fl-filter-count">{advancedCount}</span>}
        </button>
      </div>
      <fieldset id={filterPanel} className="fl-filter-fields" data-open={filtersOpen}>
        <legend className="fl-record-sr-only">Filter transactions</legend>
        <SelectField label="Direction" value={filters.direction} onChange={event => apply({ ...filters, direction: event.target.value as ActivityQuery["direction"] })}>
          <option value="all">All directions</option><option value="incoming">Incoming</option><option value="outgoing">Outgoing</option><option value="internal">Within wallet</option>
        </SelectField>
        <SelectField label="Status" value={filters.status} onChange={event => apply({ ...filters, status: event.target.value as ActivityQuery["status"] })}>
          <option value="all">All statuses</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </SelectField>
        <SelectField label="Transaction type" value={filters.type} onChange={event => apply({ ...filters, type: event.target.value as ActivityQuery["type"] })}>
          <option value="all">All transaction types</option>{Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </SelectField>
        <SelectField label="Spending category" value={filters.category} onChange={event=>apply({...filters,category:event.target.value as ActivityQuery["category"]})}>
          <option value="all">All spending categories</option>{Object.entries(CATEGORY_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </SelectField>
        <Field type="date" label="From date" value={filters.from} error={invalidRange ? "Choose a date before or on the end date." : undefined}
          onChange={event => apply({ ...filters, from: event.target.value })}/>
        <Field type="date" label="To date" value={filters.to} onChange={event => apply({ ...filters, to: event.target.value })}/>
        <SelectField label="Sort transactions" value={filters.sort} onChange={event => apply({ ...filters, sort: event.target.value as ActivityQuery["sort"] })}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="largest">Highest amount first</option>
        </SelectField>
      </fieldset>
    </div>
    <div className="fl-activity-results">
      <p role="status">{rows.length} {rows.length === 1 ? "record" : "records"}</p>
      {changed.length > 0 && <Action secondary onClick={() => apply(initialFilters)}>Clear filters</Action>}
    </div>
    {rows.length ? <>
      <RecordPageControls total={rows.length} index={index} choose={selectPage}/>
      <ActivityList rows={visible} grouped={filters.sort !== "largest"}/>
    </> : <section className="fl-record-empty">
      <span className="fl-row-icon"><Icon name="activity" size={21}/></span>
      <h2>No matching transactions.</h2>
      <p>{invalidRange ? "Correct the date range above." : "Try a different search or reset the filters."}</p>
    </section>}
  </div>;
}

function SharedBreakdown({ snapshot, tx }: { snapshot: LedgerSnapshot; tx: Transaction }) {
  const expense = snapshot.expenses.find(item => item.paymentId === tx.id);
  if (!expense) return <section className="fl-receipt-shares" aria-labelledby="receipt-split-heading">
    <div className="fl-receipt-share-icon"><Icon name="split" size={22}/></div>
    <h2 id="receipt-split-heading">Share this purchase</h2>
    <p>Set each person’s share and track what’s repaid.</p>
    <a className="fl-record-source" href={splitLink(tx.id)}>Split this payment <Icon name="arrow" size={17}/></a>
  </section>;
  const group = snapshot.groups.find(item => item.id === expense.groupId);
  const share = expense.shares.find(item => item.member === MIRA)?.amount ?? 0;
  const peers = expense.shares.filter(item => item.member !== MIRA);
  const received = peers.reduce((sum, item) => sum + item.settled, 0);
  const outstanding = peers.reduce((sum, item) => sum + item.amount - item.settled, 0);
  return <section className="fl-receipt-shares" aria-labelledby="receipt-share-heading">
    <div className="fl-receipt-share-icon"><Icon name="split" size={22}/></div>
    <h2 id="receipt-share-heading">How it was shared</h2>
    {group && <p>{group.name}</p>}
    <dl className="fl-detail-list">
      <Pair label="Your share" value={money(share)}/>
      <Pair label="Reimbursements received" value={money(received)}/>
      <Pair label="Still owed to you" value={money(outstanding)}/>
    </dl>
    <p>The original receipt shows the full amount paid.</p>
    <a className="fl-record-source" href={expenseLink(expense.groupId,expense.paymentId)}>View shared expense <Icon name="arrow" size={17}/></a>
  </section>;
}

function OriginalReceipt({ tx }: { tx: Transaction }) {
  const { amountLabel, rows } = receiptFields(tx);
  return <article className="fl-paper-receipt" aria-label="Original payment receipt">
    <div className="fl-receipt-masthead">
      <span className="fl-receipt-mark"><FoldMark/></span>
      <span>Original receipt</span>
      <span className="fl-receipt-state"><Icon name="check" size={16}/><Status value="completed"/></span>
    </div>
    <div className="fl-receipt-total">
      <h2>{tx.party}</h2>
      <p>{amountLabel}</p>
      <p className="fl-detail-amount">{money(tx.amount)}</p>
    </div>
    <dl className="fl-receipt-facts">
      {rows.filter(([label]) => label !== "Status").map(([label, value]) =>
        <Pair key={label} label={label === "Scenario date" ? "Date and time" : label} value={value}/>
      )}
      {tx.note && <Pair label="Payment note" value={tx.note}/>}
    </dl>
    <div className="fl-receipt-footer">
      <p>Simulated payment. No real money moved.</p>
      <ReceiptActions transaction={tx}/>
    </div>
  </article>;
}

export function ActivityDetail({ snapshot, id }: { snapshot: LedgerSnapshot; id: string }) {
  const row = findActivity(snapshot, id);
  if (!row) return <section className="fl-record-empty">
    <span className="fl-row-icon"><Icon name="activity" size={21}/></span><h2>Record unavailable</h2>
    <p>Return to Activity to choose a local transaction.</p>
  </section>;
  if (row.transaction && hasPaymentReceipt(row.transaction)) return <div className="fl-receipt-layout">
    <OriginalReceipt tx={row.transaction}/>
    {row.kind === "purchase" && <SharedBreakdown snapshot={snapshot} tx={row.transaction}/>}
    {row.kind === "recurring-payment" && row.transaction.sourceId && <a className="fl-record-source"
      href={recurringLink(row.transaction.sourceId.slice(0,row.transaction.sourceId.lastIndexOf(":")),row.transaction.sourceId)}>
      View scheduled payment <Icon name="arrow" size={17}/>
    </a>}
  </div>;
  return <section className="fl-detail-panel">
    <div className="fl-detail-emblem"><Icon name={transactionIcon(row)} size={28}/></div>
    <h2>{transactionLabel(row)}</h2>
    <p className="fl-detail-amount">{money(row.amount)}</p>
    <dl className="fl-detail-list">
      <Pair label="Category" value={categories[row.kind]}/>
      {row.at && <Pair label="Date (IST)" value={day(row.at)}/>}
      <Pair label="Status" value={statuses[row.status]}/>
      {row.rail && <Pair label="Payment method" value={methods[row.rail]}/>}
      {row.handle && <Pair label="Demo handle" value={row.handle}/>}
      {row.reason && <Pair label="Reason" value={row.reason}/>}
      {row.status==="pending" && row.expiresAt && <Pair label="Expires (IST)" value={day(row.expiresAt)}/>}
      <Pair label="Reference" value={row.id}/>
    </dl>
    {row.kind === "request" ? <p className="fl-note">This request has no posted payment. Your wallet balance is unchanged.</p> : row.status !== "completed"
      ? <p className="fl-note">This payment did not change your balance.</p>
      : row.direction === "internal"
        ? <p className="fl-note">This wallet entry is tracked separately from personal spending.</p>
        : <p className="fl-note">Simulated financial activity. No real money moved.</p>}
    {row.kind === "reimbursement" && row.transaction?.sourceId &&
      <a className="fl-record-source" href={detail("activity", row.transaction.sourceId)}>View original payment <Icon name="arrow" size={17}/></a>}
    {row.kind === "reimbursement" && <a className="fl-record-source" href={"/goals/?repayment="+encodeURIComponent(row.id)}>Save from this repayment <Icon name="arrow" size={17}/></a>}
    {row.kind === "request" && <Link prefetch={false} className="fl-record-source" href="/?requests=1">Manage money requests <Icon name="arrow" size={17}/></Link>}
    {row.kind === "cashback" && row.transaction?.sourceId && <a className="fl-record-source" href={detail("activity",row.transaction.sourceId)}>
      View eligible payment <Icon name="arrow" size={17}/></a>}
    {row.kind === "settlement-out" && (() => {
      const expense=snapshot.expenses.find(item=>item.paymentId===row.transaction?.sourceId);
      return expense && <a className="fl-record-source" href={expenseLink(expense.groupId,expense.paymentId)}>View shared expense <Icon name="arrow" size={17}/></a>;
    })()}
  </section>;
}
