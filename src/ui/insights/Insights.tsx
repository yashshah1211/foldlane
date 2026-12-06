"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "../icons";
import { money, detail } from "../records";
import { outstandingReimbursements, type LedgerSnapshot } from "../../domain/ledger";
import { RecordPageControls,recordsPerPage } from "../RecordPageControls";
import {
  CATEGORY_LABELS, offsetSpendingDay, spendingCategories, spendingDay, spendingEntries, spendingTrend, sumSpending,
  type SpendingCategory, type SpendingDateRange, type SpendingEntry, type SpendingView,
} from "../../domain/spending";
import "./insights.css";

const dayLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
function formatPeriod(value: string) {
  const monthly = value.length === 7;
  const day = new Date((monthly ? value + "-01" : value) + "T00:00:00Z");
  return (monthly ? monthLabel : dayLabel).format(day);
}

function expenseURL(expense: NonNullable<SpendingEntry["expense"]>) {
  return detail("spaces", expense.groupId) + "&expense=" + encodeURIComponent(expense.paymentId) + "#expense-" + encodeURIComponent(expense.paymentId);
}

const viewTitles: Record<SpendingView, string> = { personal: "Personal spending", gross: "Wallet outflow" };
type RangeMode = "all" | "seven" | "month" | "custom";
const modes: Record<RangeMode, string> = { all: "All dates", seven: "Last 7 demo days", month: "Last 30 demo days", custom: "Choose dates" };
const filterKey = "foldlane:insights-filters";
type Filters = {
  walletId: string;
  index: number;
  view: SpendingView;
  mode: RangeMode;
  custom: SpendingDateRange;
  category?: SpendingCategory;
  period?: string;
};

function readFilters(walletId: string): Filters {
  const fresh: Filters = {walletId,index:0,view:"personal",mode:"all",custom:{}};
  try {
    const raw = sessionStorage.getItem(filterKey);
    if (!raw) return fresh;
    const saved: Filters = JSON.parse(raw);
    if (saved.walletId !== walletId || !Object.hasOwn(modes,saved.mode) || !Object.hasOwn(viewTitles,saved.view)) return fresh;
    const date = /^\d{4}-\d{2}-\d{2}$/;
    return {
      ...fresh,view:saved.view,mode:saved.mode,index:Number.isSafeInteger(saved.index) && saved.index>=0 ? saved.index : 0,
      custom:{
        from:saved.custom?.from && date.test(saved.custom.from) ? saved.custom.from : undefined,
        to:saved.custom?.to && date.test(saved.custom.to) ? saved.custom.to : undefined,
      },
      category:saved.category && Object.hasOwn(CATEGORY_LABELS,saved.category) ? saved.category : undefined,
      period:saved.period && /^\d{4}-\d{2}(-\d{2})?$/.test(saved.period) ? saved.period : undefined,
    };
  } catch { return fresh; }
}

function BreakdownRow({ title, amount, peak, selected, onClick }: {
  title: string; amount: number; peak: number; selected: boolean; onClick: () => void;
}) {
  return <li><button className="pl-insight-bar-button" type="button" onClick={onClick} aria-pressed={selected}>
    <span className="pl-insight-bar-data"><span>{title}</span><strong>{money(amount)}</strong></span>
    <span className="pl-insight-bar" aria-hidden="true"><span style={{width:(amount/peak*100)+"%"}}/></span>
  </button></li>;
}

export function Insights({snapshot}: {snapshot:LedgerSnapshot}) {
  return <InsightsSheet key={snapshot.walletId} snapshot={snapshot}/>;
}

function InsightsSheet({snapshot}: {snapshot:LedgerSnapshot}) {
  const [filters,setFilters] = useState(()=>readFilters(snapshot.walletId));
  const {view,mode,custom,category,period} = filters;
  useEffect(()=>{
    try { sessionStorage.setItem(filterKey,JSON.stringify(filters)); }
    catch { /* The current screen still works with in-memory filters. */ }
  },[filters]);
  const projection = useMemo(()=>{
    const last = [...snapshot.transactions,...snapshot.expenses].reduce((max,row)=>Math.max(max,Date.parse(row.at)),0);
    return {all:spendingEntries(snapshot),lastDay:last ? spendingDay(new Date(last).toISOString()) : "",
      currentReceivables:outstandingReimbursements(snapshot)};
  },[snapshot]);
  const {lastDay,currentReceivables} = projection;
  const range = mode === "custom" ? custom : mode === "all" || !lastDay ? {} : {
    from:offsetSpendingDay(lastDay, mode === "seven" ? -6 : -29), to:lastDay,
  };
  const invalidRange = Boolean(range.from && range.to && range.from > range.to);
  const {from,to} = range;
  const entries = useMemo(()=>invalidRange ? [] : projection.all.filter(row=>(!from || row.date>=from) && (!to || row.date<=to)),
    [projection,from,to,invalidRange]);
  const {personalExpenditure:personal,grossOutflow:gross} = useMemo(()=>sumSpending(entries),[entries]);
  const trend = useMemo(()=>spendingTrend(entries.filter(row=>!category || row.category===category),view),[entries,category,view]);
  const categories = useMemo(()=>spendingCategories(entries,view),[entries,view]);
  const tallest = trend.reduce((high,item)=>Math.max(high,item.amount),1);
  const listed = useMemo(()=>entries.filter(row=>row[view]>0 && (!category || row.category===category) && (!period || row.date.startsWith(period))),
    [entries,view,category,period]);
  const index = Math.min(filters.index,Math.max(0,Math.ceil(listed.length/recordsPerPage)-1));
  const visible = listed.slice(index*recordsPerPage,(index+1)*recordsPerPage);
  const label = category ? CATEGORY_LABELS[category] : viewTitles[view];
  const comparisonValues = {personal,gross};
  const largerTotal = Math.max(personal,gross,1);
  function chooseFilter(change: Partial<Pick<Filters,"view" | "mode" | "custom">>) {
    setFilters({...filters,...change,index:0,category:undefined,period:undefined});
  }

  return <div className="pl-insights">
    <div className="pl-insight-toolbar">
      <p>Compare what you paid with what you spent.</p>
      <div>
        <label htmlFor="insight-range">Date range</label>
        <select id="insight-range" value={mode} onChange={event=>chooseFilter({mode:event.target.value as RangeMode})}>
          {Object.entries(modes).map(([value,text])=><option key={value} value={value}>{text}</option>)}
        </select>
      </div>
    </div>
    {mode==="custom" && <fieldset className="pl-insight-dates">
      <legend>Custom range in IST</legend>
      <label>Start date<input type="date" value={custom.from ?? ""} onChange={event=>chooseFilter({custom:{...custom,from:event.target.value}})}/></label>
      <label>End date<input type="date" value={custom.to ?? ""} onChange={event=>chooseFilter({custom:{...custom,to:event.target.value}})}/></label>
    </fieldset>}
    {invalidRange && <p role="alert" className="fl-error">Choose an end date on or after the start date.</p>}

    <section className="pl-insight-comparison" aria-label="Spending comparison">
      <div className="pl-insight-amounts">
        <dl className="pl-insight-view">
          {(["personal","gross"] as const).map(value=><div className="pl-insight-view-option" key={value} data-active={view===value}>
            <dt><button type="button" aria-pressed={view===value} aria-describedby={"insight-total-"+value}
              onClick={()=>chooseFilter({view:value})}>{viewTitles[value]}</button></dt>
            <dd>
              <strong id={"insight-total-"+value}>{invalidRange ? "—" : money(comparisonValues[value])}</strong>
              <span className="pl-insight-comparison-scale" aria-hidden="true">
                <span style={{width:(comparisonValues[value]/largerTotal*100)+"%"}}/>
              </span>
            </dd>
          </div>)}
        </dl>
        <p>Personal spending counts your share of each shared bill. Wallet outflow shows the full amount you paid.</p>
      </div>
      <div className="pl-insight-owed">
        <div className="pl-insight-owed-summary">
          <Icon name="split" size={22}/>
          <p>Still owed to you</p>
          <strong>{money(currentReceivables)}</strong>
        </div>
        <small>Reimbursements across all dates</small>
        <Link prefetch={false} href="/spaces/" className="fl-paper-link">View shared spaces <Icon name="arrow" size={16}/></Link>
      </div>
    </section>

    <div className="pl-insight-workspace">
      <section aria-labelledby="insight-cat-heading">
        <h2 id="insight-cat-heading">By category</h2>
        <p className="pl-insight-caption">{viewTitles[view]} · Select a bar to filter entries</p>
        {categories.length ? <ul className="pl-insight-bars" aria-label={viewTitles[view] + " by category"}>
          {categories.map(item=><BreakdownRow key={item.category} title={CATEGORY_LABELS[item.category]} amount={item.amount}
            peak={categories[0]?.amount ?? 1} selected={category===item.category}
            onClick={()=>setFilters({...filters,index:0,category:category===item.category ? undefined : item.category,period:undefined})}/>)}
        </ul> : <p className="pl-insight-empty">No {viewTitles[view].toLowerCase()} in this date range.</p>}
      </section>

      <section aria-labelledby="insight-trend-heading">
        <h2 id="insight-trend-heading">Over time</h2>
        <p className="pl-insight-caption">{category ? CATEGORY_LABELS[category] + " · " : ""}{trend[0]?.period.length === 7 ? "Monthly activity" : "Daily activity"} · IST</p>
        {trend.length ? <>
          <ul className="pl-insight-bars pl-insight-trend" aria-label={viewTitles[view] + " over time"}>
            {trend.map(item=><BreakdownRow key={item.period} title={formatPeriod(item.period)} amount={item.amount} peak={tallest}
              selected={period===item.period} onClick={()=>setFilters({...filters,index:0,period:period===item.period ? undefined : item.period})}/>)}
          </ul>
        </> : <p className="pl-insight-empty">Choose another range to see activity.</p>}
      </section>
    </div>

    <section className="pl-insight-entries" aria-labelledby="insight-entry-heading">
      <div className="pl-insight-entry-head"><div>
        <h2 id="insight-entry-heading">{label} entries</h2>
        <p className="pl-insight-caption" role="status">{listed.length} {listed.length===1?"entry":"entries"}{period ? " · " + formatPeriod(period) : ""}</p>
      </div>{(category || period) && <button className="fl-paper-link" type="button" onClick={()=>chooseFilter({})}>Clear selection</button>}</div>
      <RecordPageControls total={listed.length} index={index} choose={next=>setFilters({...filters,index:next})}/>
      {listed.length ? <ul>
        {visible.map(row=><li key={row.id}>
          <div><strong>{row.title}</strong><small>{CATEGORY_LABELS[row.category]} · {formatPeriod(row.date)}</small>
            {row.expense && <small>{view==="personal" ? "Your share of " + money(row.expense.total) : "Shared expense"}</small>}
          </div>
          <strong className="pl-insight-entry-value">{money(row[view])}</strong>
          <div className="pl-insight-entry-links">
            {row.transactionId && <Link prefetch={false} href={detail("activity",row.transactionId)}>View transaction<span className="pl-insight-sr-only"> for {row.title}</span></Link>}
            {row.expense && <Link prefetch={false} href={expenseURL(row.expense)}>View shared expense<span className="pl-insight-sr-only"> for {row.title}</span></Link>}
          </div>
        </li>)}
      </ul> : <p className="pl-insight-empty">There are no entries to show for this selection.</p>}
    </section>
  </div>;
}
