'use client';

import { useEffect, useState } from 'react';
import { CircleCheck, CircleHelp, Clock3, Laptop, RefreshCw, Smartphone } from 'lucide-react';
import UtilityFrame from '@/platform/UtilityFrame';
import './install.css';

const offlineStates = {
  checking: { message: 'Checking offline availability…', icon: Clock3 },
  unavailable: { message: 'Offline installation is unavailable in this browser.', icon: CircleHelp },
  preparing: { message: 'Preparing this device for offline use.', icon: Clock3 },
  ready: { message: 'Available offline on this browser.', icon: CircleCheck },
  update: { message: 'Update ready. Close all Foldlane windows after completing your review, then reopen.', icon: RefreshCw },
  failed: { message: 'Offline preparation failed. Reconnect and reload to retry.', icon: CircleHelp },
} as const;

export default function InstallPage() {
  const [status, setStatus] = useState<keyof typeof offlineStates>('checking');
  const { message, icon: OfflineIcon } = offlineStates[status];
  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      const task = setTimeout(() => setStatus('unavailable'), 0);
      return () => clearTimeout(task);
    }
    let active = true;
    let registration: ServiceWorkerRegistration | undefined;
    const refresh = () => {
      if (!active) return;
      setStatus(registration?.waiting ? 'update' : navigator.serviceWorker.controller ? 'ready' : 'preparing');
    };
    const trackInstall = () => {
      const worker = registration?.installing;
      worker?.addEventListener('statechange', refresh);
      refresh();
    };
    const failed = () => { if (active) setStatus('failed'); };
    navigator.serviceWorker.addEventListener('controllerchange', refresh);
    window.addEventListener('foldlane-offline-error', failed);
    navigator.serviceWorker.register('/sw.js').then(result => {
      if (!active) return;
      registration = result;
      result.addEventListener('updatefound', trackInstall);
      trackInstall();
    }).catch(failed);
    return () => {
      active = false;
      registration?.removeEventListener('updatefound', trackInstall);
      navigator.serviceWorker.removeEventListener('controllerchange', refresh);
      window.removeEventListener('foldlane-offline-error', failed);
    };
  }, []);
  return <UtilityFrame>
    <div className="fl-utility-heading">
      <h1>Install Foldlane</h1>
      <p>Open your demo wallet from an app icon.</p>
    </div>
    <div className="fl-install-workspace">
      <div className="fl-install-ticket">
        <section className="fl-install-state" aria-labelledby="offline-status">
          <OfflineIcon aria-hidden="true" size={24}/>
          <div><h2 id="offline-status">Offline status</h2><p role="status">{message}</p></div>
        </section>
        <section className="fl-install-local" aria-labelledby="install-local">
          <h2 id="install-local">Your local demo</h2>
          <p>Open Foldlane from its icon and check this page before disconnecting. Wallet records and preferences stay in this installation. Clearing its site data removes them.</p>
        </section>
      </div>
      <div className="fl-install-instructions">
        <section aria-labelledby="install-ios">
          <Smartphone aria-hidden="true" size={22}/>
          <div><h2 id="install-ios">iPhone or iPad</h2><ol>
            <li>Open this page in Safari.</li>
            <li>Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</li>
            <li>Enable <strong>Open as Web App</strong> if offered, then tap <strong>Add</strong>.</li>
          </ol></div>
        </section>
        <section aria-labelledby="install-other">
          <Laptop aria-hidden="true" size={22}/>
          <div><h2 id="install-other">Android or desktop</h2><ol>
            <li>Open the menu in a supported browser.</li>
            <li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. On desktop, look for the install icon in the address bar.</li>
          </ol></div>
        </section>
      </div>
    </div>
  </UtilityFrame>;
}
