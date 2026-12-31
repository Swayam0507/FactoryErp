import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getVerifiedCaller } from '@/lib/auth/device';
import { sendWhatsAppNotification } from '@/lib/whatsapp/sender';
import type { WhatsAppPayload } from '@/types';

export async function POST(request: NextRequest) {
  const caller = await getVerifiedCaller();
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (caller.role !== 'super_admin' && caller.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const payload: WhatsAppPayload = await request.json();
  if (!payload.mobileNumber || !payload.type) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }
  if (!payload.factoryId) {
    return NextResponse.json({ error: 'Missing factoryId' }, { status: 400 });
  }
  if (caller.role !== 'super_admin' && caller.factoryId !== payload.factoryId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // The token is only readable with the service role, never by the browser.
  const admin = createAdminClient();
  const [{ data: settings }, { data: secret }] = await Promise.all([
    admin
      .from('factories')
      .select('whatsapp_phone_id, whatsapp_enabled')
      .eq('id', payload.factoryId)
      .single(),
    admin
      .from('factory_secrets')
      .select('whatsapp_token')
      .eq('factory_id', payload.factoryId)
      .maybeSingle(),
  ]);

  if (!settings?.whatsapp_enabled) {
    return NextResponse.json({ error: 'WhatsApp notifications are disabled' }, { status: 400 });
  }
  if (!secret?.whatsapp_token) {
    return NextResponse.json({ error: 'WhatsApp access token is not set' }, { status: 400 });
  }

  const result = await sendWhatsAppNotification(
    payload,
    settings.whatsapp_phone_id,
    secret.whatsapp_token
  );

  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
