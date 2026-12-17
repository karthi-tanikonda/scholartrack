import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Mail, User as UserIcon } from 'lucide-react';
import { apiFetch } from '../api';
import type { User } from '../types';

interface AuthPageProps {
  onAuthenticated: (user: User) => Promise<void>;
}

export function AuthPage({ onAuthenticated }: AuthPageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('mode') === 'signup' ? 'signup' : 'login';
  const pendingInvite =
    searchParams.get('invite') || sessionStorage.getItem('pending_invite_path') || '';

  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    const paramMode = searchParams.get('mode');
    if (paramMode === 'signup' || paramMode === 'login') {
      setMode(paramMode);
    }
  }, [searchParams]);

  const handleBackHome = () => {
    if (isLeaving) return;
    setIsLeaving(true);
    setTimeout(() => {
      navigate('/');
    }, 220);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'signup' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const payload =
        mode === 'login' ? { email, password } : { name, email, password, confirmPassword };
      const res = await apiFetch<{ user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (demoEmail: string) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword('password123');
    setError('');
  };

  return (
    <div
      className={`min-h-screen flex flex-col items-center justify-center px-4 py-10 sm:py-14 ${
        isLeaving ? 'animate-pageExit' : 'animate-pageEnter'
      }`}
    >
      <div className="w-full max-w-[460px] space-y-6">
        {/* Centered ScholarTrack Brand Header */}
        <div className="flex flex-col items-center text-center">
          <img
            src="/logo-full.png"
            alt="ScholarTrack — Project & Research Tracker"
            className="h-32 sm:h-36 w-auto object-contain select-none"
          />
        </div>

        {/* Pending Invite Notice */}
        {pendingInvite && (
          <div className="px-4 py-3 bg-[#DCE8F5]/85 border border-[#BBD1E8] rounded-xl text-sm text-[#22415E] text-center">
            Sign in or create an account to complete your workspace invitation.
          </div>
        )}

        {/* Main Centered Auth Card */}
        <div className="glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_18px_46px_-18px_rgba(31,41,55,0.12)] overflow-hidden">
          {/* Mode Toggle */}
          <div className="p-2 bg-[#FAF8F3]/90 border-b border-[#E4DFD5] grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2.5 text-sm font-semibold rounded-xl ui-transition ${
                mode === 'login'
                  ? 'bg-[#FFFFFF] text-[#1F2937] shadow-sm border border-[#E4DFD5]'
                  : 'text-[#5F6670] hover:text-[#1F2937]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
              }}
              className={`py-2.5 text-sm font-semibold rounded-xl ui-transition ${
                mode === 'signup'
                  ? 'bg-[#FFFFFF] text-[#1F2937] shadow-sm border border-[#E4DFD5]'
                  : 'text-[#5F6670] hover:text-[#1F2937]'
              }`}
            >
              Create Account
            </button>
          </div>

          <form key={mode} onSubmit={handleSubmit} className="p-7 sm:p-8 space-y-5 animate-tabSwitch">
            <div className="text-center space-y-1">
              <h1 className="text-2xl font-semibold text-[#1F2937]">
                {mode === 'login' ? 'Welcome back' : 'Create your account'}
              </h1>
              <p className="text-sm text-[#5F6670]">
                {mode === 'login'
                  ? 'Sign in to access your project rooms and research library.'
                  : 'Set up your account to join or create a project workspace.'}
              </p>
            </div>

            {error && (
              <div className="p-3.5 text-sm bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-xl">
                {error}
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-sm font-medium text-[#1F2937] mb-1.5"
                >
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#5F6670] absolute left-3.5 top-3.5" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7] focus:ring-2 focus:ring-[#DCE8F5] ui-transition"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-sm font-medium text-[#1F2937] mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#5F6670] absolute left-3.5 top-3.5" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7] focus:ring-2 focus:ring-[#DCE8F5] ui-transition"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="auth-password" className="block text-sm font-medium text-[#1F2937]">
                  Password
                </label>
                {mode === 'login' && (
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-[#4A7BA7] hover:text-[#3A658C] hover:underline"
                  >
                    Forgot Password?
                  </Link>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#5F6670] absolute left-3.5 top-3.5" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-10 pr-10 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7] focus:ring-2 focus:ring-[#DCE8F5] ui-transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-3 text-[#5F6670] hover:text-[#1F2937] ui-transition"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-sm font-medium text-[#1F2937] mb-1.5"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5F6670] absolute left-3.5 top-3.5" />
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className={`w-full pl-10 pr-10 py-2.5 text-sm bg-[#FCFBF8] border rounded-[10px] focus:outline-none focus:ring-2 ui-transition ${
                      confirmPassword.length > 0 && confirmPassword !== password
                        ? 'border-[#B56357] focus:border-[#B56357] focus:ring-[#F6EAE8]'
                        : 'border-[#DDD7CA] focus:border-[#4A7BA7] focus:ring-[#DCE8F5]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute right-3 top-3 text-[#5F6670] hover:text-[#1F2937] ui-transition"
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {confirmPassword.length > 0 && confirmPassword !== password && (
                  <p className="mt-1.5 text-xs text-[#94483E]">Passwords do not match.</p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] shadow-sm ui-transition disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Quiet Demo Quick-Fill Row */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[#5F6670]">
          <span>Demo quick-fill:</span>
          <button
            type="button"
            onClick={() => quickFill('mentor@university.edu')}
            className="px-2.5 py-1 bg-[#FFFFFF]/80 border border-[#E4DFD5] rounded-lg text-[#2F5375] font-medium hover:border-[#4A7BA7] hover:bg-[#DCE8F5]/60 ui-transition"
          >
            Guide
          </button>
          <button
            type="button"
            onClick={() => quickFill('alice@university.edu')}
            className="px-2.5 py-1 bg-[#FFFFFF]/80 border border-[#E4DFD5] rounded-lg text-[#3F6857] font-medium hover:border-[#4A7BA7] hover:bg-[#EAF2EE]/70 ui-transition"
          >
            Room Admin
          </button>
          <button
            type="button"
            onClick={() => quickFill('marcus@university.edu')}
            className="px-2.5 py-1 bg-[#FFFFFF]/80 border border-[#E4DFD5] rounded-lg text-[#1F2937] font-medium hover:border-[#4A7BA7] hover:bg-[#FAF8F3] ui-transition"
          >
            Member
          </button>
        </div>

        <div className="text-center">
          <button
            type="button"
            onClick={handleBackHome}
            className="text-xs font-medium text-[#4A7BA7] hover:text-[#3A658C] hover:underline ui-transition"
          >
            &larr; Back to ScholarTrack Home
          </button>
        </div>
      </div>
    </div>
  );
}
