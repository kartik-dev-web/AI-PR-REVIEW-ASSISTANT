// Server-side calls to the API, used by pages to decide what to show before
// anything reaches the browser (for example, whether anyone is signed in).
import { cookies } from 'next/headers';
import type { User } from './types';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

// The signed-in user, or null when there is no valid session.
export async function getCurrentUser(): Promise<User | null> {
  const cookie = (await cookies()).toString();
  if (!cookie) return null;

  const response = await fetch(`${API_URL}/me`, { headers: { cookie }, cache: 'no-store' });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`The API answered ${response.status}`);
  return (await response.json()) as User;
}
