import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  MAX_DEVICES,
  OTP_PENDING_COOKIE,
  clearOtpPendingCookie,
  countTrustedDevices,
  deviceNameFromUserAgent,
  hashToken,
  markSessionVerified,
  newDeviceToken,
  readOtpPendingCookie,
  sessionIdFromAccessToken,
  setDeviceCookie,
} from '@/lib/auth/device';

/**
 * Step 2 of login on a new device. Only works after step 1 (correct
 * password) on this same browser. Registers the device and verifies the session.
 */
export async function POST(request: NextRequest) {
  const pending = readOtpPendingCookie(request.cookies.get(OTP_PENDING_COOKIE)?.value);
  if (!pending) {
    return NextResponse.json({ error: 'OTP expired. Please sign in again.' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const otp = typeof body?.otp === 'string' ? body.otp.trim() : '';
  if (!/^\d{6,10}$/.test(otp)) {
    return NextResponse.json({ error: 'Enter the code from your email' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email: pending.email, token: otp, type: 'email' });
  if (error || !data.session || !data.user) {
    return NextResponse.json({ error: 'Invalid or expired code' }, { status: 401 });
  }
  if (data.user.id !== pending.uid) {
    await supabase.auth.signOut({ scope: 'local' });
    return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  }

  const admin = createAdminClient();
  try {
    if ((await countTrustedDevices(admin, pending.uid)) >= MAX_DEVICES) {
      await supabase.auth.signOut({ scope: 'local' });
      return NextResponse.json(
        { error: 'Device limit reached. Please ask a Super Admin to reset your devices.' },
        { status: 403 }
      );
    }

    const sessionId = sessionIdFromAccessToken(data.session.access_token);
    if (!sessionId) throw new Error('Could not read session');

    const token = newDeviceToken();
    const { data: device, error: insertErr } = await admin
      .from('trusted_devices')
      .insert({
        user_id: pending.uid,
        token_hash: hashToken(token),
        device_name: deviceNameFromUserAgent(request.headers.get('user-agent')),
      })
      .select('id')
      .single();
    if (insertErr || !device) throw new Error(insertErr?.message || 'Could not save device');

    await markSessionVerified(admin, sessionId, pending.uid, device.id);

    const res = NextResponse.json({ status: 'ok' });
    setDeviceCookie(res, token);
    clearOtpPendingCookie(res);
    return res;
  } catch (err) {
    await supabase.auth.signOut({ scope: 'local' });
    console.error('Verify OTP error:', err);
    return NextResponse.json({ error: 'Could not register this device. Please try again.' }, { status: 500 });
  }
}
