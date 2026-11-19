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
import { PullRequestIcon } from './pipeline/icons';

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
          <span className={styles.seal} aria-hidden="true">
            <PullRequestIcon />
          </span>
          <span className={styles.brandName}>
            PR Review <em>Assistant</em>
          </span>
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
