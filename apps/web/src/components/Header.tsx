'use client';

// The top bar: product name, live connection status, who is signed in, and
// the way out.
import Image from 'next/image';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { User } from '@/lib/types';
import type { LiveState } from '@/lib/use-live-reviews';
import styles from './Header.module.css';
import { LiveIndicator } from './LiveIndicator';

export function Header({ user, live }: { user: User; live: LiveState }) {
  const [signingOut, setSigningOut] = useState(false);

  async function signOut(): Promise<void> {
    setSigningOut(true);
    try {
      await api.signOut();
    } finally {
      // Even if the request failed, leaving is the safe outcome: the next
      // page asks the server whether anyone is still signed in.
      window.location.replace('/');
    }
  }

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <svg
            className={styles.mark}
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="6" cy="6" r="2.5" />
            <circle cx="6" cy="18" r="2.5" />
            <circle cx="18" cy="12" r="2.5" />
            <path d="M6 8.5v7M8.4 17l7.2-3.6M8.4 7l7.2 3.6" />
          </svg>
          <span className={styles.brandName}>PR Review Assistant</span>
        </div>
        <div className={styles.actions}>
          <LiveIndicator state={live} />
          <span className={styles.user}>
            <Image
              className={styles.avatar}
              src={user.avatarUrl}
              alt=""
              width={28}
              height={28}
              unoptimized
            />
            {user.login}
          </span>
          <button
            type="button"
            className="btn btn-small"
            disabled={signingOut}
            onClick={() => {
              void signOut();
            }}
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
