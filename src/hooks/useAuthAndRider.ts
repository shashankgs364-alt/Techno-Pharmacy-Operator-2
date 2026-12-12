import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  auth,
  buildFirestoreErrorInfo,
  db,
  getReadableErrorMessage,
  OperationType,
} from '../firebase';
import { OWNER_EMAIL, type RiderProfile } from '../types';

export interface AuthRiderState {
  authReady: boolean;
  user: User | null;
  riderProfile: RiderProfile | null;
  riderLoading: boolean;
  riderError: string | null;
  isOwner: boolean;
  isApproved: boolean;
  refreshAccess: () => void;
  logout: () => Promise<void>;
}

function mapRiderDoc(
  id: string,
  data: Record<string, unknown>,
  fallbackEmail: string,
  fallbackName: string
): RiderProfile {
  return {
    id,
    email: String(data.email || fallbackEmail).toLowerCase(),
    name: String(data.name || fallbackName || 'Rider'),
    phone: String(data.phone || ''),
    vehicleNumber: String(data.vehicleNumber || ''),
    active: data.active === true,
    online: data.online === true,
    uid: typeof data.uid === 'string' ? data.uid : null,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function useAuthAndRider(): AuthRiderState {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [riderProfile, setRiderProfile] = useState<RiderProfile | null>(null);
  const [riderLoading, setRiderLoading] = useState(false);
  const [riderError, setRiderError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setRiderProfile(null);
        setRiderError(null);
        setRiderLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const rawEmail = user?.email?.trim() ?? '';
  const userEmailLower = rawEmail.toLowerCase();
  const rawPhone = user?.phoneNumber?.trim() ?? '';
  const emailVerified = Boolean(user?.emailVerified);
  const isOwner = Boolean(user && emailVerified && userEmailLower === OWNER_EMAIL);

  useEffect(() => {
    if (!authReady || !user) return;

    if ((!userEmailLower || !emailVerified) && !rawPhone) {
      setRiderProfile(null);
      setRiderLoading(false);
      setRiderError(null);
      return;
    }

    setRiderLoading(true);
    setRiderError(null);

    let cancelled = false;
    let resolved = false;
    const unsubs: Array<() => void> = [];

    const timeoutId = window.setTimeout(() => {
      if (!resolved && !cancelled) {
        resolved = true;
        setRiderLoading(false);
        if (!isOwner) {
          setRiderError(
            'Timed out verifying your rider profile. Check your connection and tap Refresh access.'
          );
        }
      }
    }, 10000);

    const finishWithProfile = (profile: RiderProfile | null, errMessage: string | null = null) => {
      if (cancelled) return;
      resolved = true;
      window.clearTimeout(timeoutId);
      setRiderProfile(profile);
      setRiderLoading(false);
      setRiderError(errMessage);
    };

    const handleFoundSnapshot = (
      docs: Array<{ id: string; data: () => Record<string, unknown> }>
    ): boolean => {
      if (docs.length === 0) return false;
      const docSnap = docs[0];
      const profile = mapRiderDoc(
        docSnap.id,
        docSnap.data(),
        userEmailLower,
        user.displayName || 'Rider'
      );
      finishWithProfile(profile, null);
      return true;
    };

    const startPhoneListFallback = () => {
      if (cancelled || !rawPhone) {
        finishWithProfile(null, null);
        return;
      }
      try {
        const phoneQuery = query(
          collection(db, 'riders'),
          where('phone', '==', rawPhone),
          limit(1)
        );
        const unsubPhone = onSnapshot(
          phoneQuery,
          (snap) => {
            if (handleFoundSnapshot(snap.docs)) return;
            finishWithProfile(null, null);
          },
          (err) => {
            const info = buildFirestoreErrorInfo(err, OperationType.LIST, 'riders');
            console.warn('Rider phone list check:', JSON.stringify(info));
            finishWithProfile(null, null);
          }
        );
        unsubs.push(unsubPhone);
      } catch (err) {
        const info = buildFirestoreErrorInfo(err, OperationType.LIST, 'riders');
        console.warn('Rider phone list check:', JSON.stringify(info));
        finishWithProfile(null, null);
      }
    };

    const startEmailListFallback = () => {
      if (cancelled || !rawEmail || !emailVerified) {
        startPhoneListFallback();
        return;
      }
      try {
        const emailQuery = query(
          collection(db, 'riders'),
          where('email', '==', rawEmail),
          limit(1)
        );
        const unsubEmail = onSnapshot(
          emailQuery,
          (snap) => {
            if (handleFoundSnapshot(snap.docs)) return;
            startPhoneListFallback();
          },
          (err) => {
            const info = buildFirestoreErrorInfo(err, OperationType.LIST, 'riders');
            console.warn('Rider list check:', JSON.stringify(info));
            startPhoneListFallback();
          }
        );
        unsubs.push(unsubEmail);
      } catch (err) {
        const info = buildFirestoreErrorInfo(err, OperationType.LIST, 'riders');
        console.warn('Rider list check:', JSON.stringify(info));
        startPhoneListFallback();
      }
    };

    const startLookup = async () => {
      if (userEmailLower && emailVerified) {
        try {
          const directRef = doc(db, 'riders', userEmailLower);
          const directSnap = await getDoc(directRef);
          if (cancelled) return;
          if (directSnap.exists()) {
            const unsubDirect = onSnapshot(
              directRef,
              (snap) => {
                if (!snap.exists()) {
                  finishWithProfile(null, null);
                  return;
                }
                const profile = mapRiderDoc(
                  snap.id,
                  snap.data() as Record<string, unknown>,
                  userEmailLower,
                  user.displayName || 'Rider'
                );
                finishWithProfile(profile, null);
              },
              (err) => {
                const info = buildFirestoreErrorInfo(
                  err,
                  OperationType.GET,
                  `riders/${userEmailLower}`
                );
                console.warn('Rider doc listener:', JSON.stringify(info));
                finishWithProfile(
                  null,
                  isOwner
                    ? null
                    : getReadableErrorMessage(
                        err,
                        'Could not verify rider status with the store database.'
                      )
                );
              }
            );
            unsubs.push(unsubDirect);
            return;
          }
        } catch (err) {
          const info = buildFirestoreErrorInfo(
            err,
            OperationType.GET,
            `riders/${userEmailLower}`
          );
          console.warn('Rider direct lookup:', JSON.stringify(info));
        }

        startEmailListFallback();
        return;
      }

      startPhoneListFallback();
    };

    void startLookup();

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      unsubs.forEach((unsub) => unsub());
    };
  }, [authReady, user, rawEmail, userEmailLower, rawPhone, emailVerified, isOwner, refreshNonce]);

  const refreshAccess = useCallback(async () => {
    if (auth.currentUser) {
      try {
        await auth.currentUser.reload();
        setUser(auth.currentUser);
      } catch (err) {
        console.error('Failed to reload user:', err);
      }
    }
    setRefreshNonce((n) => n + 1);
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const isApproved = Boolean(
    user &&
      (isOwner ||
        (emailVerified && riderProfile !== null && riderProfile.active === true))
  );

  return {
    authReady,
    user,
    riderProfile,
    riderLoading,
    riderError,
    isOwner,
    isApproved,
    refreshAccess,
    logout,
  };
}
