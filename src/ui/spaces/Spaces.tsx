"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Check, ChevronRight, Plus, ReceiptText, Split, UsersRound } from "lucide-react";
import { DEMO_CONTACTS, resolveContactId } from "../../domain/demo";
import { allocateExpense, expenseBreakdown, MIRA, type LedgerSnapshot } from "../../domain/ledger";
import { addPaise, parseRupees } from "../../domain/money";
import { CATEGORY_LABELS, EXPENSE_CATEGORIES, spendingDay, type ExpenseCategory } from "../../domain/spending";
import { attachExpense, createSpace, editSpace, recordPeerExpense, settleExpense } from "../../state/wallet";
import { Action, Dialog, Field, Pair, SelectField } from "../primitives";
import { day, detail, expenseLink, money } from "../records";
import "./spaces.css";

type Group = LedgerSnapshot["groups"][number];
type Expense = LedgerSnapshot["expenses"][number];
type Allocation = { member: string; amount: number };

function person(id: string, snapshot: LedgerSnapshot) {
  return id === MIRA ? snapshot.profile.name : resolveContactId(id)?.name ?? "Demo participant";
}

function sumAmounts(expenses: readonly Expense[], direction: "outstanding"|"payable") {
  return expenses.reduce((total, expense)=>addPaise(total,expenseBreakdown(expense)[direction]),0);
}

function eligiblePayments(snapshot: LedgerSnapshot) {
  return [...snapshot.transactions].reverse().filter(tx=>tx.kind==="purchase" && !snapshot.expenses.some(expense=>expense.paymentId===tx.id));
}

function useWrite() {
  const inFlight=useRef(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function save(action:()=>Promise<void>) {
    if (inFlight.current) return;
    inFlight.current=true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The local change could not be saved. Try again."); }
    finally { inFlight.current=false; setBusy(false); }
  }
  return {busy,error,save};
}

function Members({snapshot, options, selected, required = [], onChange}: {
  snapshot:LedgerSnapshot;options:readonly string[];selected:readonly string[];required?:readonly string[];onChange:(members:string[])=>void;
}) {
  return <div className="fl-space-checkboxes">
    {options.map(member=><label key={member} className="fl-space-choice">
      <input type="checkbox" checked={selected.includes(member)} disabled={required.includes(member)}
        onChange={event=>onChange(event.target.checked ? [...selected,member] : selected.filter(id=>id!==member))}/>
      <span>{person(member,snapshot)}{member===MIRA ? " (you)" : ""}</span>
    </label>)}
  </div>;
}

function GroupForm({group,snapshot,onClose}: {group?:Group;snapshot:LedgerSnapshot;onClose:()=>void}) {
  const all=[MIRA,...DEMO_CONTACTS.map(peer=>peer.id)];
  const [name,setName]=useState(group?.name??"");
  const [members,setMembers]=useState(group?.members??all);
  const {save,busy,error}=useWrite();
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(async()=>{
      if (!name.trim()) throw new Error("Enter a space name.");
      if (group) { await editSpace(snapshot.walletId,group.id,name.trim(),members); onClose(); }
      else window.location.assign(detail("spaces",await createSpace(snapshot.walletId,name.trim(),members)));
    });
  }
  return <Dialog title={group?"Manage participants":"Create space"} onClose={onClose} locked={busy}>
    <form onSubmit={submit}>
      <Field label="Space name" maxLength={48} autoFocus value={name} onChange={event=>setName(event.target.value)}/>
      <fieldset className="fl-space-fieldset" disabled={busy}><legend>Demo participants</legend>
        <Members snapshot={snapshot} options={all} selected={members} required={[MIRA]} onChange={setMembers}/>
      </fieldset>
      {group && <p className="fl-note">Changes apply to future expenses. Existing allocations and obligations stay with the original expense.</p>}
      {error&&<p role="alert" className="fl-error">{error}</p>}
      <Action type="submit" disabled={busy}>{busy?"Saving…":group?"Save participants":"Create space"}</Action>
    </form>
  </Dialog>;
}

function allocationAmount(raw: string) {
  if (/^0(?:\.0{1,2})?$/.test(raw.trim())) return 0;
  return parseRupees(raw.trim());
}

type Review = {groupId:string; paymentId?:string; name:string; payer:string; category:ExpenseCategory; total:number; shares:Allocation[]; custom:boolean;date:string};

function ExpenseForm({snapshot,group,kind,initialPayment,onClose,onSaved}: {
  snapshot:LedgerSnapshot;group?:Group;kind:"attach"|"peer";initialPayment?:string;onClose:()=>void;onSaved:(id:string,groupId:string)=>void;
}) {
  const [walletId]=useState(snapshot.walletId);
  const payments=eligiblePayments(snapshot);
  const [groupId,setGroupId]=useState(group?.id??snapshot.groups[0]?.id??"");
  const activeGroup=snapshot.groups.find(item=>item.id===groupId);
  const [paymentId,setPaymentId]=useState(initialPayment??payments[0]?.id??"");
  const payment=payments.find(item=>item.id===paymentId);
  const [name,setName]=useState("");
  const [amount,setAmount]=useState("");
  const latest=snapshot.transactions.at(-1);
  const scenarioDay=latest ? spendingDay(latest.at) : "";
  const [date,setDate]=useState(scenarioDay);
  const [payer,setPayer]=useState(activeGroup?.members.find(member=>member!==MIRA)??"");
  const [category,setCategory]=useState<ExpenseCategory>("dining");
  const [members,setMembers]=useState(activeGroup?.members??[]);
  const [method,setMethod]=useState("equal");
  const [custom,setCustom]=useState<Record<string,string>>({});
  const [review,setReview]=useState<Review|null>(null);
  const {save,busy,error}=useWrite();
  const [validation,setValidation]=useState("");
  const reviewHeading=useRef<HTMLHeadingElement>(null);
  const isAttached=kind==="attach";

  function changeGroup(value: string) {
    const next=snapshot.groups.find(item=>item.id===value)?.members??[];
    setGroupId(value);
    setMembers(next);
    setPayer(next.find(member=>member!==MIRA)??"");
  }

  function prepare(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidation("");
    try {
      if (!activeGroup) throw new Error("Choose a space first.");
      if (isAttached && !payment) throw new Error("Choose an eligible payment.");
      if (!isAttached && !name.trim()) throw new Error("Enter an expense name.");
      if (!isAttached && !payer) throw new Error("Add a demo participant who paid this expense.");
      if (!members.includes(MIRA) || members.length<2) throw new Error("Include yourself and at least one demo participant.");
      if (!isAttached && !members.includes(payer)) throw new Error("Include the person who paid.");
      const total=payment&&isAttached ? payment.amount : parseRupees(amount.trim());
      const isCustom=method==="custom";
      const amounts=isCustom ? members.map(member=>({member,amount:allocationAmount(custom[member]??"")})) : undefined;
      const shares=allocateExpense(total,members,amounts);
      setReview({groupId,paymentId:payment&&isAttached?payment.id:undefined,name:name.trim()||payment?.party||"",
        payer:isAttached?MIRA:payer,category,total,shares,custom:isCustom,date});
      requestAnimationFrame(()=>reviewHeading.current?.focus());
    } catch (error) {
      setValidation(error instanceof Error ? error.message : "Check the expense details.");
    }
  }

  function commit() {
    if (!review) return;
    void save(async()=>{
      const selected=review.shares.map(share=>share.member);
      const allocations=review.custom ? review.shares : undefined;
      let expenseId;
      if (review.paymentId) {
        expenseId = await attachExpense(walletId,review.paymentId,review.groupId,selected,allocations,review.name);
      } else {
        expenseId = await recordPeerExpense(walletId,review.groupId,review.name,review.payer,review.total,review.category,selected,allocations,review.date);
      }
      onSaved(expenseId,review.groupId);
    });
  }

  return <Dialog title={review?"Review allocation":isAttached?"Attach payment":"Create expense"} onClose={onClose} locked={busy}>
    {review ? <>
      <div className="fl-space-review">
        <h3 ref={reviewHeading} tabIndex={-1}>{review.name}</h3>
        <strong>{money(review.total)}</strong>
        <p className="fl-note">{review.paymentId ? "The original payment stays intact. This split leaves your wallet balance unchanged." :
          person(review.payer,snapshot)+" paid this expense. Your share becomes payable to them."}</p>
        <dl>{review.shares.map(share=><Pair key={share.member} label={person(share.member,snapshot)+(share.member===MIRA?" (you)":"")} value={money(share.amount)}/>)}</dl>
      </div>
      <p className="fl-note">{review.custom ? "These exact shares will be saved." : "Any leftover paise go to participants in demo ID order."} Committed allocations stay attached to the expense.</p>
      {error&&<p role="alert" className="fl-error">{error}</p>}
      <div className="fl-actions">
        <Action onClick={commit} disabled={busy}>{busy?"Saving…":"Confirm allocation"}</Action>
        <Action secondary disabled={busy} onClick={()=>setReview(null)}>Edit allocation</Action>
      </div>
    </> : <form onSubmit={prepare}>
      {!group && <SelectField label="Space" value={groupId} onChange={event=>changeGroup(event.target.value)}>
        {snapshot.groups.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </SelectField>}
      {isAttached ? <SelectField label="Payment" value={paymentId} onChange={event=>setPaymentId(event.target.value)}>
        {!payments.length && <option value="">No eligible payments</option>}
        {payments.map(item=><option key={item.id} value={item.id}>{item.party} · {money(item.amount)} · {day(item.at)}</option>)}
      </SelectField> : <>
        <Field label="Expense name" value={name} maxLength={48} onChange={event=>setName(event.target.value)} placeholder="For example, Dinner"/>
        <Field label="Total in rupees" value={amount} onChange={event=>setAmount(event.target.value)} inputMode="decimal" placeholder="0.00"/>
        <Field label="Expense date" type="date" max={scenarioDay||undefined} required value={date} onChange={event=>setDate(event.target.value)}/>
        <SelectField label="Paid by" value={payer} onChange={event=>{setPayer(event.target.value);if(!members.includes(event.target.value))setMembers([...members,event.target.value]);}}>
          {!activeGroup?.members.some(id=>id!==MIRA)&&<option value="">Add a participant first</option>}
          {activeGroup?.members.filter(id=>id!==MIRA).map(id=><option key={id} value={id}>{person(id,snapshot)}</option>)}
        </SelectField>
        <SelectField label="Category" value={category} onChange={event=>setCategory(event.target.value as ExpenseCategory)}>
          {EXPENSE_CATEGORIES.map(value=><option key={value} value={value}>{CATEGORY_LABELS[value]}</option>)}
        </SelectField>
      </>}
      <fieldset className="fl-space-fieldset"><legend>Split with</legend>
        <Members snapshot={snapshot} options={activeGroup?.members??[]} selected={members} required={isAttached?[MIRA]:[MIRA,payer]} onChange={setMembers}/>
      </fieldset>
      <SelectField label="Split method" value={method} onChange={event=>setMethod(event.target.value)}>
        <option value="equal">Equal shares</option><option value="custom">Custom amounts</option>
      </SelectField>
      {method==="custom" && <fieldset className="fl-space-fieldset"><legend>Exact amounts in rupees</legend>
        {members.map(member=><Field key={member} label={person(member,snapshot)+"’s amount"} inputMode="decimal" value={custom[member]??""}
          onChange={event=>setCustom({...custom,[member]:event.target.value})} placeholder="0.00"/>)}
      </fieldset>}
      {validation&&<p role="alert" className="fl-error">{validation}</p>}
      {isAttached&&!payments.length&&<p className="fl-note">Make a merchant payment, then attach it from its original receipt.</p>}
      <Action type="submit" disabled={isAttached&&!payments.length}>Review allocation</Action>
    </form>}
  </Dialog>;
}

function SettlementForm({expense,share,snapshot,onClose,onSaved}: {
  expense:Expense;share:Expense["shares"][number];snapshot:LedgerSnapshot;onClose:()=>void;onSaved:(id:string,received:boolean)=>void;
}) {
  const [walletId]=useState(snapshot.walletId);
  const outstanding=share.amount-share.settled;
  const received=expense.payer===MIRA;
  const [amount,setAmount]=useState((outstanding/100).toFixed(2));
  const intent=useRef<{amount:number;id:string}|null>(null);
  const {busy,error,save}=useWrite();
  const counterparty=person(received?share.member:expense.payer,snapshot);
  return <Dialog title={received?"Simulate repayment":"Pay your share"} onClose={onClose} locked={busy}>
    <p className="fl-note">{received ? counterparty+" still owes you " : "You still owe "+counterparty+" "}{money(outstanding)}.</p>
    <form onSubmit={event=>{event.preventDefault();void save(async()=>{
      const value=parseRupees(amount.trim());
      if (value>outstanding) throw new Error("Enter no more than the outstanding "+money(outstanding)+".");
      if (intent.current?.amount!==value) intent.current={amount:value,id:crypto.randomUUID()};
      const id=await settleExpense(walletId,expense.paymentId,share.member,value,share.settled,intent.current.id);
      onSaved(id,received);
    });}}>
      <Field label="Repayment amount in rupees" value={amount} inputMode="decimal" onChange={event=>setAmount(event.target.value)}/>
      <p className="fl-note">{received?"This simulated repayment adds funds to your available balance.":"This simulated payment deducts funds from your available balance."}</p>
      {error&&<p role="alert" className="fl-error">{error}</p>}
      <Action type="submit" disabled={busy}>{busy?"Saving…":received?"Confirm simulated repayment":"Confirm simulated settlement"}</Action>
    </form>
  </Dialog>;
}

function ExpenseTicket({expense,snapshot,onSettle,selected}: {expense:Expense;snapshot:LedgerSnapshot;onSettle:(share:Expense["shares"][number])=>void;selected:boolean}) {
  const ownerPaid=expense.payer===MIRA;
  const breakdown=expenseBreakdown(expense);
  const outstanding=ownerPaid?breakdown.outstanding:breakdown.payable;
  const originallyOwed=ownerPaid?breakdown.originallyOwed:breakdown.personalShare;
  const repaid=ownerPaid?breakdown.repaid:originallyOwed-outstanding;
  const state=breakdown.status==="settled"?"Settled":breakdown.status==="partial"?"Partially settled":"Outstanding";
  const receipt=ownerPaid && snapshot.transactions.some(row=>row.id===expense.paymentId && row.kind==="purchase");
  const related=[...snapshot.transactions].reverse().filter(tx=>tx.sourceId===expense.paymentId);
  const labelId="expense-title-"+expense.paymentId;
  return <article className="fl-space-ticket" id={"expense-"+expense.paymentId} data-selected={selected} aria-labelledby={labelId}>
    <div className="fl-space-ticket-top">
      <div><p>{CATEGORY_LABELS[expense.category]} · {day(expense.at)}</p><h3 id={labelId}>{expense.name}</h3></div>
      <span className="fl-space-state" data-settled={outstanding===0}>
        {outstanding===0 ? <Check aria-hidden="true" size={14}/> : <span aria-hidden="true"/>}{state}
      </span>
    </div>
    <div className="fl-space-ticket-main">
      <div className="fl-space-ticket-amount">
        <span>{ownerPaid?"Original payment":"Paid by "+person(expense.payer,snapshot)}</span>
        <strong>{money(expense.total)}</strong>
        {receipt&&<a className="fl-space-text-action" href={detail("activity",expense.paymentId)}><ReceiptText aria-hidden="true" size={16}/>Original receipt</a>}
      </div>
      <div className="fl-space-allocation">
        {ownerPaid&&<div className="fl-space-portion" aria-hidden="true">
          <span style={{width:(breakdown.personalShare/expense.total*100)+"%"}}/>
          <span style={{width:(repaid/expense.total*100)+"%"}}/>
          <span style={{width:(outstanding/expense.total*100)+"%"}}/>
        </div>}
        <dl className="fl-space-allocation-values" data-visual={ownerPaid}>
          <Pair label="Personal share" value={money(breakdown.personalShare)}/>
          <Pair label={ownerPaid?"Repaid":"You've paid"} value={money(repaid)}/>
          <Pair label={ownerPaid?"Still owed to you":"You still owe"} value={money(outstanding)}/>
        </dl>
        {ownerPaid&&<dl className="fl-space-ticket-summary">
          <Pair label="Originally owed to you" value={money(originallyOwed)}/>
        </dl>}
      </div>
    </div>
    <section className="fl-space-participants" aria-label="Participant allocations">
      <h4>How it was shared</h4>
      <ul>{expense.shares.map(share=>{
        const walletObligation=ownerPaid ? share.member!==MIRA : share.member===MIRA;
        const left=share.amount-share.settled;
        const status=share.member===expense.payer?"Paid the bill":!walletObligation?"Outside this wallet":
          left===0?"Settled":share.settled>0?money(share.settled)+" paid · "+money(left)+" remaining":
          money(left)+(ownerPaid?" owed to you":" you owe");
        return <li key={share.member}>
          <span className="fl-space-avatar" aria-hidden="true">{person(share.member,snapshot).charAt(0)}</span>
          <div><strong>{person(share.member,snapshot)}{share.member===MIRA?" (you)":""}</strong><small>{status}</small></div>
          <b>{money(share.amount)}</b>
          {walletObligation && left>0 && <button type="button" className="fl-space-text-action" onClick={()=>onSettle(share)}>
            {ownerPaid?"Repay "+person(share.member,snapshot)+"’s share":"Pay your share"}
          </button>}
        </li>;
      })}</ul>
    </section>
    {related.length>0 && <section className="fl-space-settlement-history" aria-label="Settlement activity">
      <h4>Settlement activity</h4>
      <ul>{related.map(transaction=><li key={transaction.id}><a href={detail("activity",transaction.id)}><span>{transaction.party} · {day(transaction.at)}</span><b>{money(transaction.amount)}</b><ChevronRight size={16} aria-hidden="true"/></a></li>)}</ul>
    </section>}
    <div className="fl-space-ticket-links">
      <a className="fl-space-text-action" href="/insights/">Spending insights <ArrowRight aria-hidden="true" size={16}/></a>
    </div>
  </article>;
}

function AvatarStack({snapshot,members}: {snapshot:LedgerSnapshot;members:readonly string[]}) {
  return <span className="fl-space-avatar-stack" aria-hidden="true">{members.map(member=><span className="fl-space-avatar" key={member}>{person(member,snapshot).charAt(0)}</span>)}</span>;
}

type Overlay = "create"|"manage"|"attach"|"peer"|{expense:Expense;share:Expense["shares"][number]}|null;
type SpacesProps = {snapshot:LedgerSnapshot;id?:string;paymentId?:string;expenseId?:string};

export function Spaces(props: SpacesProps) {
  return <SpacesView key={props.snapshot.walletId} {...props}/>;
}

function SpacesView({snapshot,id,paymentId,expenseId}: SpacesProps) {
  const group=snapshot.groups.find(item=>item.id===id);
  const [overlay,setOverlay]=useState<Overlay>(()=>paymentId&&eligiblePayments(snapshot).some(tx=>tx.id===paymentId)?"attach":null);
  const [lastSettlement,setLastSettlement]=useState<{id:string;received:boolean}|null>(null);
  const settlement=lastSettlement && snapshot.transactions.find(transaction=>transaction.id===lastSettlement.id);
  const result=useRef<HTMLDivElement>(null);
  const selected=group?snapshot.expenses.filter(expense=>expense.groupId===group.id):snapshot.expenses;
  const owed=sumAmounts(selected,"outstanding");
  const due=sumAmounts(selected,"payable");
  const close=()=>setOverlay(null);
  useEffect(()=>{
    if (expenseId) document.getElementById("expense-"+expenseId)?.scrollIntoView({block:"start"});
  },[expenseId]);
  useEffect(()=>{
    if (lastSettlement) result.current?.focus();
  },[lastSettlement]);

  function saved(expenseId:string,groupId:string) {
    close();
    if (group?.id===groupId) {
      window.history.replaceState(null,"",expenseLink(groupId,expenseId));
      requestAnimationFrame(()=>document.getElementById("expense-"+expenseId)?.scrollIntoView({block:"start"}));
    } else {
      window.location.assign(expenseLink(groupId,expenseId));
    }
  }
  if (id&&!group) return <section className="fl-record-empty"><h2>Space unavailable</h2><p>Open Spaces to choose a local record.</p><a className="fl-space-text-action" href="/spaces/">View spaces</a></section>;

  return <div className="fl-spaces" data-detail={Boolean(group)}>
    <div className="fl-spaces-header">
      <div>
        {group&&<h2>{group.name}</h2>}
        {group ? <div className="fl-space-members">
          <AvatarStack snapshot={snapshot} members={group.members}/>
          <p>{group.members.map(member=>person(member,snapshot)).join(", ")}</p>
        </div> : <p>Track your share, repayments and what’s still owed.</p>}
      </div>
      {group ? <button className="fl-space-text-action" type="button" onClick={()=>setOverlay("manage")}>Manage participants</button> :
        <Action onClick={()=>setOverlay("create")}><Plus aria-hidden="true" size={17}/>Create space</Action>}
    </div>
    <section className="fl-spaces-balance" aria-label={group?"Space balances":"Shared balances"}>
      <div><ArrowDownLeft aria-hidden="true" size={20}/><p>Owed to you</p><strong>{money(owed)}</strong></div>
      <div><ArrowUpRight aria-hidden="true" size={20}/><p>You owe</p><strong>{money(due)}</strong></div>
    </section>
    {group ? <>
      <div className="fl-space-list-head" role="group" aria-label="Add an expense">
        <div className="fl-actions">
          <Action secondary onClick={()=>setOverlay("peer")}>Create expense</Action>
          <Action onClick={()=>setOverlay("attach")}><Split aria-hidden="true" size={16}/>Attach payment</Action>
        </div>
      </div>
      {lastSettlement&&<div className="fl-space-notice" role="status" tabIndex={-1} ref={result}>
        <Check aria-hidden="true" size={19}/>
        <span><strong>{lastSettlement.received?"Repayment received":"Share paid"}</strong>
          {settlement&&<small>{money(settlement.amount)} {lastSettlement.received?"added to":"paid from"} your demo wallet</small>}
        </span>
        {lastSettlement.received&&<a className="fl-space-text-action" href={"/goals/?repayment="+encodeURIComponent(lastSettlement.id)}>Save from this repayment <ArrowRight aria-hidden="true" size={16}/></a>}
      </div>}
      {selected.length>0 ? <div className="fl-space-ledger">
        {[...selected].reverse().map(expense=><ExpenseTicket key={expense.paymentId} expense={expense} snapshot={snapshot} selected={expense.paymentId===expenseId}
          onSettle={share=>setOverlay({expense,share})}/>)}
      </div> : <section className="fl-space-empty"><Split aria-hidden="true" size={24}/><h3>No shared expenses yet</h3>
        <p>Attach a payment you made or record a bill that a demo participant paid.</p></section>}
    </> : <section className="fl-space-index" aria-labelledby="fl-space-index-heading">
      <h2 id="fl-space-index-heading">Your spaces</h2>
      {snapshot.groups.length>0 ? <ul>{snapshot.groups.map(item=>{
        const entries=snapshot.expenses.filter(expense=>expense.groupId===item.id);
        const collect=sumAmounts(entries,"outstanding");
        const pay=sumAmounts(entries,"payable");
        return <li key={item.id}><a href={detail("spaces",item.id)}>
          <span className="fl-space-index-icon"><UsersRound size={21} aria-hidden="true"/></span>
          <span className="fl-space-index-name"><strong>{item.name}</strong><small>{item.members.length} participants · {entries.length} {entries.length===1?"expense":"expenses"}</small></span>
          <AvatarStack snapshot={snapshot} members={item.members}/>
          <span className="fl-space-index-money">{collect>0&&<span>{money(collect)} owed to you</span>}{pay>0&&<span>{money(pay)} you owe</span>}
            {collect===0&&pay===0&&<span>No outstanding balance</span>}</span>
          <ChevronRight size={18} aria-hidden="true"/>
        </a></li>;
      })}</ul> : <div className="fl-space-empty"><h3>No spaces yet</h3><p>Create a space to track a shared bill.</p></div>}
      {paymentId&&overlay===null&&eligiblePayments(snapshot).some(tx=>tx.id===paymentId)&&<Action onClick={()=>setOverlay("attach")}>Attach this payment</Action>}
    </section>}
    {(overlay==="create"||overlay==="manage")&&<GroupForm key={overlay} group={overlay==="manage"?group:undefined} snapshot={snapshot} onClose={close}/>}
    {(overlay==="attach"||overlay==="peer")&&<ExpenseForm key={overlay} snapshot={snapshot} group={group} kind={overlay} initialPayment={paymentId} onClose={close} onSaved={saved}/>}
    {overlay&&typeof overlay==="object"&&<SettlementForm expense={overlay.expense} share={overlay.share} snapshot={snapshot} onClose={close}
      onSaved={(id,received)=>{setLastSettlement({id,received});close();}}/>}
  </div>;
}
