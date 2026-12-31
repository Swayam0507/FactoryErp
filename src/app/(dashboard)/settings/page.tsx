'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useActiveFactory } from '@/hooks/useActiveFactory';
import { toast } from 'sonner';
import { Save, Loader2, Upload, Factory as FactoryIcon, MessageSquare, Shield, Plus, ArrowLeft, Fingerprint } from 'lucide-react';
import type { Factory } from '@/types';

export default function SettingsPage() {
  const supabase = createClient();
  const { isSuperAdmin, canWrite } = useAuth();
  const { factories, activeFactory, refreshFactories, loading: contextLoading } = useActiveFactory();

  const [selectedFactory, setSelectedFactory] = useState<Factory | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [tab, setTab] = useState<'factory' | 'whatsapp' | 'security'>('factory');
  const [saving, setSaving] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create form states
  const [newName, setNewName] = useState('');
  const [newAddress, setNewAddress] = useState('');

  // WhatsApp token: write-only. The browser only learns whether one is saved.
  const [tokenInput, setTokenInput] = useState('');
  const [tokenIsSet, setTokenIsSet] = useState(false);

  // Mode: if super admin, we show the list. If not super admin, we lock to the active factory.
  const [viewMode, setViewMode] = useState<'list' | 'edit'>('list');

  useEffect(() => {
    if (!isSuperAdmin && activeFactory) {
      setSelectedFactory(activeFactory);
      setLogoPreview(activeFactory.logo_url || null);
      setViewMode('edit');
    }
  }, [activeFactory, isSuperAdmin]);

  const selectedFactoryId = selectedFactory?.id;
  useEffect(() => {
    if (!selectedFactoryId || !canWrite) return;
    let cancelled = false;
    fetch(`/api/settings/whatsapp-token?factoryId=${encodeURIComponent(selectedFactoryId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && d) setTokenIsSet(Boolean(d.isSet)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [selectedFactoryId, canWrite]);

  const handleSelectFactoryForEdit = (f: Factory) => {
    setTokenInput('');
    setTokenIsSet(false);
    setSelectedFactory(f);
    setLogoPreview(f.logo_url || null);
    setLogoFile(null);
    setViewMode('edit');
  };

  const handleBackToList = () => {
    if (isSuperAdmin) {
      setSelectedFactory(null);
      setLogoPreview(null);
      setLogoFile(null);
      setViewMode('list');
    }
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  };

  const handleSave = async () => {
    if (!selectedFactory) return;
    if (!canWrite) { toast.error('You do not have permission to modify settings'); return; }
    setSaving(true);

    let logoUrl = selectedFactory.logo_url;

    // Upload logo if changed
    if (logoFile) {
      const ext = logoFile.name.split('.').pop();
      const path = `logos/${selectedFactory.id}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('factory-assets')
        .upload(path, logoFile, { upsert: true });

      if (uploadErr) {
        toast.error('Logo upload failed: ' + uploadErr.message);
      } else {
        const { data: { publicUrl } } = supabase.storage.from('factory-assets').getPublicUrl(path);
        logoUrl = publicUrl;
      }
    }

    const { error } = await supabase
      .from('factories')
      .update({
        factory_name: selectedFactory.factory_name,
        factory_address: selectedFactory.factory_address,
        logo_url: logoUrl,
        whatsapp_phone_id: selectedFactory.whatsapp_phone_id,
        whatsapp_enabled: selectedFactory.whatsapp_enabled,
        updated_at: new Date().toISOString(),
      })
      .eq('id', selectedFactory.id);

    // Save a new WhatsApp token through the server (never stored in the browser).
    let tokenError: string | null = null;
    if (!error && tokenInput.trim()) {
      const res = await fetch('/api/settings/whatsapp-token', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ factoryId: selectedFactory.id, token: tokenInput.trim() }),
      });
      if (res.ok) {
        setTokenIsSet(true);
        setTokenInput('');
      } else {
        tokenError = (await res.json().catch(() => null))?.error || 'Could not save WhatsApp token';
      }
    }

    if (error || tokenError) {
      toast.error(error?.message || tokenError);
    } else {
      toast.success('Settings saved!');
      setSelectedFactory((prev) => prev ? { ...prev, logo_url: logoUrl } : prev);
      await refreshFactories();
    }
    setSaving(false);
  };

  const [enrolling, setEnrolling] = useState(false);

  const handleEnrollPasskey = async () => {
    setEnrolling(true);
    try {
      const { error } = await supabase.auth.registerPasskey();
      if (error) throw error;
      toast.success('Biometric Passkey registered successfully!');
    } catch (err: any) {
      toast.error(err.message || 'Failed to register passkey');
    } finally {
      setEnrolling(false);
    }
  };

  const handleCreateFactory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName) { toast.error('Factory name is required'); return; }
    setSaving(true);

    try {
      const { error } = await supabase
        .from('factories')
        .insert({
          factory_name: newName,
          factory_address: newAddress,
        });

      if (error) {
        toast.error(error.message);
      } else {
        toast.success(`Factory "${newName}" created successfully!`);
        setShowCreateForm(false);
        setNewName('');
        setNewAddress('');
        await refreshFactories();
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (contextLoading) {
    return (
      <div className="max-w-2xl mx-auto space-y-4">
        {[...Array(4)].map((_, i) => <div key={i} className="h-16 rounded-xl skeleton-shimmer" />)}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* View Mode: List of Factories (Super Admin only) */}
      {isSuperAdmin && viewMode === 'list' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Factories</h1>
              <p className="text-slate-500 text-sm mt-0.5">Manage multiple factory profiles and settings</p>
            </div>
            <button
              onClick={() => setShowCreateForm(true)}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Factory
            </button>
          </div>

          {/* Grid list of factories */}
          <div className="grid grid-cols-1 gap-4">
            {factories.map((f) => (
              <div
                key={f.id}
                onClick={() => handleSelectFactoryForEdit(f)}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between hover:border-indigo-400 dark:hover:border-indigo-800 transition cursor-pointer group shadow-sm"
              >
                <div className="flex items-center gap-4">
                  {f.logo_url ? (
                    <img src={f.logo_url} alt={f.factory_name} className="w-12 h-12 object-contain rounded-lg border border-slate-100 bg-slate-50 p-1 shrink-0" />
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold shrink-0">
                      {f.factory_name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h3 className="font-semibold text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition">
                      {f.factory_name}
                    </h3>
                    <p className="text-xs text-slate-400 dark:text-slate-500 line-clamp-1 mt-0.5">
                      {f.factory_address || 'No address set'}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-semibold text-indigo-500 group-hover:translate-x-0.5 transition-transform">
                  Configure &rarr;
                </span>
              </div>
            ))}
          </div>

          {/* Create Factory Modal */}
          {showCreateForm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowCreateForm(false)} />
              <div className="relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md animate-in fade-in slide-in-from-bottom-4 duration-200">
                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">Add New Factory</h2>
                  <button onClick={() => setShowCreateForm(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <form onSubmit={handleCreateFactory} className="p-6 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Factory Name</label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      required
                      placeholder="e.g. Unit 2 Plant"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Factory Address</label>
                    <textarea
                      value={newAddress}
                      onChange={(e) => setNewAddress(e.target.value)}
                      placeholder="Full address for bills/payslips..."
                      rows={3}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                    />
                  </div>
                  <div className="flex gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-lg transition disabled:opacity-60 cursor-pointer"
                    >
                      {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                      Create Factory
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCreateForm(false)}
                      className="px-4 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm rounded-lg hover:bg-slate-50 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* View Mode: Edit Factory Settings */}
      {viewMode === 'edit' && selectedFactory && (
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            {isSuperAdmin && (
              <button
                onClick={handleBackToList}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div>
              <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
                {isSuperAdmin ? 'Configure Factory' : 'Settings'}
              </h1>
              <p className="text-slate-500 text-sm mt-0.5">{selectedFactory.factory_name}</p>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-slate-200 dark:border-slate-800">
            {[
              { id: 'factory' as const, label: 'Factory Info', icon: FactoryIcon },
              { id: 'whatsapp' as const, label: 'WhatsApp', icon: MessageSquare },
              { id: 'security' as const, label: 'Security', icon: Shield },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 px-5 py-3 text-sm font-medium border-b-2 transition cursor-pointer ${
                  tab === t.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <t.icon className="w-4 h-4" />
                {t.label}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            {tab === 'factory' && (
              <>
                {/* Logo */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Factory Logo</label>
                  <div className="flex items-center gap-4">
                    {logoPreview ? (
                      <img src={logoPreview} alt="Factory Logo" className="w-16 h-16 object-contain rounded-lg border border-slate-200 bg-slate-50 p-1" />
                    ) : (
                      <div className="w-16 h-16 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center bg-slate-50 dark:bg-slate-800">
                        <FactoryIcon className="w-6 h-6 text-slate-300 dark:text-slate-600" />
                      </div>
                    )}
                    {canWrite && (
                      <label className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-sm text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition">
                        <Upload className="w-4 h-4" />
                        Upload Logo
                        <input type="file" accept="image/*" onChange={handleLogoChange} className="hidden" />
                      </label>
                    )}
                  </div>
                </div>

                {/* Factory Name */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Factory Name</label>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={selectedFactory.factory_name || ''}
                    onChange={(e) => setSelectedFactory((s) => s ? { ...s, factory_name: e.target.value } : s)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                  />
                </div>

                {/* Factory Address */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Factory Address</label>
                  <textarea
                    disabled={!canWrite}
                    value={selectedFactory.factory_address || ''}
                    onChange={(e) => setSelectedFactory((s) => s ? { ...s, factory_address: e.target.value } : s)}
                    rows={3}
                    placeholder="Full address for salary slips…"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none disabled:opacity-60"
                  />
                </div>
              </>
            )}

            {tab === 'whatsapp' && (
              <>
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 text-sm text-blue-700 dark:text-blue-300">
                  <p className="font-medium mb-1">WhatsApp Business API Setup</p>
                  <p className="text-blue-600 dark:text-blue-400">
                    Configure Meta WhatsApp Business API credentials for {selectedFactory.factory_name}.
                  </p>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Enable WhatsApp Notifications</p>
                    <p className="text-xs text-slate-400 mt-0.5">Send automated message updates to employees</p>
                  </div>
                  <button
                    disabled={!canWrite}
                    onClick={() => setSelectedFactory((s) => s ? { ...s, whatsapp_enabled: !s.whatsapp_enabled } : s)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50 cursor-pointer ${
                      selectedFactory.whatsapp_enabled ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      selectedFactory.whatsapp_enabled ? 'translate-x-6' : 'translate-x-1'
                    }`} />
                  </button>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Phone Number ID</label>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={selectedFactory.whatsapp_phone_id || ''}
                    onChange={(e) => setSelectedFactory((s) => s ? { ...s, whatsapp_phone_id: e.target.value } : s)}
                    placeholder="1234567890123456"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Access Token</label>
                  <input
                    type="password"
                    autoComplete="off"
                    disabled={!canWrite}
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={tokenIsSet ? '•••••••• saved — type a new token to replace it' : 'EAAxxxxxxxxxxxxxxxx…'}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono disabled:opacity-60"
                  />
                </div>
              </>
            )}

            {tab === 'security' && (
              <>
                <div className="bg-emerald-50 dark:bg-emerald-900/20 rounded-lg p-4 text-sm text-emerald-700 dark:text-emerald-300">
                  <p className="font-medium mb-1">Passkeys & Biometrics</p>
                  <p className="text-emerald-600 dark:text-emerald-400">
                    Register this device's biometric sensor (Touch ID, Face ID, Windows Hello) to log in securely without a password.
                  </p>
                </div>
                
                <div>
                  <button
                    onClick={handleEnrollPasskey}
                    disabled={enrolling}
                    className="flex items-center gap-2 px-6 py-2.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-medium text-sm rounded-lg transition shadow-sm disabled:opacity-60 cursor-pointer"
                  >
                    {enrolling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4 text-emerald-600" />}
                    Register Device Biometrics
                  </button>
                  <p className="text-xs text-slate-400 mt-2">
                    Note: Your browser might prompt you to authenticate with your fingerprint or face to complete registration.
                  </p>
                </div>
              </>
            )}

            {canWrite && tab !== 'security' && (
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-lg transition shadow-sm disabled:opacity-60 cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Configuration
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Inline modal close icon
function X({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}
