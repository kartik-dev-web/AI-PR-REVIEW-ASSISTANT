'use client';

// "3 minutes ago", kept current, with the exact time on hover.
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { useNow } from '@/lib/use-clock';

export function TimeAgo({ iso }: { iso: string }) {
  const now = useNow();
  return (
    <time dateTime={iso} title={formatDateTime(iso)}>
      {formatRelativeTime(iso, now)}
    </time>
  );
}
