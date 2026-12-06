"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { directions, names, views, type Direction, type View } from "./directions";
import { Icon, ReceiptDrawing, SplitStrip, type IconName } from "./art";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource-variable/dm-sans/wght.css";
import "./studio.css";

type Theme = "light" | "dark";
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
const links: { view: View; label: string; icon: IconName }[] = [
  {view:"home", label:"Overview", icon:"home"}, {view:"pay", label:"Pay", icon:"pay"},
  {view:"split", label:"Shared expenses", icon:"split"}, {view:"insights", label:"Insights", icon:"insights"},
];
const people = [
  {initial:"M",name:"Mira",sub:"Your share",value:"₹300.01",tone:"a"},
  {initial:"D",name:"Dev",sub:"Repaid in full",value:"₹300.00",tone:"b"},
  {initial:"N",name:"Noor",sub:"Still owed to you",value:"₹300.00",tone:"c"},
];
const categories = [
  {name:"Groceries",value:79000,icon:"bag",entries:[["Weekly shop","₹560.00"],["Market basket","₹230.00"]]},
  {name:"Dining",value:62001,icon:"mug",entries:[["Lake Café","₹300.01"],["Lunch at Rasa","₹320.00"]]},
  {name:"Travel",value:27000,icon:"train",entries:[["Metro pass","₹270.00"]]},
  {name:"Other",value:16000,icon:"pocket",entries:[["Stationery","₹160.00"]]},
] as const;
const transactionRows: {icon:IconName; name:string; sub:string; amount:string; view:View}[] = [
  {icon:"pocket", name:"Trip fund", sub:"Savings contribution", amount:"₹200.00",view:"home"},
  {icon:"people", name:"Dev Malhotra", sub:"Reimbursement received", amount:"+₹300.00",view:"split"},
  {icon:"mug", name:"Lake Café", sub:"Shared dining expense", amount:"−₹900.01",view:"split"},
];
function fromQuery() {
  const query = new URLSearchParams(window.location.search);
  const requested = query.get("view") as View;
  return {view: views.includes(requested) ? requested : "home" as View, theme: query.get("theme") === "dark" ? "dark" as Theme : "light" as Theme};
}
function amountValue(raw: string) {
  const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] || "").padEnd(2,"0")) : NaN;
}
function SectionHeading({ title, detail }: {title:string; detail?:string}) {
  return <div className="fds-section-heading"><h2>{title}</h2>{detail && <span>{detail}</span>}</div>;
}
function Brand() {
  return <span className="fds-brand"><Image src="/brand/mark.svg" alt="" width={32} height={32} unoptimized/><span>Foldlane</span></span>;
}
function Action({label,icon="arrow",onClick,secondary=false}:{label:string;icon?:IconName;onClick:()=>void;secondary?:boolean}) {
  return <button type="button" className={"fds-action"+(secondary?" fds-secondary":"")} onClick={onClick}><span>{label}</span><Icon name={icon} size={17}/></button>;
}
function BalanceArt({direction}:{direction:Direction}) {
  if(direction==="paper") return <ReceiptDrawing/>;
  if(direction==="signal") return <div className="fds-meter-art"><span>Available / total wallet</span><div role="img" aria-label="81 percent available, 19 percent saved">{Array.from({length:32},(_,i)=><i key={i} data-reserve={i>=26}/>)}</div><small>81% available</small></div>;
  return <div className="fds-room-art" aria-hidden="true"><div className="fds-folder-back"/><div className="fds-folder-front"><span className="fds-stamped-mark">F</span><span>Weekend Table</span></div></div>;
}
function Activity() {
  return <section className="fds-activity"><SectionHeading title="Recent activity" detail="5 Dec"/><ul>{transactionRows.map(t=><li key={t.name}><span className="fds-row-icon"><Icon name={t.icon}/></span><span className="fds-row-name"><b>{t.name}</b><small>{t.sub}</small></span><strong>{t.amount}</strong></li>)}</ul></section>;
}
function SpaceNote({onOpen}:{onOpen:()=>void}) {
  return <section className="fds-space-note"><div className="fds-section-heading"><span className="fds-space-icon"><Icon name="people" size={23}/></span><span>3 members</span></div><h2>Weekend Table</h2><p>Lake Café lunch</p><SplitStrip/><div className="fds-owed"><span>Still owed to you</span><b>₹300.00</b></div><button type="button" className="fds-text-action" onClick={onOpen}>View breakdown <Icon name="arrow" size={16}/></button></section>;
}
function Home({direction,to}:{direction:Direction;to:(v:View)=>void}) {
  return <div className="fds-home">
    <div className="fds-page-title"><h1>{direction==="paper"?"Your wallet":direction==="signal"?"Wallet overview":"Mira’s money desk"}</h1><span className="fds-date">Saturday, 5 December</span></div>
    <section className="fds-balance"><div className="fds-balance-copy"><span>Available to spend</span><h2>₹5,199<span>.99</span></h2><Action label="Make a payment" icon="pay" onClick={()=>to("pay")}/></div><BalanceArt direction={direction}/></section>
    <div className="fds-measures"><div><Icon name="pocket"/><span>In savings</span><strong>₹1,200.00</strong></div><div><Icon name="people"/><span>Owed to you</span><strong>₹300.00</strong></div><div><Icon name="insights"/><span>Personal spend</span><strong>₹1,840.01</strong></div></div>
    <div className="fds-home-bottom"><Activity/><SpaceNote onOpen={()=>to("split")}/></div>
  </div>;
}

function Payment({view,to,raw,setRaw}:{view:View;to:(v:View)=>void;raw:string;setRaw:(s:string)=>void}) {
  const [error,setError]=useState("");
  const paise=amountValue(raw);
  const total=Number.isSafeInteger(paise)&&paise>0&&paise<=519999?paise:18000;
  function review() {
    if(!Number.isSafeInteger(paise)||paise<=0) {setError("Enter a positive rupee amount with up to two decimal places.");return;}
    if(paise>519999){setError("You have ₹5,199.99 available. Enter a smaller amount.");return;}
    setError("");to("review");
  }
  const complete=view==="confirmation", reviewing=view==="review";
  return <div className="fds-task"><div className="fds-page-title"><h1>{complete?"Payment confirmation":reviewing?"Review payment":"Make a payment"}</h1></div>
    <div className="fds-task-grid"><section className={"fds-ticket"+(complete?" fds-complete":"")}>
      <div className="fds-ticket-cap"><span>{complete?"Confirmation preview":reviewing?"Final review":"Payment amount"}</span><Icon name={complete?"check":"receipt"}/></div>
      <div className="fds-merchant"><span className="fds-merchant-icon"><Icon name={complete?"check":"mug"} size={27}/></span><div><strong>Lake Café</strong><small>lakecafe@foldlane-demo</small></div></div>
      {view==="pay"?<form onSubmit={e=>{e.preventDefault();review();}}><label htmlFor="fds-amount">Amount in rupees</label><div className="fds-input-line"><span aria-hidden="true">₹</span><input id="fds-amount" inputMode="decimal" maxLength={12} autoComplete="off" value={raw} onChange={e=>{setRaw(e.target.value);setError("");}} aria-invalid={!!error} aria-describedby={error?"fds-pay-error":"fds-funds"}/></div><small id="fds-funds">₹5,199.99 available in demo money</small>{error&&<p id="fds-pay-error" role="alert">{error}</p>}<button className="fds-action" type="submit">Review payment <Icon name="arrow" size={17}/></button></form>:<>
      <span className="fds-money-caption">{complete?"Simulated payment amount":"Amount to pay"}</span><strong className="fds-ticket-total">{money(total)}</strong>
      <div className="fds-facts"><div><span>{complete?"Example reference":"Available after payment"}</span><b>{complete?"FL–DEMO–1205":money(519999-total)}</b></div><div><span>Payment method</span><b>Demo wallet</b></div></div>
      <Action label={complete?"Return to overview":"Preview confirmation"} icon={complete?"home":"check"} onClick={()=>to(complete?"home":"confirmation")}/>
      {!complete && <button className="fds-text-action" type="button" onClick={()=>to("pay")}>Edit amount</button>}</>}
    </section><aside className="fds-context"><Icon name="info"/><h2>About this preview</h2><p>Explore the payment steps with demo money. Your wallet balance stays at ₹5,199.99.</p></aside></div></div>;
}
function Shared({to}:{to:(v:View)=>void}) {
  return <div className="fds-task"><div className="fds-page-title"><h1>Shared expense</h1><span className="fds-date">Weekend Table</span></div><div className="fds-task-grid"><section className="fds-ticket fds-expense">
    <div className="fds-ticket-cap"><span>Expense breakdown</span><Icon name="split"/></div><div className="fds-merchant"><span className="fds-merchant-icon"><Icon name="mug" size={27}/></span><div><strong>Lake Café</strong><small>5 December 2026</small></div></div>
    <span className="fds-money-caption">Paid by you</span><strong className="fds-ticket-total">₹900.01</strong><SplitStrip/><div className="fds-share-title"><h2>Equal split</h2><span>3 people</span></div>
    <ul className="fds-shares">{people.map(p=><li key={p.name}><span className={"fds-person fds-tone-"+p.tone}>{p.initial}</span><span className="fds-row-name"><b>{p.name}</b><small>{p.sub}</small></span><strong>{p.value}</strong></li>)}</ul>
    <p className="fds-rounding">The extra paise goes to Mira, first in the group’s allocation order.</p>
  </section><aside className="fds-context"><Icon name="receipt"/><h2>Your share is ₹300.01</h2><p>The receipt keeps the full ₹900.01. Your spending includes your own share. Noor still owes you ₹300.00.</p><button className="fds-text-action" onClick={()=>to("insights")}>See spending insights <Icon name="arrow" size={16}/></button></aside></div></div>;
}
function Insights({to}:{to:(v:View)=>void}) {
  const [gross,setGross]=useState(false),[selected,setSelected]=useState(1);
  const selectedCategory=categories[selected]??categories[1];
  return <div className="fds-task"><div className="fds-page-title"><h1>Spending insights</h1><span className="fds-date">1–5 December</span></div>
    <div className="fds-task-grid"><section className="fds-ticket fds-insights"><div className="fds-switch" aria-label="Spending basis">{["Personal spend","Wallet outflow"].map((s,i)=><button key={s} type="button" aria-pressed={gross===(i===1)} onClick={()=>setGross(i===1)}>{s}</button>)}</div>
    <span className="fds-money-caption">{gross?"Total paid externally":"Your share of spending"}</span><strong className="fds-ticket-total">{money(gross?244001:184001)}</strong>
    <div className="fds-bars" aria-label="Spending by category">{categories.map((c,i)=>{const value=c.value+(gross&&i===1?60000:0);return <button key={c.name} type="button" aria-pressed={selected===i} onClick={()=>setSelected(i)}><span><b>{c.name}</b><strong>{money(value)}</strong></span><i><em className={"fds-bar-"+i} style={{width:Math.round(value/(gross?244001:184001)*100)+"%"}}/></i></button>;})}</div></section>
    <aside className="fds-context fds-insight-detail"><Icon name={selectedCategory.icon}/><h2>{selectedCategory.name}</h2><ul>{selectedCategory.entries.map(([name,value])=><li key={name}><span>{name}</span><b>{gross&&name==="Lake Café"?"₹900.01":value}</b></li>)}</ul>{selected===1&&<button className="fds-text-action" onClick={()=>to("split")}>Open café split <Icon name="arrow" size={16}/></button>}</aside></div></div>;
}

export function Studio({direction}:{direction:Direction}) {
  const router = useRouter();
  const [view,setView]=useState<View>("home"),[theme,setTheme]=useState<Theme>("light"),[raw,setRaw]=useState("180.00");
  const heading=useRef<HTMLElement>(null);
  useEffect(()=>{function sync(){const next=fromQuery();setView(next.view);setTheme(next.theme);}sync();window.addEventListener("popstate",sync);return()=>window.removeEventListener("popstate",sync);},[]);
  function navigate(next:View, color:Theme=theme){
    const url=new URL(window.location.href);url.searchParams.set("view",next);url.searchParams.set("theme",color);
    window.history.pushState(null,"",url);setView(next);setTheme(color);
    if(next!==view){heading.current?.focus({preventScroll:true});window.scrollTo(0,0);}
  }
  const active=view==="confirmation"||view==="review"?"pay":view;
  const nav=<nav className="fds-nav" aria-label="Prototype screens">{links.map(link=><a key={link.view} href={"?view="+link.view+"&theme="+theme} onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();navigate(link.view);}} aria-current={active===link.view?"page":undefined}><Icon name={link.icon}/><span>{link.label}</span></a>)}</nav>;
  return <div className={"fl-studio fds-"+direction} data-theme={theme} data-screen={view}>
    <a href="#fds-content" className="fds-skip">Skip to content</a>
    <div className="fl-studio-tools"><Link href="/"><Icon name="back" size={15}/><span>Back to wallet</span></Link><label><span className="fds-sr">Visual direction</span><select value={direction} onChange={e=>{router.push("/studio/"+e.target.value+"/?view="+view+"&theme="+theme);}}>{directions.map(d=><option key={d} value={d}>{names[d]}</option>)}</select></label><span className="fds-preview-label">Interactive preview</span></div>
    <div className="fds-layout"><aside className="fds-side"><Brand/>{nav}<div className="fds-profile"><span>M</span><div><b>Mira Shah</b><small>Demo profile</small></div></div></aside>
    <div className="fds-work"><header className="fds-head"><span className="fds-mobile-brand"><Brand/></span><span className="fds-workspace">Personal workspace</span><div className="fds-head-right"><span className="fds-sim"><i/> Demo money</span><button type="button" className="fds-theme" aria-label={"Switch to "+(theme==="light"?"dark":"light")+" theme"} onClick={()=>navigate(view,theme==="light"?"dark":"light")}><Icon name={theme==="light"?"moon":"sun"} size={19}/></button><span className="fds-mini-profile" aria-label="Mira">M</span></div></header>
    <main id="fds-content" className="fds-content" tabIndex={-1} ref={heading}>{view==="home"?<Home direction={direction} to={navigate}/>:view==="split"?<Shared to={navigate}/>:view==="insights"?<Insights to={navigate}/>:<Payment view={view} to={navigate} raw={raw} setRaw={setRaw}/>}</main></div></div>
    <div className="fds-mobile-nav">{nav}</div></div>;
}
