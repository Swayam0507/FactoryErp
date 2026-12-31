import { NextRequest, NextResponse } from 'next/server';
import { createClient as createStatelessClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  DEVICE_COOKIE,
  MAX_DEVICES,
  countTrustedDevices,
  findTrustedDevice,
  markSessionVerified,
  sessionIdFromAccessToken,
  setOtpPendingCookie,
} from '@/lib/auth/device';

/**
 * Step 1 of login. Checks the password on the server.
 * - Trusted device (valid httpOnly device cookie): session is created and verified.
 * - New device: no session is kept; an email OTP is sent instead.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password) {
    return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.session || !data.user) {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
  }

  const userId = data.user.id;
  const admin = createAdminClient();

  try {
    const device = await findTrustedDevice(admin, userId, request.cookies.get(DEVICE_COOKIE)?.value);
    if (device) {
      const sessionId = sessionIdFromAccessToken(data.session.access_token);
      if (!sessionId) throw new Error('Could not read session');
      await markSessionVerified(admin, sessionId, userId, device.id);
      return NextResponse.json({ status: 'ok' });
    }

    // New device — do not keep the password session.
    await supabase.auth.signOut({ scope: 'local' });

    if ((await countTrustedDevices(admin, userId)) >= MAX_DEVICES) {
      return NextResponse.json(
        { error: 'Device limit reached. Please ask a Super Admin to reset your devices.' },
        { status: 403 }
      );
    }

    const anon = createStatelessClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
    );
    const { error: otpError } = await anon.auth.signInWithOtp({
      email: data.user.email ?? email,
      options: { shouldCreateUser: false },
    });
    if (otpError) {
      return NextResponse.json({ error: 'Failed to send OTP: ' + otpError.message }, { status: 400 });
    }

    const res = NextResponse.json({ status: 'otp_required' });
    setOtpPendingCookie(res, userId, data.user.email ?? email);
    return res;
  } catch (err) {
    await supabase.auth.signOut({ scope: 'local' });
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Login failed. Please try again.' }, { status: 500 });
  }
}
