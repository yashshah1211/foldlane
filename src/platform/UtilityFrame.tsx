'use client';
import { useSyncExternalStore, type ReactNode } from 'react';
import { readAppearance, subscribeAppearance, systemAppearance } from "./appearance";
import Link from 'next/link';
import { Wordmark } from '../ui/brand';
import { Icon } from '../ui/icons';
import './paper-utility.css';

export default function UtilityFrame({children}:{children:ReactNode}){
  const theme=useSyncExternalStore(subscribeAppearance,readAppearance,systemAppearance);
  return <div className="fl-utility" data-theme={theme}>
    <header className="fl-utility-header">
      <Link prefetch={false} href="/" aria-label="Foldlane home">
        <Icon name="back" size={17}/><Wordmark/>
      </Link>
      <span>Local demo</span>
    </header>
    <main className="qr-page">{children}</main>
  </div>;
}
