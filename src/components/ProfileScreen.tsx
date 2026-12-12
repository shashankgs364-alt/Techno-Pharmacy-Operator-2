import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AlertCircle, LogOut, Phone, ShieldCheck, Truck, User as UserIcon } from 'lucide-react';
import {
  buildFirestoreErrorInfo,
  db,
  getReadableErrorMessage,
  OperationType,
} from '../firebase';
import type { RiderProfile } from '../types';

interface ProfileScreenProps {
  user: User;
  riderProfile: RiderProfile | null;
  isOwner: boolean;
  onSignOut: () => Promise<void>;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  user,
  riderProfile,
  isOwner,
  onSignOut,
}) => {
  const [updatingOnline, setUpdatingOnline] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOnline = Boolean(riderProfile?.online);

  const handleToggleOnline = async () => {
    if (!riderProfile) return;
    setError(null);
    setUpdatingOnline(true);
    const path = `riders/${riderProfile.id}`;
    try {
      await updateDoc(doc(db, 'riders', riderProfile.id), {
        online: !isOnline,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.UPDATE, path);
      console.error('Firestore Error: ', JSON.stringify(info));
      setError(getReadableErrorMessage(err, 'Could not update online status.'));
    } finally {
      setUpdatingOnline(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    setError(null);
    try {
      await onSignOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sign out.');
      setSigningOut(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Profile</h2>
        <p className="text-sm text-slate-500">
          Rider details & availability
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-sm text-red-800"
        >
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Rider identity card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <UserIcon className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-slate-900 truncate">
              {riderProfile?.name || user.displayName || 'Store Owner'}
            </h3>
            <p className="text-sm text-slate-500 truncate">{user.email}</p>
          </div>
        </div>

        {isOwner && (
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 pt-1">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Store Owner access enabled</span>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 space-y-3 text-sm">
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 flex items-center gap-2">
              <Phone className="w-4 h-4 text-slate-400" />
              <span>Phone</span>
            </span>
            <span className="font-mono-num font-semibold text-slate-900">
              {riderProfile?.phone || 'Not set'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 flex items-center gap-2">
              <Truck className="w-4 h-4 text-slate-400" />
              <span>Vehicle</span>
            </span>
            <span className="font-mono-num font-semibold text-slate-900">
              {riderProfile?.vehicleNumber || 'Not set'}
            </span>
          </div>
        </div>
      </div>

      {/* Online / Offline Switch */}
      {riderProfile ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-base font-bold text-slate-900">
              {isOnline ? 'Online for deliveries' : 'Offline'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {isOnline
                ? 'Store sees you are available for dispatch.'
                : 'Switch on when you are ready to deliver.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isOnline}
            aria-label="Toggle online availability"
            disabled={updatingOnline}
            onClick={handleToggleOnline}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:opacity-60 ${
              isOnline ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-xs transition-transform ${
                isOnline ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 text-sm text-slate-600">
          Add your email on the Riders tab if you also want a rider profile with phone, vehicle number, and online toggle.
        </div>
      )}

      {/* Sign out button */}
      <button
        type="button"
        onClick={handleSignOut}
        disabled={signingOut}
        className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-white hover:bg-red-50 border border-slate-300 hover:border-red-200 text-red-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
      >
        <LogOut className="w-4 h-4" />
        <span>{signingOut ? 'Signing out...' : 'Sign out'}</span>
      </button>
    </div>
  );
};
