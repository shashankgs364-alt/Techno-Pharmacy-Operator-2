import React, { useState } from 'react';
import { sendEmailVerification, type User } from 'firebase/auth';
import { LogOut, RefreshCw, ShieldAlert } from 'lucide-react';

interface RestrictedScreenProps {
  user: User;
  error: string | null;
  onRefresh: () => void;
  onSignOut: () => Promise<void>;
}

export const RestrictedScreen: React.FC<RestrictedScreenProps> = ({
  user,
  error,
  onRefresh,
  onSignOut,
}) => {
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleResendVerification = async () => {
    setSending(true);
    setStatusMsg(null);
    try {
      await sendEmailVerification(user);
      setStatusMsg('Verification email sent. Check your inbox, verify, and tap Refresh access.');
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Could not send verification email.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 sm:p-7">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4">
          <ShieldAlert className="w-6 h-6" />
        </div>

        <h1 className="text-xl font-bold text-slate-900 mb-2">
          Access restricted. Ask the store to add you as a rider.
        </h1>

        <p className="text-sm text-slate-600 leading-relaxed mb-4">
          Signed in as <span className="font-medium text-slate-900">{user.email || 'Unknown user'}</span>.
          {!user.emailVerified
            ? ' Your email address also needs to be verified before entering.'
            : ' Only active riders listed by Techno Pharmacy can access deliveries.'}
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {statusMsg && (
          <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">
            {statusMsg}
          </div>
        )}

        <div className="space-y-3 mt-6">
          {!user.emailVerified && (
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={sending}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-colors disabled:opacity-60"
            >
              {sending ? 'Sending verification email...' : 'Send verification email'}
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Refresh access</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
