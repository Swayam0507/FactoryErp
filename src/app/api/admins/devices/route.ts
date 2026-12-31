import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getVerifiedCaller } from '@/lib/auth/device';

interface DeviceRow {
  id: string;
  user_id: string;
  device_name: string;
  created_at: string;
  last_used_at: string;
}

async function requireSuperAdmin() {
  const caller = await getVerifiedCaller();
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (caller.role !== 'super_admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return null;
}

export async function GET() {
  const denied = await requireSuperAdmin();
  if (denied) return denied;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('trusted_devices')
    .select('id, user_id, device_name, created_at, last_used_at')
    .order('created_at', { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const deviceMap: Record<string, { id: string; name: string; timestamp: string; lastUsed: string }[]> = {};
  (data as DeviceRow[]).forEach((d) => {
    (deviceMap[d.user_id] ||= []).push({
      id: d.id,
      name: d.device_name,
      timestamp: d.created_at,
      lastUsed: d.last_used_at,
    });
  });

  return NextResponse.json({ devices: deviceMap });
}

export async function DELETE(req: Request) {
  const denied = await requireSuperAdmin();
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const targetUserId = searchParams.get('userId');
  const deviceId = searchParams.get('deviceId');
  if (!targetUserId || !deviceId) {
    return NextResponse.json({ error: 'Missing userId or deviceId' }, { status: 400 });
  }

  // Removing the device also ends every session verified on it (FK cascade).
  const admin = createAdminClient();
  const { error } = await admin
    .from('trusted_devices')
    .delete()
    .eq('id', deviceId)
    .eq('user_id', targetUserId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}
