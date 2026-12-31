import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getVerifiedCaller, type VerifiedCaller } from '@/lib/auth/device';

// Same rule as the factories UPDATE policy: super_admin, or admin of that factory.
function canManage(caller: VerifiedCaller, factoryId: string) {
  return caller.role === 'super_admin' || (caller.role === 'admin' && caller.factoryId === factoryId);
}

/** Tells the settings page whether a token is saved. Never returns the token. */
export async function GET(request: NextRequest) {
  const caller = await getVerifiedCaller();
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const factoryId = request.nextUrl.searchParams.get('factoryId');
  if (!factoryId) return NextResponse.json({ error: 'Missing factoryId' }, { status: 400 });
  if (!canManage(caller, factoryId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const admin = createAdminClient();
  const { data } = await admin
    .from('factory_secrets')
    .select('whatsapp_token')
    .eq('factory_id', factoryId)
    .maybeSingle();

  return NextResponse.json({ isSet: Boolean(data?.whatsapp_token) });
}

/** Saves (or clears, with an empty string) the factory's WhatsApp token. */
export async function PUT(request: NextRequest) {
  const caller = await getVerifiedCaller();
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const factoryId = typeof body?.factoryId === 'string' ? body.factoryId : '';
  const token = typeof body?.token === 'string' ? body.token.trim() : null;
  if (!factoryId || token === null) {
    return NextResponse.json({ error: 'Missing factoryId or token' }, { status: 400 });
  }
  if (!canManage(caller, factoryId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const admin = createAdminClient();
  const { error } = await admin.from('factory_secrets').upsert({
    factory_id: factoryId,
    whatsapp_token: token,
    updated_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ success: true, isSet: token.length > 0 });
}
