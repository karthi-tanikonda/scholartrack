import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';

export function ForgotPasswordPage() {
  return (
    <div className="min-h-screen bg-[#F5F2EB] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#FFFFFF] border border-[#E4DFD5] rounded-[6px] overflow-hidden">
        <div className="px-6 py-4 bg-[#FAF8F3] border-b border-[#E4DFD5] flex items-center gap-3">
          <img src="/logo-mark.png" alt="ScholarTrack" className="w-9 h-9 object-contain" />
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#4A7BA7]">
              ScholarTrack Account Recovery
            </div>
            <h1 className="text-xl font-semibold text-[#1F2937] mt-0.5">Forgot Password?</h1>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="p-4 bg-[#DCE8F5]/60 border border-[#BBD1E8] rounded-[4px] flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-[#4A7BA7] shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <div className="text-sm font-semibold text-[#1F2937]">
                Please contact your Team Admin
              </div>
              <p className="text-xs text-[#5F6670] leading-relaxed">
                Password resets are managed by your workspace Room Admin. Ask your Team Admin to
                open <strong>Room Admin &amp; Invites</strong> in your project room and click{' '}
                <strong>Copy Reset Link</strong> next to your name to send you a 15-minute one-time
                reset link.
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E4DFD5] flex justify-end">
            <Link
              to="/auth"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[4px] ui-transition"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
