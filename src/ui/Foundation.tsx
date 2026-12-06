"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { chooseAppearance, readAppearance, subscribeAppearance, systemAppearance } from "../platform/appearance";
import { keepFocusAboveNavigation } from "./mobile-focus";
import { notificationFeed } from "../domain/notifications";
import { dismissWalletReplacement, loadSharedLunch, refreshWallet, resetWallet, useWallet } from "../state/wallet";
import { Wordmark } from "./brand";
import { Icon, type IconName } from "./icons";
import { DemoProfile, MoneyRequests, priorities } from "./interactions";
import { keepIntent, Payment, readActiveIntent } from "./payment";
import { Action, Dialog } from "./primitives";
import { ActivityDetail, ActivityHistory } from "./records";
import { HomeLedger } from "./HomeLedger";
import { ReceiveMoney } from "./receive";
import { Spaces } from "./spaces/Spaces";
import { Goals } from "./goals/Goals";
import { Insights } from "./insights/Insights";
import { Recurring } from "./recurring/Recurring";
import { Rewards } from "./rewards/Rewards";
import { Notifications } from "./notifications/Notifications";
import "./paper-shell.css";
import "./pay07-shell.css";

type Area = "home" | "activity" | "spaces" | "goals" | "insights" | "recurring" | "rewards" | "notifications";
type Page = Area | "activity-detail" | "spaces-detail" | "goals-detail" | "recurring-detail";
type Overlay = "appearance" | "payment" | "incoming" | "qr-payment" | "merchant-payment" | "requests" | "profile" | "example" | "settings" | "reset" | null;

const mainNav: { area: Area; title: string; icon: IconName; href: string }[] = [
  { area: "home", title: "Home", icon: "home", href: "/" },
  { area: "activity", title: "Activity", icon: "activity", href: "/activity/" },
  { area: "spaces", title: "Spaces", icon: "spaces", href: "/spaces/" },
  { area: "insights", title: "Insights", icon: "goals", href: "/insights/" },
  { area: "goals", title: "Goals", icon: "leaf", href: "/goals/" },
  { area: "recurring", title: "Recurring", icon: "calendar", href: "/recurring/" },
  { area: "rewards", title: "Rewards", icon: "check", href: "/rewards/" },
];
const mobileNav = mainNav.slice(0,4);
const moreAreas = mainNav.slice(4);
function explain(error: unknown) { return error instanceof Error ? error.message : "This change could not be saved. Try again."; }

const subscribeURL = (listener: () => void) => { window.addEventListener("popstate",listener); return () => window.removeEventListener("popstate",listener); };
const getLocalQuery = () => window.location.search;

const pageTitles: Record<Page,string> = {home:"Your wallet",insights:"Spending insights",activity:"Activity",spaces:"Shared spaces",goals:"Savings goals",
  recurring:"Recurring payments",rewards:"Rewards",notifications:"Notifications","activity-detail":"Transaction details",
  "spaces-detail":"Space details","goals-detail":"Goal details","recurring-detail":"Scheduled payment"};
const headingDate = new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Kolkata"});

export function Foundation({page}:{page:Page}) {
  const router=useRouter();
  const {snapshot,status,error,walletReplaced}=useWallet();
  const hydrated = Boolean(snapshot);
  const query = new URLSearchParams(useSyncExternalStore(subscribeURL,getLocalQuery,()=>""));
  const id = query.get("id") ?? "";
  const activeTheme=useSyncExternalStore(subscribeAppearance,readAppearance,systemAppearance);
  const [overlay,setOverlay]=useState<Overlay>(null);
  const [resetError,setResetError]=useState(""); const [resetting,setResetting]=useState(false);
  const replacementWallet = useRef<string|null>(null);
  const active=page.split("-")[0]; const detailPage=page.endsWith("-detail");
  const name = snapshot?.profile.name ?? "Mira";
  const initial = name.charAt(0);
  const unread = useMemo(()=>{
    if (!snapshot) return 0;
    const read = new Set(snapshot.readNotifications);
    return notificationFeed(snapshot).filter(item=>!read.has(item.id)).length;
  },[snapshot]);
  const openedReview = useRef(false);
  useEffect(()=>{
    if(page!=="home" || !snapshot || openedReview.current) return;
    const pending=readActiveIntent();
    const review=pending && (pending.walletId !== snapshot.walletId ||
      snapshot.intents.some(item=>item.id===pending.id && item.status!=="cancelled"));
    const route=new URLSearchParams(window.location.search);
    const launch=route.get("requests")==="1" ? "requests" : route.get("pay")==="lake-cafe" ? "qr-payment" :
      route.get("pay")==="merchant" ? "merchant-payment" : null;
    if(!launch && !review) {openedReview.current=true; return;}
    const timer=window.setTimeout(()=>{
      openedReview.current=true;
      if(launch) window.history.replaceState(null,"","/");
      setOverlay(launch==="requests" ? launch : review ? "payment" : launch);
    },0);
    return ()=>window.clearTimeout(timer);
  },[snapshot,page]);
  const close=()=>setOverlay(null);
  const tools=<><button type="button" onClick={()=>setOverlay("appearance")}><Icon name="appearance"/><span>Appearance</span></button><a href="/install/"><Icon name="device"/><span>Installation</span></a></>;
  async function replaceDemo(example: boolean) {
    if (resetting || !replacementWallet.current) return;
    setResetting(true);
    setResetError("");
    try {
      if (example) await loadSharedLunch(replacementWallet.current);
      else await resetWallet(replacementWallet.current);
      keepIntent(null);
      dismissWalletReplacement();
      close();
      router.replace(example ? "/#shared-lunch" : "/");
    } catch (error) { setResetError(explain(error)); }
    finally { setResetting(false); }
  }
  function reviewExample() {
    replacementWallet.current = snapshot?.walletId ?? null;
    setResetError("");
    setOverlay("example");
  }
  return <div className="fl-shell" data-theme={activeTheme}><a className="fl-skip" href="#fl-main">Skip to content</a>
    <aside className="fl-rail"><Link href="/" prefetch={false} className="fl-brand-link" aria-label="Foldlane home"><Wordmark/></Link>
      <nav className="fl-main-nav" aria-label="Primary">{mainNav.map(item=><a key={item.area} href={item.href} aria-current={active===item.area?"page":undefined}><Icon name={item.icon}/>{item.title}</a>)}</nav>
      <div className="fl-rail-tools">{tools}</div>
      <button className="fl-profile" type="button" onClick={()=>setOverlay("settings")}><span className="fl-avatar">{initial}</span><span><strong>{name}</strong><small>Local demo profile</small></span><Icon name="settings" size={16}/></button>
    </aside>
    <div className="fl-stage"><header className="fl-topbar">
      <Link href="/" prefetch={false} className="fl-mobile-brand" aria-label="Foldlane home"><Wordmark/></Link>
      <span className="fl-breadcrumb">{mainNav.find(item=>item.area===active)?.title ?? "Notifications"}</span>
      <div className="fl-header-tools">
        <span className="fl-local-tag"><i/>Demo wallet</span>
        <a className="fl-icon-btn fl-update-button" href="/notifications/" aria-current={active==="notifications"?"page":undefined}
          aria-label={unread ? "Notifications, "+unread+" unread" : "Notifications"}>
          <Icon name="bell"/>{unread>0&&<span aria-hidden="true">{unread>99?"99+":unread}</span>}
        </a>
        <button type="button" className="fl-mobile-tools fl-icon-btn" aria-label="Open preferences" onClick={()=>setOverlay("settings")}><span className="fl-avatar" aria-hidden="true">{initial}</span></button>
      </div>
    </header>
      <main id="fl-main" className="fl-main" tabIndex={-1} onFocus={keepFocusAboveNavigation}>
        {detailPage&&<a className="fl-back" href={"/"+active+"/"}><Icon name="back" size={16}/>Back to {active}</a>}
        <div className={detailPage ? "fl-heading fl-heading-detail" : "fl-heading"}><div>{page==="home"&&snapshot&&<p>{headingDate.format(new Date(snapshot.scenarioDay+"T10:00:00+05:30"))}</p>}<h1>{page==="home"&&snapshot ? "Hello, " + name + "." : pageTitles[page]}</h1></div></div>
        {error && <p role="alert" className="fl-error">{error}</p>}
        {walletReplaced && <p className="fl-note" aria-live="polite">This wallet was replaced in another tab. Start a fresh review before making changes.</p>}
        {status==="error" && <Action secondary onClick={()=>{void refreshWallet().catch(()=>{});}}>Retry local storage</Action>}
        {!hydrated && status!=="error" && <p role="status" className="fl-loading">Opening your local wallet…</p>}
        {snapshot && page==="home" && <HomeLedger snapshot={snapshot} onSend={()=>setOverlay("payment")} onReceive={()=>setOverlay("incoming")} onRequest={()=>setOverlay("requests")} onExample={reviewExample}/>}
        {snapshot && page==="activity" && <ActivityHistory key={snapshot.walletId} snapshot={snapshot}/>}
        {snapshot && page==="activity-detail" && <ActivityDetail snapshot={snapshot} id={id}/>}
        {snapshot && page==="insights" && <Insights snapshot={snapshot}/>}
        {snapshot && (page==="spaces" || page==="spaces-detail") && <Spaces snapshot={snapshot} id={page==="spaces-detail"?id:undefined} paymentId={query.get("paymentId")??undefined} expenseId={query.get("expense")??undefined}/>}
        {snapshot && (page==="goals" || page==="goals-detail") && <Goals snapshot={snapshot} id={page==="goals-detail"?id:undefined} repaymentId={query.get("repayment")??undefined}/>}
        {snapshot && (page==="recurring" || page==="recurring-detail") && <Recurring snapshot={snapshot} id={page==="recurring-detail"?id:undefined} occurrenceId={query.get("occurrence")??undefined}/>}
        {snapshot && page==="rewards" && <Rewards snapshot={snapshot} awardId={query.get("award")??undefined}/>}
        {snapshot && page==="notifications" && <Notifications key={snapshot.generation} snapshot={snapshot}/>}
      </main>
    </div>
    <nav className="fl-mobile-nav" aria-label="Mobile primary">{mobileNav.map(item=><a key={item.area} href={item.href} aria-current={active===item.area?"page":undefined}><Icon name={item.icon} size={20}/><span>{item.title}</span></a>)}
      <button type="button" aria-current={moreAreas.some(item=>item.area===active)?"page":undefined} onClick={()=>setOverlay("settings")}><Icon name="more" size={20}/><span>More</span></button></nav>
    {(overlay==="payment" || overlay==="qr-payment" || overlay==="merchant-payment")&&snapshot&&
      <Payment snapshot={snapshot} close={close} initial={overlay==="qr-payment" ? "qr" : overlay==="merchant-payment" ? "merchant" : "contact"}/>}
    {overlay==="incoming" && snapshot && <ReceiveMoney snapshot={snapshot} close={close}/>}
    {overlay==="requests" && snapshot && <MoneyRequests snapshot={snapshot} close={close}/>}
    {overlay==="profile" && snapshot && <DemoProfile snapshot={snapshot} close={close}/>}
    {overlay==="appearance"&&<Dialog title="Appearance" onClose={close}><fieldset className="fl-theme-options"><legend>Color theme</legend>{(["system","light","dark"] as const).map(value=><label key={value}><input type="radio" name="appearance" checked={activeTheme===value} onChange={()=>chooseAppearance(value)}/>{value==="system"?"Use device setting":value==="light"?"Light":"Dark"}</label>)}</fieldset><Action onClick={close}>Done</Action></Dialog>}
    {overlay==="settings"&&<Dialog title="Preferences" onClose={close}>
      <section className="fl-pref-section" aria-labelledby="preferences-profile">
        <h3 id="preferences-profile">Profile and device</h3>
        <div className="fl-pref-links">
          {snapshot?.profile.completed
            ? <button type="button" onClick={()=>setOverlay("profile")}><span className="fl-avatar" aria-hidden="true">{initial}</span><span>Demo profile</span><small>{priorities[snapshot.profile.priority]}</small></button>
            : <Link prefetch={false} href="/onboarding/" onClick={close}><Icon name="info"/>Set up demo profile</Link>}
          {tools}
        </div>
      </section>
      <section className="fl-pref-section" aria-labelledby="preferences-wallet">
        <h3 id="preferences-wallet">Wallet tools</h3>
        <div className="fl-pref-links">
          <Link prefetch={false} href="/goals/" onClick={close}><Icon name="leaf"/>Savings goals</Link>
          <a href="/recurring/"><Icon name="calendar"/>Recurring payments</a>
          <a href="/rewards/"><Icon name="check"/>Rewards</a>
          <a href="/notifications/"><Icon name="bell"/>Notifications{unread>0&&<small>{unread} unread</small>}</a>
        </div>
      </section>
      <section className="fl-pref-section" aria-labelledby="preferences-demo">
        <h3 id="preferences-demo">Demo data</h3>
        <div className="fl-pref-links">
          <button type="button" onClick={reviewExample}><Icon name="split"/>Explore a shared lunch</button>
          <button type="button" className="fl-reset-link" aria-describedby="reset-hint" onClick={()=>{replacementWallet.current=snapshot?.walletId??null;setResetError("");setOverlay("reset");}}><Icon name="back"/>Reset demo</button>
        </div>
        <p id="reset-hint" className="fl-note">Resets this browser’s wallet and activity.</p>
      </section>
    </Dialog>}
    {(overlay==="reset" || overlay==="example")&&<Dialog title={overlay==="example"?"Load the shared lunch?":"Reset this demo?"} onClose={close} locked={resetting}>
      <p className="fl-note">{overlay==="example"
        ? "This replaces your local demo wallet with a paid café bill, one reimbursement and a savings contribution."
        : "This replaces your payments, spaces, schedules, rewards and notification history with the original demo wallet."}</p>
      {resetError&&<p role="alert" className="fl-error">{resetError}</p>}
      <div className="fl-actions"><Action secondary onClick={close} disabled={resetting}>Keep wallet</Action>
        <Action disabled={resetting} onClick={()=>void replaceDemo(overlay==="example")}>{resetting?"Loading…":overlay==="example"?"Load shared lunch":"Reset demo"}</Action></div>
    </Dialog>}
  </div>;
}
