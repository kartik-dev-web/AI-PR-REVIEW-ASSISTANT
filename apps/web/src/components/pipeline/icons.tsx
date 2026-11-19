// The small drawings for each station and for the token that travels the
// pipeline. Hand-drawn on a 24-unit grid and sharing one stroke style.
import type { ReactNode } from 'react';
import type { Station } from '@/lib/pipeline';

const SHAPES: Record<Station['key'], ReactNode> = {
  // A pulse: something arrived.
  hook: <path d="M3 12h4l2.5-6 4 12 2.5-6h5" />,
  // Items lined up, waiting.
  queue: (
    <>
      <path d="M5 7h14" />
      <path d="M5 12h14" />
      <path d="M5 17h9" />
    </>
  ),
  // What was added and what was removed.
  diff: (
    <>
      <path d="M7 4v8M3 8h8" />
      <path d="M13 16h8" />
    </>
  ),
  // An eye that is crossed out: secrets are not looked at.
  redact: (
    <>
      <path d="M3 12s3.5-6.5 9-6.5S21 12 21 12s-3.5 6.5-9 6.5S3 12 3 12z" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M4 20 20 4" />
    </>
  ),
  // Sparks: the model thinking.
  model: (
    <>
      <path d="M11 3l2.2 5.8L19 11l-5.8 2.2L11 19l-2.2-5.8L3 11l5.8-2.2z" />
      <path d="M19 3v4M17 5h4" />
    </>
  ),
  // A speech bubble with a tick: the summary is posted.
  comment: (
    <>
      <path d="M4 5h16v11H10l-4 4v-4H4z" />
      <path d="m8.5 10.5 2.2 2.2 4.3-4.4" />
    </>
  ),
};

export function StationIcon({ station }: { station: Station['key'] }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {SHAPES[station]}
    </svg>
  );
}

// A pull request: two commits and the branch that joins them.
export function PullRequestIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="6" cy="5.5" r="2" />
      <circle cx="6" cy="18.5" r="2" />
      <circle cx="18" cy="18.5" r="2" />
      <path d="M6 7.5v9M18 16.5V10a3 3 0 0 0-3-3h-3" />
      <path d="m14.5 3.8-2.5 3.2 2.5 3.2" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  );
}
