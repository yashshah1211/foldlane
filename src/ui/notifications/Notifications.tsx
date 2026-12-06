"use client";

import { useMemo, useRef, useState, type MouseEvent } from "react";
import type { LedgerSnapshot } from "../../domain/ledger";
import { notificationFeed, type NotificationItem } from "../../domain/notifications";
import { spendingDay } from "../../domain/spending";
import { readNotifications, setNotificationReminders } from "../../state/wallet";
import { Icon, type IconName } from "../icons";
import "./notifications.css";

const categories = {
  payments: { label: "Payments", icon: "wallet" },
  requests: { label: "Requests", icon: "request" },
  spaces: { label: "Shared expenses", icon: "split" },
  savings: { label: "Savings", icon: "leaf" },
  recurring: { label: "Recurring payments", icon: "calendar" },
  rewards: { label: "Rewards", icon: "check" },
} satisfies Record<NotificationItem["category"], { label: string; icon: IconName }>;

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
});
const timeFormat = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
});

type CategoryFilter = NotificationItem["category"] | "all";

function groupByDate(items: NotificationItem[]) {
  const days = new Map<string, NotificationItem[]>();
  for (const item of items) {
    const date = spendingDay(item.at);
    const entries = days.get(date);
    if (entries) entries.push(item);
    else days.set(date, [item]);
  }
  return [...days.entries()];
}

function NotificationRow({ item, unread, busy, onRead }: {
  item: NotificationItem;
  unread: boolean;
  busy: boolean;
  onRead: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const category = categories[item.category];
  const headingId = "notification-" + item.id;
  const timestamp = new Date(item.at);
  return <li className="pl-notification-row" data-unread={unread}>
    <article aria-labelledby={headingId}>
      <span className="pl-notification-icon"><Icon name={category.icon}/></span>
      <div className="pl-notification-copy">
        <div className="pl-notification-meta">
          <span className="pl-notification-kind">{category.label}</span>
          {unread && <span className="pl-notification-new">Unread</span>}
          <time dateTime={item.at} title="India Standard Time">{timeFormat.format(timestamp)}</time>
        </div>
        <h3 id={headingId}>{item.title}</h3>
        {item.message && <p>{item.message}</p>}
        <div className="pl-notification-row-actions">
          {item.href && <a href={item.href} aria-label={"View details: " + item.title}>
            View details <Icon name="arrow" size={16}/>
          </a>}
          {unread && <button type="button" aria-disabled={busy} aria-label={"Mark as read: " + item.title} onClick={onRead}>
            <Icon name="check" size={16}/>Mark as read
          </button>}
        </div>
      </div>
    </article>
  </li>;
}

export function Notifications({ snapshot }: { snapshot: LedgerSnapshot }) {
  return <NotificationCenter key={snapshot.walletId} snapshot={snapshot}/>;
}

function NotificationCenter({ snapshot }: { snapshot: LedgerSnapshot }) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const status = useRef<HTMLParagraphElement>(null);
  const read = useMemo(() => new Set(snapshot.readNotifications), [snapshot.readNotifications]);
  const feed = useMemo(() => notificationFeed(snapshot), [snapshot]);
  const unread = feed.filter(item => !read.has(item.id));
  const filtered = (unreadOnly ? unread : feed).filter(item => category === "all" || item.category === category);

  async function save(action: () => Promise<void>, opener?: HTMLButtonElement) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      await action();
      if (opener && (document.activeElement === opener || document.activeElement === document.body)) {
        status.current?.focus();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The local change couldn't be saved. Try again.");
    } finally {
      setPending(false);
      lock.current = false;
    }
  }

  const allRead = unread.length === 0;
  return <div className="pl-notifications">
    <section className="pl-notification-summary" aria-label="Notification summary" data-unread={!allRead}>
      <div className="pl-notification-summary-count">
        <span className="pl-notification-summary-icon"><Icon name={allRead ? "check" : "bell"} size={20}/></span>
        <p role="status" tabIndex={-1} ref={status}>
          <strong>{unread.length.toLocaleString("en-IN")}</strong>{" "}
          {unread.length === 1 ? "unread notification" : "unread notifications"}
        </p>
      </div>
      <button type="button" className="pl-notification-mark-all" aria-disabled={pending || allRead}
        onClick={event => {
          if (!allRead) void save(() => readNotifications(snapshot.walletId,unread.map(item => item.id)), event.currentTarget);
        }}>
        <Icon name="check" size={17}/>Mark all as read
      </button>
    </section>
    {error && <p className="fl-error" role="alert">{error}</p>}
    <div className="pl-notification-workspace">
      <section aria-label="Notification history" className="pl-notification-history" aria-busy={pending}>
        <div className="pl-notification-filters">
          <div className="pl-notification-view" role="group" aria-label="Read status">
            <button type="button" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>All notifications</button>
            <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>Unread</button>
          </div>
          <label className="pl-notification-category">Category
            <select value={category} onChange={event => setCategory(event.target.value as CategoryFilter)}>
              <option value="all">All categories</option>
              {Object.entries(categories).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
            </select>
          </label>
        </div>
        {filtered.length ? groupByDate(filtered).map(([day, items]) => <section className="pl-notification-day" key={day}>
          <h2><time dateTime={day}>{dateFormat.format(new Date(day + "T00:00:00+05:30"))}</time></h2>
          <ul className="pl-notification-list">
            {items.map(item => <NotificationRow key={item.id} item={item} unread={!read.has(item.id)} busy={pending}
              onRead={event => void save(() => readNotifications(snapshot.walletId,[item.id]), event.currentTarget)}/>)}
          </ul>
        </section>) : <div className="pl-notification-empty">
          <span className="pl-notification-icon"><Icon name={unreadOnly && allRead ? "check" : "bell"} size={23}/></span>
          <h2>{unreadOnly && allRead ? "You’re caught up" : feed.length ? "No updates match your filters" : "No notifications yet"}</h2>
          <p>{feed.length
            ? unreadOnly && allRead
              ? "New activity will show here when it happens."
              : "Choose another category or view all notifications."
            : "Payments, repayments and reminders will appear here as you use your demo wallet."}</p>
          {(unreadOnly || category !== "all") && feed.length > 0 &&
            <button type="button" className="fl-action fl-action-secondary"
              onClick={() => { setUnreadOnly(false); setCategory("all"); }}>View all notifications</button>}
        </div>}
      </section>
      <aside className="pl-notification-preferences" aria-label="Notification preferences">
        <Icon name="settings" size={20}/>
        <h2>Notification preferences</h2>
        <label>
          <input type="checkbox" checked={snapshot.notificationReminders} aria-disabled={pending}
            aria-describedby="notification-reminder-description"
            onChange={event => {
              const enabled = event.target.checked;
              void save(() => setNotificationReminders(snapshot.walletId,enabled));
            }}/>
          <span>Recurring reminders</span>
        </label>
        <p id="notification-reminder-description">Show due-date reminders in this local inbox. Your schedule and past payment updates stay available.</p>
      </aside>
    </div>
  </div>;
}
