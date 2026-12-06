'use client';

import { useEffect } from 'react';

export default function WorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => {
        window.dispatchEvent(new Event('foldlane-offline-error'));
      });
    }
  }, []);
  return null;
}
