import { NextResponse } from 'next/server';
import { createClient as createServerClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: caller } = await supabase.from('admins').select('role').eq('id', user.id).single();
  if (!caller || caller.role !== 'super_admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const adminClient = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data: { users }, error } = await adminClient.auth.admin.listUsers();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const deviceMap: Record<string, any[]> = {};
  users.forEach(u => {
    const info = u.user_metadata?.device_info || [];
    const oldIds = u.user_metadata?.device_ids || [];
    
    if (info.length > 0) {
      deviceMap[u.id] = info;
    } else if (oldIds.length > 0) {
      deviceMap[u.id] = oldIds.map((id: string) => ({ id, name: 'Unknown Device', timestamp: null }));
    } else {
      deviceMap[u.id] = [];
    }
  });

  return NextResponse.json({ devices: deviceMap });
}

export async function DELETE(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: caller } = await supabase.from('admins').select('role').eq('id', user.id).single();
  if (!caller || caller.role !== 'super_admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const targetUserId = searchParams.get('userId');
  const deviceId = searchParams.get('deviceId');

  if (!targetUserId || !deviceId) {
    return NextResponse.json({ error: 'Missing userId or deviceId' }, { status: 400 });
  }

  const adminClient = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data: { user: targetUser }, error: userError } = await adminClient.auth.admin.getUserById(targetUserId);
  if (userError || !targetUser) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  // Remove deviceId from both device_ids and device_info
  const oldIds: string[] = targetUser.user_metadata?.device_ids || [];
  const info: any[] = targetUser.user_metadata?.device_info || [];

  const newIds = oldIds.filter(id => id !== deviceId);
  const newInfo = info.filter(d => d.id !== deviceId);

  const { error: updateError } = await adminClient.auth.admin.updateUserById(targetUserId, {
    user_metadata: {
      ...targetUser.user_metadata,
      device_ids: newIds,
      device_info: newInfo
    }
  });

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
