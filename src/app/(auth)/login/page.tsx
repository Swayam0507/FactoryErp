'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { Eye, EyeOff, Lock, Mail, Loader2, KeyRound, Fingerprint } from 'lucide-react';
import Image from 'next/image';

export default function LoginPage() {
  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [step, setStep] = useState<'login' | 'otp'>('login');

  // Device lock + OTP are enforced on the server (see /api/auth/*).
  // The browser never decides whether a device is trusted.
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Invalid credentials');

      if (data.status === 'ok') {
        toast.success('Welcome back!');
        window.location.assign('/');
        return;
      }

      toast.success('New device detected. OTP sent to your email!');
      setStep('otp');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Invalid code');

      toast.success('Welcome! New device registered.');
      window.location.assign('/');
    } catch (err) {
      toast.error((err as Error).message);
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
      const { error } = await supabase.auth.signInWithPasskey();
      if (error) throw error;

      // A passkey login still has to come from a registered device.
      const res = await fetch('/api/auth/session', { method: 'POST' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        await supabase.auth.signOut({ scope: 'local' });
        throw new Error(data.error || 'This device is not registered. Sign in with password and OTP.');
      }
      toast.success('Welcome back!');
      window.location.assign('/');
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
              ? 'Enter the code sent to your email.'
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
                  placeholder="Code from email"
                  maxLength={10}
                  inputMode="numeric"
                  autoComplete="one-time-code"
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
