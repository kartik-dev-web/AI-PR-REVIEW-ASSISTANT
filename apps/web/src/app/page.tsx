// The entry page: signed-in visitors go straight to the dashboard, everyone
// else is asked to sign in.
import { redirect } from 'next/navigation';
import { SignIn } from '@/components/SignIn';
import { getCurrentUser } from '@/lib/server-api';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ login?: string }>;
}) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  if (user) redirect('/dashboard');

  return <SignIn denied={params.login === 'denied'} />;
}
