'use client';

// Shown when a page fails to render, most often because the API is not reachable.
import styles from './error.module.css';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main" className={styles.page}>
      <div className={styles.box}>
        <p className={styles.kicker}>Connection lost</p>
        <h1 className={styles.title}>
          Something <em>went wrong</em>
        </h1>
        <p className={styles.text}>
          The dashboard could not reach the server. Check that it is running, then try again.
        </p>
        <button type="button" className="btn btn-primary" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
