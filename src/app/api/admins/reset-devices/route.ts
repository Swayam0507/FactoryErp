import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getVerifiedCaller } from '@/lib/auth/device';

export async function POST(request: NextRequest) {
  // Verify caller is super_admin on a verified device
  const caller = await getVerifiedCaller();
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (caller.role !== 'super_admin') {
    return NextResponse.json({ error: 'Forbidden — Super Admin only' }, { status: 403 });
  }

  const { userId } = await request.json();
  if (!userId) {
    return NextResponse.json({ error: 'Missing userId' }, { status: 400 });
  }

  // Deleting the devices also ends all their verified sessions (FK cascade).
  const admin = createAdminClient();
  const { error } = await admin.from('trusted_devices').delete().eq('user_id', userId);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
