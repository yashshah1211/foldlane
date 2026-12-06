"use client";

import Link from "next/link";
import { useMemo,useSyncExternalStore } from "react";
import { ReceiptDrawing } from "../design/art";
import { dashboard } from "../domain/activity";
import { balance, expenseBreakdown, type LedgerSnapshot } from "../domain/ledger";
import { addPaise } from "../domain/money";
import { recurringLink, recurringOccurrences } from "../domain/recurring";
import { Icon } from "./icons";
import { Pair } from "./primitives";
import { ActivityList, detail, expenseLink, money } from "./records";

const maskKey = "foldlane:hide-balance";
function isMasked() {
  try { return localStorage.getItem(maskKey) === "1"; } catch { return false; }
}
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("foldlane-balance-visibility", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("foldlane-balance-visibility", listener);
  };
}
function toggleMask() {
  try {
    localStorage.setItem(maskKey, isMasked() ? "0" : "1");
    window.dispatchEvent(new Event("foldlane-balance-visibility"));
  } catch { /* Storage access is shared with other view preferences. */ }
}

function ShareSummary({ snapshot, financial, openExample }: {snapshot: LedgerSnapshot; financial:ReturnType<typeof dashboard>; openExample: () => void}) {
  const expense = snapshot.expenses.at(-1);
  const payment = expense && snapshot.transactions.find(tx => tx.id === expense.paymentId);
  const share = expense ? expenseBreakdown(expense) : undefined;
  const repayments = new Set(snapshot.transactions.filter(tx=>tx.kind==="reimbursement" && tx.sourceId===expense?.paymentId).map(tx=>tx.id));
  const saved = snapshot.transactions.filter(tx=>tx.kind==="goal-contribution" &&
    ((tx.repaymentId && repayments.has(tx.repaymentId)) ||
      (tx.id==="record-example-savings" && expense?.paymentId.startsWith("record-shared-lunch-"))))
    .reduce((sum,tx)=>addPaise(sum,tx.amount),0);
  return <section className="fl-share-paper" aria-labelledby="share-title" id="shared-lunch">
    <div className="fl-share-head">
      <div><h2 id="share-title">Your share</h2><p>{expense ? expense.name + " · Shared expense" : "What you paid and what you spent"}</p></div>
      <span className="fl-share-icon"><Icon name="split" size={22}/></span>
    </div>
    {expense && share ? <>
      <dl className="fl-share-figures">
        <Pair label="Original payment" value={money(expense.total)}/>
        <Pair label="Your personal share" value={money(share.personalShare)}/>
        {payment ? <>
          <Pair label="Originally owed to you" value={money(share.originallyOwed)}/>
          <Pair label="Repaid to you" value={money(share.repaid)}/>
          <Pair label="Still owed to you" value={money(share.outstanding)}/>
        </> : <Pair label="Still to pay" value={money(share.payable)}/>}
        {!!saved && <Pair label="Moved to savings" value={money(saved)}/>}
      </dl>
      <div className="fl-actions">
        {payment && <Link prefetch={false} href={detail("activity",payment.id)} className="fl-paper-link">See original receipt <Icon name="arrow" size={17}/></Link>}
        <Link prefetch={false} href={expenseLink(expense.groupId,expense.paymentId)} className="fl-paper-link">View shared expense <Icon name="arrow" size={17}/></Link>
      </div>
      {snapshot.expenses.length > 1 && <p className="fl-note">{money(financial.receivables)} still owed across all spaces.</p>}
    </> : <>
      <dl className="fl-share-figures">
        <Pair label="Paid out" value={money(financial.grossOutflow)}/>
        <Pair label="Personal spending" value={money(financial.personalExpenditure)}/>
        <Pair label="Still owed to you" value={money(financial.receivables)}/>
      </dl>
      <button className="fl-paper-link" type="button" onClick={openExample}>Explore a shared lunch <Icon name="arrow" size={17}/></button>
    </>}
  </section>;
}

function SavingsShortcut({ snapshot, hidden }: { snapshot: LedgerSnapshot; hidden: boolean }) {
  const goals = snapshot.goals.filter(goal => !goal.closed);
  const amounts = goals.map(goal => ({ goal, saved: balance(snapshot, goal.id) }));
  const focus = amounts.find(({ goal, saved }) => saved < goal.target) ?? amounts[0];
  if (!focus) return <a className="fl-savings-shortcut" href="/goals/">
    <span className="fl-wallet-context-icon"><Icon name="leaf"/></span>
    <span><strong>Savings goals</strong><small>Set money aside for a goal.</small></span>
    <Icon name="chevron" size={16}/>
  </a>;
  const { goal, saved } = focus;
  const percent = Math.min(100, Math.floor(100 * saved / goal.target));
  return <a className="fl-savings-shortcut" href={detail("goals",goal.id)}>
    <span className="fl-wallet-context-icon"><Icon name="leaf"/></span>
    <span><strong>{goal.name}</strong>
      {hidden ? <small>Savings goal</small> : <>
        <small>{percent === 100 ? "Savings target reached" : percent + "% of " + money(goal.target) + " saved"}</small>
        <span className="fl-home-goal-track" aria-hidden="true"><span style={{ width: percent + "%" }}/></span>
      </>}
    </span>
    <Icon name="chevron" size={16}/>
  </a>;
}

export function HomeLedger({snapshot, onSend, onReceive, onRequest, onExample}: {
  snapshot: LedgerSnapshot;
  onSend: () => void;
  onReceive: () => void;
  onRequest: () => void;
  onExample: () => void;
}) {
  const financial = useMemo(()=>dashboard(snapshot),[snapshot]);
  const next = recurringOccurrences(snapshot).find(item=>item.status==="overdue" || item.status==="due" || item.status==="upcoming");
  const claimable = snapshot.awards.filter(award=>!award.creditId).reduce((sum,award)=>addPaise(sum,award.amount),0);
  const hidden = useSyncExternalStore(subscribe,isMasked,()=>false);
  const display = (amount: number) => hidden ? "•••••" : money(amount);
  return <>
    <div className="fl-wallet-workspace">
      <div className="fl-wallet-column">
        <section className="fl-wallet-panel" aria-labelledby="fl-wallet-title">
          <div className="fl-wallet-top"><h2 id="fl-wallet-title"><Icon name="wallet" size={17}/>Available to spend</h2>
            <button className="fl-icon-btn fl-balance-mask" type="button" onClick={toggleMask}
              aria-label={hidden ? "Show balances" : "Hide balances"}><Icon name={hidden ? "eyeOff" : "eye"} size={20}/></button>
          </div>
          <div className="fl-balance" aria-label={hidden ? "Balance hidden" : undefined}>{display(financial.available)}</div>
          <ReceiptDrawing/>
          <dl className="fl-balance-breakdown">
            <div><dt>In savings</dt><dd>{display(financial.saved)}</dd></div>
            <div><dt>Total wallet</dt><dd>{display(financial.wallet)}</dd></div>
          </dl>
        </section>
        <div className="fl-quick-actions" aria-label="Payment actions" role="group">
          <Link prefetch={false} href="/scan/"><span><Icon name="scan" size={22}/></span>Scan QR</Link>
          <button type="button" onClick={onSend}><span><Icon name="up" size={22}/></span>Send money</button>
          <button type="button" onClick={onReceive}><span><Icon name="down" size={22}/></span>Receive money</button>
          <button type="button" onClick={onRequest}><span><Icon name="request" size={22}/></span>Request money</button>
        </div>
      </div>
      <ShareSummary snapshot={snapshot} financial={financial} openExample={onExample}/>
    </div>
    {!snapshot.profile.completed && <section className="fl-setup-strip" aria-label="Demo profile setup">
      <div><strong>Make it your wallet</strong><p>Set up a demo profile. Your activity stays in this browser.</p></div>
      <Link prefetch={false} href="/onboarding/" className="fl-paper-link">Set up demo profile <Icon name="arrow" size={17}/></Link>
    </section>}
    <div className="fl-wallet-lower">
      <section className="fl-activity-section">
        <div className="fl-section-head"><h2>Recent activity</h2><Link prefetch={false} href="/activity/">View activity <Icon name="chevron" size={15}/></Link></div>
        <ActivityList rows={financial.recent}/>
      </section>
      <aside className="fl-wallet-context" aria-label="Savings and upcoming payments">
        <h2>Looking ahead</h2>
        <SavingsShortcut snapshot={snapshot} hidden={hidden}/>
        {next && <a href={recurringLink(next.ruleId,next.id)}><span className="fl-wallet-context-icon"><Icon name="calendar"/></span><span>
        <strong>{next.status==="overdue" ? "Overdue scheduled payment" : next.status==="due" ? "Scheduled payment due" : "Next scheduled payment"}</strong>
        <small>{next.dueDate} · {display(next.amount)}</small>
      </span><Icon name="chevron" size={16}/></a>}
      {(claimable > 0 || financial.cashback > 0) && <a href="/rewards/"><span className="fl-wallet-context-icon"><Icon name="check"/></span><span>
        <strong>{claimable ? "Cashback ready to claim" : "Cashback credited"}</strong>
        <small>{display(claimable || financial.cashback)}</small>
      </span><Icon name="chevron" size={16}/></a>}
      </aside>
    </div>
    {financial.events.length > 0 && <section className="fl-updates-strip" aria-labelledby="wallet-updates">
      <h2 id="wallet-updates">Wallet updates</h2>
      <ul>{financial.events.slice(0,2).map(event => <li key={event.id}>
        {event.transactionId ? <Link prefetch={false} href={detail("activity",event.transactionId)}>{event.title}</Link> :
          event.spaceId && event.expenseId ? <Link prefetch={false} href={expenseLink(event.spaceId,event.expenseId)}>{event.title}</Link> : event.title}
        <span>{event.message}</span>
      </li>)}</ul>
      <a href="/notifications/" className="fl-paper-link">View all updates <Icon name="arrow" size={17}/></a>
    </section>}
  </>;
}
