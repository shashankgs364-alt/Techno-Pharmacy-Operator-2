import React from 'react';
import type { User } from 'firebase/auth';
import { AlertTriangle, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import type { RiderProfile } from '../types';

interface RestrictedScreenProps {
  user: User;
  riderProfile: RiderProfile | null;
  error: string | null;
  onRefresh: () => void;
  onSignOut: () => Promise<void>;
}

export const RestrictedScreen: React.FC<RestrictedScreenProps> = ({
  user,
  riderProfile,
  error,
  onRefresh,
  onSignOut,
}) => {
  const hasFirestoreError = Boolean(error);

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 sm:p-7">
        <div
          className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${
            hasFirestoreError
              ? 'bg-red-50 text-red-600'
              : 'bg-amber-50 text-amber-600'
          }`}
        >
          {hasFirestoreError ? (
            <AlertTriangle className="w-6 h-6" />
          ) : (
            <ShieldAlert className="w-6 h-6" />
          )}
        </div>

        {hasFirestoreError ? (
          <>
            <h1 className="text-xl font-bold text-slate-900 mb-2">
              Unable to verify rider account
            </h1>

            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              Signed in as{' '}
              <span className="font-medium text-slate-900">
                {user.email || 'Unknown user'}
              </span>
              . Firestore returned the following error while checking your rider profile:
            </p>

            <div
              role="alert"
              className="mb-4 rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-900 font-mono break-words"
            >
              {error}
            </div>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-slate-900 mb-2">
              Access restricted. Ask the store to add you as a rider.
            </h1>

            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              Signed in as{' '}
              <span className="font-medium text-slate-900">
                {user.email || 'Unknown user'}
              </span>
              .
              {riderProfile && !riderProfile.active
                ? ' Your rider profile is currently marked inactive in the store system.'
                : ' Only active riders listed by Techno Pharmacy can access deliveries.'}
            </p>
          </>
        )}

        <div className="space-y-3 mt-6">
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
