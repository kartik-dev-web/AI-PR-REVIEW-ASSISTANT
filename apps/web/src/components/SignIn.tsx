// What a visitor sees before signing in: what the service does, shown as the
// same pipeline the dashboard draws, and the way in.
import { cssVars } from '@/lib/css';
import { STATIONS } from '@/lib/pipeline';
import { PullRequestIcon } from './pipeline/icons';
import { PipelineTrack } from './pipeline/PipelineTrack';
import styles from './SignIn.module.css';

// Every station waits; in the demo the stylesheet carries a request through them.
const WAITING = STATIONS.map(() => 'pending' as const);

const POINTS = [
  'Finds bugs, security problems and risky changes, with comments on the exact lines.',
  'Hides secrets before any code is analysed, and warns you if one was committed.',
  'Keeps a single summary comment on each pull request instead of adding noise.',
];

export function SignIn({ denied }: { denied: boolean }) {
  return (
    <main id="main" className={styles.page}>
      <div className={styles.sun} aria-hidden="true" />

      <div className={styles.stage}>
        <p className={`${styles.brand} reveal`} style={cssVars({ '--i': 0 })}>
          <span className={styles.seal} aria-hidden="true">
            <PullRequestIcon />
          </span>
          AI PR Review Assistant
        </p>

        <section className={styles.hero}>
          <h1 className={`${styles.title} reveal`} style={cssVars({ '--i': 1 })}>
            A second pair of eyes on every <em>pull request</em>
          </h1>
          <p className={`${styles.lead} reveal`} style={cssVars({ '--i': 2 })}>
            Open or update a pull request and the app takes it from the webhook to the queue, reads
            the diff, hides any secrets, asks a language model what looks risky, and leaves one
            summary comment. The dashboard shows each step as it happens.
          </p>

          {denied && (
            <p className={styles.notice} role="alert">
              Sign-in was cancelled. You can try again whenever you like.
            </p>
          )}

          <div className={`${styles.actions} reveal`} style={cssVars({ '--i': 3 })}>
            <a className={`btn btn-primary ${styles.cta}`} href="/api/auth/github/login">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.38 7.86 10.9.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
              </svg>
              Sign in with GitHub
            </a>
            <p className={styles.fine}>
              You will see the repositories where the GitHub App is installed and that you can
              access.
            </p>
          </div>
        </section>

        {/* Decoration only: the lead above already says what the steps are. */}
        <div className={`${styles.demo} reveal`} style={cssVars({ '--i': 4 })} aria-hidden="true">
          <p className={styles.demoLabel}>The journey of one pull request</p>
          <PipelineTrack demo states={WAITING} position={null} />
        </div>

        <ol className={styles.points}>
          {POINTS.map((text, index) => (
            <li key={text} className="reveal" style={cssVars({ '--i': 5 + index })}>
              <span className={styles.number}>{String(index + 1).padStart(2, '0')}</span>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
