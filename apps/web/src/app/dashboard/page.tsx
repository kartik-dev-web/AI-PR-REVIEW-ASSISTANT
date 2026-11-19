// The dashboard page. Whether anyone is signed in is decided here, on the
// server, so a signed-out visitor is redirected before any dashboard markup is
// sent instead of seeing it flash.
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Dashboard } from '@/components/Dashboard';
import { getCurrentUser } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');

  // useSearchParams, used by the filters, needs a Suspense boundary.
  return (
    <Suspense>
      <Dashboard user={user} />
    </Suspense>
  );
}
