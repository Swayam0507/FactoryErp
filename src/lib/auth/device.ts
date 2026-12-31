import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { UAParser } from 'ua-parser-js';
import type { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { UserRole } from '@/types';

// ------------------------------------------------------------
// Server-side device lock
//
// A trusted device holds a random secret in an httpOnly cookie that
// JavaScript cannot read. Only its SHA-256 hash is stored in
// public.trusted_devices. After a login passes the device / OTP check,
// the Supabase session id is written to public.verified_sessions, and
// every RLS policy requires that row (see get_my_role()). A session made
// any other way — e.g. by calling Supabase directly from DevTools — can
// read nothing.
// ------------------------------------------------------------

export const MAX_DEVICES = 2;
export const DEVICE_COOKIE = 'erp_device';
export const OTP_PENDING_COOKIE = 'erp_otp_pending';

const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 400; // browsers cap at 400 days
const OTP_PENDING_MAX_AGE = 60 * 10; // 10 minutes

const secureCookie = process.env.NODE_ENV === 'production';

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newDeviceToken(): string {
  return randomBytes(32).toString('base64url');
}

export function setDeviceCookie(res: NextResponse, token: string) {
  res.cookies.set(DEVICE_COOKIE, token, {
    httpOnly: true,
    secure: secureCookie,
    sameSite: 'lax',
    path: '/',
    maxAge: DEVICE_COOKIE_MAX_AGE,
  });
}

export function deviceNameFromUserAgent(ua: string | null): string {
  const result = new UAParser(ua || '').getResult();
  const browser = result.browser.name || 'Unknown browser';
  const os = result.os.name || 'Unknown OS';
  return `${browser} on ${os}`;
}

/** Reads the "session_id" claim from a Supabase access token. */
export function sessionIdFromAccessToken(accessToken: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString('utf8'));
    return typeof payload.session_id === 'string' ? payload.session_id : null;
  } catch {
    return null;
  }
}

// ---- Signed "password was correct, waiting for OTP" cookie ----

function signingKey(): string {
  return process.env.AUTH_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY!;
}

interface OtpPending {
  uid: string;
  email: string;
  exp: number;
}

export function setOtpPendingCookie(res: NextResponse, uid: string, email: string) {
  const body = Buffer.from(
    JSON.stringify({ uid, email, exp: Date.now() + OTP_PENDING_MAX_AGE * 1000 } satisfies OtpPending)
  ).toString('base64url');
  const sig = createHmac('sha256', signingKey()).update(body).digest('base64url');
  res.cookies.set(OTP_PENDING_COOKIE, `${body}.${sig}`, {
    httpOnly: true,
    secure: secureCookie,
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: OTP_PENDING_MAX_AGE,
  });
}

export function clearOtpPendingCookie(res: NextResponse) {
  res.cookies.set(OTP_PENDING_COOKIE, '', { path: '/api/auth', maxAge: 0 });
}

export function readOtpPendingCookie(value: string | undefined): OtpPending | null {
  if (!value) return null;
  const [body, sig] = value.split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', signingKey()).update(body).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as OtpPending;
    if (!data.uid || !data.email || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

// ---- Database helpers (service role) ----

export async function findTrustedDevice(
  admin: SupabaseClient,
  userId: string,
  deviceToken: string | undefined
): Promise<{ id: string } | null> {
  if (!deviceToken) return null;
  const { data } = await admin
    .from('trusted_devices')
    .select('id')
    .eq('user_id', userId)
    .eq('token_hash', hashToken(deviceToken))
    .maybeSingle();
  return data;
}

export async function countTrustedDevices(admin: SupabaseClient, userId: string): Promise<number> {
  const { count } = await admin
    .from('trusted_devices')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  return count ?? 0;
}

export async function markSessionVerified(
  admin: SupabaseClient,
  sessionId: string,
  userId: string,
  deviceId: string
) {
  const now = new Date().toISOString();
  const { error } = await admin.from('verified_sessions').upsert({
    session_id: sessionId,
    user_id: userId,
    device_id: deviceId,
    verified_at: now,
    last_seen_at: now,
  });
  if (error) throw new Error(error.message);
  await admin.from('trusted_devices').update({ last_used_at: now }).eq('id', deviceId);
}

// ---- Caller check for API routes ----

export interface VerifiedCaller {
  userId: string;
  role: UserRole;
  factoryId: string | null;
}

/**
 * Returns the logged-in admin only if their session passed the device
 * check. Use this in every API route instead of trusting getUser() alone.
 */
export async function getVerifiedCaller(): Promise<VerifiedCaller | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: { session } } = await supabase.auth.getSession();
  const sessionId = session ? sessionIdFromAccessToken(session.access_token) : null;
  if (!sessionId) return null;

  const admin = createAdminClient();
  const { data: verified } = await admin
    .from('verified_sessions')
    .select('session_id')
    .eq('session_id', sessionId)
    .eq('user_id', user.id)
    .maybeSingle();
  if (!verified) return null;

  const { data: row } = await admin
    .from('admins')
    .select('role, factory_id')
    .eq('id', user.id)
    .maybeSingle();
  if (!row) return null;

  return { userId: user.id, role: row.role as UserRole, factoryId: row.factory_id };
}
