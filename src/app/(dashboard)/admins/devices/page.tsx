'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { Loader2, MonitorSmartphone, Trash2, ShieldAlert } from 'lucide-react';

interface Admin {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface Device {
  id: string;
  name: string;
  timestamp: string | null;
  lastUsed?: string | null;
}

export default function DeviceManagementPage() {
  const supabase = createClient();
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [devicesMap, setDevicesMap] = useState<Record<string, Device[]>>({});
  const [loading, setLoading] = useState(true);
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch admin details
      const { data: adminsData, error: adminsError } = await supabase
        .from('admins')
        .select('*')
        .order('name');
      
      if (adminsError) throw adminsError;
      setAdmins(adminsData || []);

      // Fetch device map from API
      const res = await fetch('/api/admins/devices');
      if (!res.ok) {
        throw new Error('Failed to fetch devices');
      }
      const { devices } = await res.json();
      setDevicesMap(devices);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async (userId: string, deviceId: string) => {
    if (!confirm('Are you sure you want to revoke access for this device?')) return;
    
    setRevoking(deviceId);
    try {
      const res = await fetch(`/api/admins/devices?userId=${userId}&deviceId=${deviceId}`, {
        method: 'DELETE'
      });
      
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to revoke device');
      }

      toast.success('Device access revoked successfully');
      // Update local state
      setDevicesMap(prev => ({
        ...prev,
        [userId]: prev[userId].filter(d => d.id !== deviceId)
      }));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setRevoking(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <MonitorSmartphone className="w-6 h-6 text-indigo-400" />
            Device Management
          </h1>
          <p className="text-zinc-400 text-sm mt-1">
            Manage authorized devices for all admins
          </p>
        </div>
      </div>

      <div className="grid gap-6">
        {admins.map(admin => {
          const userDevices = devicesMap[admin.id] || [];
          
          return (
            <div key={admin.id} className="bg-zinc-900 border border-white/10 rounded-2xl overflow-hidden">
              <div className="p-4 bg-zinc-800/50 border-b border-white/10 flex justify-between items-center">
                <div>
                  <h3 className="font-semibold text-white">{admin.name}</h3>
                  <p className="text-sm text-zinc-400">{admin.email} • <span className="uppercase text-xs tracking-wider">{admin.role.replace('_', ' ')}</span></p>
                </div>
                <div className="px-3 py-1 bg-zinc-950 rounded-full text-xs font-medium border border-white/5">
                  {userDevices.length} / 2 Devices
                </div>
              </div>
              
              <div className="p-4">
                {userDevices.length === 0 ? (
                  <div className="text-center py-6 text-zinc-500 text-sm flex flex-col items-center gap-2">
                    <ShieldAlert className="w-8 h-8 opacity-50" />
                    No devices authorized yet
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {userDevices.map(device => (
                      <li key={device.id} className="flex items-center justify-between p-3 rounded-xl bg-zinc-950/50 border border-white/5">
                        <div>
                          <p className="text-sm font-medium text-zinc-200">{device.name}</p>
                          <p className="text-xs text-zinc-500 mt-1">
                            Authorized: {device.timestamp ? new Date(device.timestamp).toLocaleString() : 'Unknown'}
                          </p>
                          {device.lastUsed && (
                            <p className="text-xs text-zinc-500 mt-0.5">
                              Last used: {new Date(device.lastUsed).toLocaleString()}
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() => handleRevoke(admin.id, device.id)}
                          disabled={revoking === device.id}
                          className="p-2 text-red-400 hover:text-red-300 hover:bg-red-400/10 rounded-lg transition-colors disabled:opacity-50"
                          title="Revoke Device"
                        >
                          {revoking === device.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
