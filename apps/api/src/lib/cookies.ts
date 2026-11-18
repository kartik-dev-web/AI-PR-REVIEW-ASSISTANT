// Cookie names and options for login. Both cookies are httpOnly so page
// scripts cannot read them, and SameSite=Lax so other sites cannot make the
// browser send them on state-changing requests.
import type { CookieOptions } from 'express';
import { parseCookie } from 'cookie';
import { env } from '../config/index.js';

export const SESSION_COOKIE = 'sid';
export const STATE_COOKIE = 'oauth_state';

export function readCookie(header: string | undefined, name: string): string | undefined {
  return header ? parseCookie(header)[name] : undefined;
}

// Options for removing a cookie must match the ones used to set it, minus maxAge.
export const baseCookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  // Plain HTTP on localhost would drop a Secure cookie, so only require it
  // where the site is served over HTTPS.
  secure: env.NODE_ENV === 'production',
  path: '/',
};

export function cookieOptions(maxAgeSeconds: number): CookieOptions {
  return { ...baseCookieOptions, maxAge: maxAgeSeconds * 1000 };
}
