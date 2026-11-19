// What a visitor sees before signing in.
import styles from './SignIn.module.css';

export function SignIn({ denied }: { denied: boolean }) {
  return (
    <main id="main" className={styles.page}>
      <section className={styles.card}>
        <svg
          className={styles.mark}
          width="40"
          height="40"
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
        <h1 className={styles.title}>AI PR Review Assistant</h1>
        <p className={styles.lead}>
          Every pull request gets a careful review as soon as it is opened or updated, and the
          results appear in one live dashboard.
        </p>
        <ul className={styles.points}>
          <li>
            Finds bugs, security problems and risky changes, with comments on the exact lines.
          </li>
          <li>Hides secrets before any code is analysed, and warns you if one was committed.</li>
          <li>Keeps a single summary comment on each pull request instead of adding noise.</li>
        </ul>

        {denied && (
          <p className={styles.notice} role="alert">
            Sign-in was cancelled. You can try again whenever you like.
          </p>
        )}

        <a className={`btn btn-primary ${styles.cta}`} href="/api/auth/github/login">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.38 7.86 10.9.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
          </svg>
          Sign in with GitHub
        </a>
        <p className={styles.fine}>
          You will see the repositories where the GitHub App is installed and that you can access.
        </p>
      </section>
    </main>
  );
}
