'use client';

// Shown when a page fails to render, most often because the API is not reachable.

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main
      id="main"
      style={{ display: 'grid', minHeight: '100vh', placeItems: 'center', padding: 24 }}
    >
      <div style={{ maxWidth: 440, textAlign: 'center' }}>
        <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
        <p style={{ margin: '8px 0 16px', color: 'var(--text-muted)' }}>
          The dashboard could not reach the server. Check that it is running, then try again.
        </p>
        <button type="button" className="btn btn-primary" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
