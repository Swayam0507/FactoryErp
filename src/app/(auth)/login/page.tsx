'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { Building2, Eye, EyeOff, Lock, Mail, Loader2, KeyRound } from 'lucide-react';
import { UAParser } from 'ua-parser-js';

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

  return (
    <div className="w-full max-w-md relative z-10">
      {/* Logo Card */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-xl shadow-indigo-500/30 mb-4 ring-1 ring-white/10">
          <Building2 className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-3xl font-bold text-white tracking-tight">Vaghani Group</h1>
        <p className="text-zinc-400 text-sm mt-1.5 font-medium tracking-wide uppercase">Factory Management System</p>
      </div>

      {/* Login Card */}
      <div className="bg-zinc-900/60 backdrop-blur-xl border border-white/10 rounded-3xl p-8 shadow-2xl">
        <h2 className="text-xl font-bold text-white mb-2 tracking-tight">
          {resetMode ? 'Reset Password' : step === 'otp' ? 'Enter OTP' : 'Sign In'}
        </h2>
        <p className="text-zinc-400 text-sm mb-8 font-medium">
          {resetMode
            ? 'Enter your email to receive a reset link.'
            : step === 'otp'
            ? 'Enter the 6-digit code sent to your email.'
            : 'Enter your credentials to access the dashboard.'}
        </p>

        <form onSubmit={resetMode ? handleReset : step === 'otp' ? handleVerifyOtp : handleLogin} className="space-y-5">
          {/* Email (Hidden if OTP step) */}
          {step === 'login' && (
            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-zinc-300 mb-2">
                Email Address
              </label>
              <div className="relative group">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 group-focus-within:text-indigo-400 transition-colors" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  className="w-full pl-10 pr-4 py-3 bg-zinc-950/50 border border-white/10 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all text-sm shadow-inner"
                  placeholder="admin@factory.com"
                />
              </div>
            </div>
          )}

          {/* Password (Hidden if resetMode or OTP step) */}
          {!resetMode && step === 'login' && (
            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-zinc-300 mb-2">
                Password
              </label>
              <div className="relative group">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 group-focus-within:text-indigo-400 transition-colors" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full pl-10 pr-10 py-3 bg-zinc-950/50 border border-white/10 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all text-sm shadow-inner"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {/* OTP */}
          {step === 'otp' && (
            <div>
              <label htmlFor="otp" className="block text-sm font-semibold text-zinc-300 mb-2">
                Verification Code
              </label>
              <div className="relative group">
                <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 group-focus-within:text-indigo-400 transition-colors" />
                <input
                  id="otp"
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  required
                  className="w-full pl-10 pr-4 py-3 bg-zinc-950/50 border border-white/10 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all text-sm shadow-inner font-mono tracking-widest"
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
            className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-bold rounded-xl transition-all duration-300 shadow-lg shadow-indigo-500/25 disabled:opacity-60 disabled:cursor-not-allowed mt-4 transform hover:-translate-y-0.5 active:translate-y-0"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {resetMode ? 'Send Reset Email' : step === 'otp' ? 'Verify Code' : 'Sign In'}
          </button>
        </form>

        {/* Toggle reset mode / Back to login */}
        <div className="mt-6 text-center">
          {step === 'otp' ? (
            <button
              type="button"
              onClick={() => { setStep('login'); setOtp(''); }}
              className="text-sm text-indigo-400 hover:text-indigo-300 font-medium transition-colors"
            >
              ← Back to Sign In
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setResetMode((v) => !v)}
              className="text-sm text-indigo-400 hover:text-indigo-300 font-medium transition-colors"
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
