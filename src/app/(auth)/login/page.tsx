'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { Building2, Eye, EyeOff, Lock, Mail, Loader2, KeyRound, Fingerprint } from 'lucide-react';
import { UAParser } from 'ua-parser-js';
import Image from 'next/image';

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [step, setStep] = useState<'login' | 'otp'>('login');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Step 1: Verify Password Securely without setting cookies
      const res = await fetch('/api/auth/verify-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Invalid credentials');
      }

      // Check device authorization BEFORE sending OTP
      const deviceIds: string[] = data.user?.user_metadata?.device_ids || [];
      const deviceInfo: any[] = data.user?.user_metadata?.device_info || [];

      let currentDeviceId = localStorage.getItem('deviceId');
      if (!currentDeviceId) {
        currentDeviceId = crypto.randomUUID();
        localStorage.setItem('deviceId', currentDeviceId);
      }

      const isAuthorized = deviceIds.includes(currentDeviceId) || deviceInfo.some(d => d.id === currentDeviceId);

      // If device is already authorized, just log them in immediately without OTP!
      if (isAuthorized) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password
        });
        if (signInError) throw signInError;

        toast.success('Welcome back!');
        router.push('/');
        router.refresh();
        return;
      }

      // If it's a new device, check if they already have 2 devices
      const totalDevices = new Set([...deviceIds, ...deviceInfo.map(d => d.id)]).size;
      if (totalDevices >= 2) {
        throw new Error('Device limit reached. Please ask a Super Admin to reset your devices.');
      }

      // Only send OTP for unauthorized/new devices
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: false
        }
      });

      if (otpError) {
        console.error('OTP Error:', otpError);
        throw new Error('Failed to send OTP: ' + otpError.message);
      }

      toast.success('New device detected. OTP sent to your email!');
      setStep('otp');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Verify OTP and create session
      const { data: { user }, error } = await supabase.auth.verifyOtp({
        email,
        token: otp,
        type: 'email'
      });

      if (error) throw error;
      if (!user) throw new Error('No user returned');

      // 2-Device Lock Logic for NEW device
      let currentDeviceId = localStorage.getItem('deviceId');
      if (!currentDeviceId) {
        currentDeviceId = crypto.randomUUID();
        localStorage.setItem('deviceId', currentDeviceId);
      }

      let deviceIds: string[] = user.user_metadata?.device_ids || [];
      let deviceInfo: any[] = user.user_metadata?.device_info || [];

      const isAuthorized = deviceIds.includes(currentDeviceId) || deviceInfo.some(d => d.id === currentDeviceId);

      if (!isAuthorized) {
        const parser = new UAParser(window.navigator.userAgent);
        const result = parser.getResult();
        const browser = result.browser.name || 'Unknown Browser';
        const os = result.os.name || 'Unknown OS';
        const deviceName = `${browser} on ${os}`;

        const newDeviceInfo = [...deviceInfo, {
          id: currentDeviceId,
          name: deviceName,
          timestamp: new Date().toISOString()
        }];

        const { error: updateError } = await supabase.auth.updateUser({
          data: { device_info: newDeviceInfo }
        });

        if (updateError) throw updateError;
      }

      toast.success('Welcome! New device registered.');
      router.push('/');
      router.refresh();
    } catch (err: any) {
      toast.error(err.message);
      // If they failed at OTP or Device limit, let them stay on OTP screen or restart
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) { toast.error('Enter your email address first'); return; }
    setLoading(true);

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (error) toast.error(error.message);
    else toast.success('Password reset email sent! Check your inbox.');
    setLoading(false);
    setResetMode(false);
  };

  const handlePasskeyLogin = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPasskey();
      if (error) throw error;
      toast.success('Welcome back!');
      router.push('/');
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || 'Passkey login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md relative z-10">
      {/* Logo Card */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-white shadow-xl shadow-indigo-500/20 mb-4 overflow-hidden border border-zinc-100">
          <Image src="/logo.png" alt="Logo" width={80} height={80} className="w-full h-full object-cover" />
        </div>
        <h1 className="text-3xl font-bold text-zinc-900 tracking-tight">Vaghani Group</h1>
      </div>

      {/* Login Card */}
      <div className="bg-white border border-zinc-200 rounded-3xl p-8 shadow-xl">
        <h2 className="text-xl font-bold text-zinc-900 mb-2 tracking-tight">
          {resetMode ? 'Reset Password' : step === 'otp' ? 'Enter OTP' : 'Sign In'}
        </h2>
        <p className="text-zinc-500 text-sm mb-8 font-medium">
          {resetMode
            ? 'Enter your email to receive a reset link.'
            : step === 'otp'
              ? 'Enter the 8-digit code sent to your email.'
              : 'Enter your credentials to access the dashboard.'}
        </p>

        <form onSubmit={resetMode ? handleReset : step === 'otp' ? handleVerifyOtp : handleLogin} className="space-y-5">
          {/* Email (Hidden if OTP step) */}
          {step === 'login' && (
            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-zinc-700 mb-2">
                Email Address
              </label>
              <div className="relative group">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 group-focus-within:text-indigo-500 transition-colors" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  className="w-full pl-10 pr-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all text-sm shadow-sm"
                  placeholder="admin@factory.com"
                />
              </div>
            </div>
          )}

          {/* Password (Hidden if resetMode or OTP step) */}
          {!resetMode && step === 'login' && (
            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-zinc-700 mb-2">
                Password
              </label>
              <div className="relative group">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 group-focus-within:text-indigo-500 transition-colors" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full pl-10 pr-10 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all text-sm shadow-sm"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {/* OTP */}
          {step === 'otp' && (
            <div>
              <label htmlFor="otp" className="block text-sm font-semibold text-zinc-700 mb-2">
                Verification Code
              </label>
              <div className="relative group">
                <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 group-focus-within:text-indigo-500 transition-colors" />
                <input
                  id="otp"
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  required
                  className="w-full pl-10 pr-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all text-sm shadow-sm font-mono tracking-widest"
                  placeholder="12345678"
                  maxLength={8}
                />
              </div>
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all duration-300 shadow-md disabled:opacity-60 disabled:cursor-not-allowed mt-4 transform hover:-translate-y-0.5 active:translate-y-0"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {resetMode ? 'Send Reset Email' : step === 'otp' ? 'Verify Code' : 'Sign In'}
          </button>
          
          {!resetMode && step === 'login' && (
            <div className="mt-4">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-zinc-200"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-2 bg-white text-zinc-500">Or continue with</span>
                </div>
              </div>
              
              <button
                type="button"
                onClick={handlePasskeyLogin}
                disabled={loading}
                className="mt-4 w-full flex items-center justify-center gap-2 py-3 px-4 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-semibold rounded-xl transition-all duration-300 border border-zinc-200 disabled:opacity-60"
              >
                <Fingerprint className="w-5 h-5 text-indigo-600" />
                Biometrics / Passkey
              </button>
            </div>
          )}
        </form>

        {/* Toggle reset mode / Back to login */}
        <div className="mt-6 text-center">
          {step === 'otp' ? (
            <button
              type="button"
              onClick={() => { setStep('login'); setOtp(''); }}
              className="text-sm text-indigo-600 hover:text-indigo-700 font-medium transition-colors"
            >
              ← Back to Sign In
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setResetMode((v) => !v)}
              className="text-sm text-indigo-600 hover:text-indigo-700 font-medium transition-colors"
            >
              {resetMode ? '← Back to Sign In' : 'Forgot password?'}
            </button>
          )}
        </div>
      </div>

      <p className="text-center text-zinc-500 text-xs mt-8 font-medium tracking-wide">
        © {new Date().getFullYear()} Vaghani Group. All rights reserved.
      </p>
    </div>
  );
}
