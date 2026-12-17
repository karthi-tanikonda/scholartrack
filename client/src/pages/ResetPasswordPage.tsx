import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Lock } from 'lucide-react';
import { apiFetch } from '../api';

export function ResetPasswordPage() {
  const { token } = useParams();
  const navigate = useNavigate();

  const [checking, setChecking] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [accountEmail, setAccountEmail] = useState('');
  const [tokenError, setTokenError] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    setChecking(true);
    apiFetch<{ valid: boolean; email?: string; error?: string }>(
      `/api/auth/reset-password/${token}`
    )
      .then((res) => {
        if (cancelled) return;
        setTokenValid(Boolean(res.valid));
        setAccountEmail(res.email || '');
      })
      .catch((err) => {
        if (cancelled) return;
        setTokenValid(false);
        setTokenError(
          err instanceof Error
            ? err.message
            : 'This password reset link is invalid, already used, or has expired.'
        );
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (password.length < 6) {
      setSubmitError('New password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/api/auth/reset-password/${token}`,
        {
          method: 'POST',
          body: JSON.stringify({ password }),
        }
      );
      setSuccessMsg(res.message || 'Password updated successfully.');
      setTimeout(() => {
        navigate('/auth', { replace: true });
      }, 1400);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F2EB] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#FFFFFF] border border-[#E4DFD5] rounded-[6px] overflow-hidden">
        <div className="px-6 py-4 bg-[#FAF8F3] border-b border-[#E4DFD5] flex items-center gap-3">
          <img src="/logo-mark.png" alt="ScholarTrack" className="w-9 h-9 object-contain" />
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#4A7BA7]">
              ScholarTrack Account Recovery
            </div>
            <h1 className="text-xl font-semibold text-[#1F2937] mt-0.5">Set New Password</h1>
            {accountEmail && (
              <p className="text-xs text-[#5F6670] mt-1">
                Resetting password for <strong className="text-[#1F2937]">{accountEmail}</strong>
              </p>
            )}
          </div>
        </div>

        <div className="p-6 space-y-4">
          {checking ? (
            <div className="py-6 text-center text-sm text-[#5F6670]">
              Validating reset token...
            </div>
          ) : successMsg ? (
            <div className="p-4 bg-[#EAF2EE] border border-[#C6DDD2] rounded-[4px] flex items-start gap-2.5 text-sm text-[#3F6857]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">{successMsg}</div>
                <div className="text-xs mt-1">Redirecting you to Sign In...</div>
              </div>
            </div>
          ) : !tokenValid ? (
            <div className="space-y-4">
              <div className="p-4 bg-[#F6EAE8] border border-[#E4C7C2] rounded-[4px] flex items-start gap-2.5 text-sm text-[#94483E]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Reset Link Unavailable</div>
                  <div className="text-xs mt-1">{tokenError}</div>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#E4DFD5]">
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-[#4A7BA7] hover:text-[#3A658C]"
                >
                  Request a new reset link
                </Link>
                <Link
                  to="/auth"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5F6670] hover:text-[#1F2937]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {submitError && (
                <div className="p-3 text-xs bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-[4px]">
                  {submitError}
                </div>
              )}

              <div>
                <label
                  htmlFor="new-password"
                  className="block text-xs font-medium text-[#1F2937] mb-1.5"
                >
                  New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5F6670] absolute left-3 top-2.5" />
                  <input
                    id="new-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#FCFBF8] border border-[#E4DFD5] rounded-[4px] focus:outline-none focus:border-[#4A7BA7]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="block text-xs font-medium text-[#1F2937] mb-1.5"
                >
                  Confirm New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5F6670] absolute left-3 top-2.5" />
                  <input
                    id="confirm-password"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#FCFBF8] border border-[#E4DFD5] rounded-[4px] focus:outline-none focus:border-[#4A7BA7]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[4px] ui-transition disabled:opacity-60"
              >
                {submitting ? 'Updating Password...' : 'Update Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
