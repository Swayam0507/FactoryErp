import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  DEVICE_COOKIE,
  findTrustedDevice,
  markSessionVerified,
  sessionIdFromAccessToken,
} from '@/lib/auth/device';

/**
 * Checks that the current login session passed the device check.
 * If it did not, but this browser is a trusted device (e.g. after a
 * passkey login), it is verified now. Otherwise the session is ended.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ verified: false }, { status: 401 });

  const { data: { session } } = await supabase.auth.getSession();
  const sessionId = session ? sessionIdFromAccessToken(session.access_token) : null;
  if (!sessionId) return NextResponse.json({ verified: false }, { status: 401 });

  const admin = createAdminClient();
  const { data: existing, error } = await admin
    .from('verified_sessions')
    .select('session_id')
    .eq('session_id', sessionId)
    .eq('user_id', user.id)
    .maybeSingle();

  // Server/database problem: don't log the user out for it.
  if (error) {
    console.error('Session check error:', error.message);
    return NextResponse.json({ verified: null, error: 'Session check failed' }, { status: 500 });
  }

  if (existing) {
    await admin
      .from('verified_sessions')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('session_id', sessionId);
    return NextResponse.json({ verified: true });
  }

  const device = await findTrustedDevice(admin, user.id, request.cookies.get(DEVICE_COOKIE)?.value);
  if (device) {
    await markSessionVerified(admin, sessionId, user.id, device.id);
    return NextResponse.json({ verified: true });
  }

  await supabase.auth.signOut({ scope: 'local' });
  return NextResponse.json(
    { verified: false, error: 'This device is not registered. Please sign in with your password and email OTP.' },
    { status: 403 }
  );
}
