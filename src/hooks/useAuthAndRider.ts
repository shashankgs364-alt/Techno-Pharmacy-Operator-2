import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  isRiderRecordActive,
  OWNER_EMAIL,
  type RiderProfile,
} from '../types';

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
    email: String(data.email || fallbackEmail).trim().toLowerCase(),
    name: String(data.name || fallbackName || 'Rider'),
    phone: String(data.phone || ''),
    vehicleNumber: String(data.vehicleNumber || ''),
    active: isRiderRecordActive(data),
    online: data.online === true,
    uid: typeof data.uid === 'string' ? data.uid : null,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function formatExactFirebaseError(err: unknown): string {
  if (!err) return 'Unknown Firestore error.';
  if (err instanceof Error) {
    const code =
      'code' in err && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code
        : '';
    if (code && !err.message.includes(code)) {
      return `${code}: ${err.message}`;
    }
    return err.message;
  }
  return String(err);
}

function doesRiderDocMatchUser(
  docId: string,
  data: Record<string, unknown>,
  userEmailLower: string,
  uid: string,
  rawPhone: string
): boolean {
  const normalizedDocId = docId.trim().toLowerCase();
  const docEmailLower =
    typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const docUid = typeof data.uid === 'string' ? data.uid.trim() : '';
  const docPhone = typeof data.phone === 'string' ? data.phone.trim() : '';

  if (userEmailLower) {
    if (normalizedDocId === userEmailLower) return true;
    if (docEmailLower === userEmailLower) return true;
  }

  if (uid) {
    if (docId.trim() === uid) return true;
    if (docUid === uid) return true;
  }

  if (rawPhone && docPhone === rawPhone) {
    return true;
  }

  return false;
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
  const uid = user?.uid ?? '';
  const rawPhone = user?.phoneNumber?.trim() ?? '';
  const emailVerified = Boolean(user?.emailVerified);
  const isOwner = Boolean(user && emailVerified && userEmailLower === OWNER_EMAIL);

  useEffect(() => {
    if (!authReady || !user) return;

    if (!userEmailLower && !uid && !rawPhone) {
      setRiderProfile(null);
      setRiderLoading(false);
      setRiderError(null);
      return;
    }

    setRiderLoading(true);
    setRiderError(null);

    let cancelled = false;
    let resolved = false;
    let docUnsub: (() => void) | undefined;

    const timeoutId = window.setTimeout(() => {
      if (!resolved && !cancelled) {
        resolved = true;
        setRiderLoading(false);
        if (!isOwner) {
          setRiderError(
            'Timed out verifying your rider profile in Firestore. Tap Refresh access to retry.'
          );
        }
      }
    }, 10000);

    const finishWithProfile = (
      profile: RiderProfile | null,
      errMessage: string | null = null
    ) => {
      if (cancelled) return;
      resolved = true;
      window.clearTimeout(timeoutId);
      setRiderProfile(profile);
      setRiderLoading(false);
      setRiderError(errMessage);
    };

    const subscribeMatchedDoc = (docId: string, initialData: Record<string, unknown>) => {
      const initialProfile = mapRiderDoc(
        docId,
        initialData,
        userEmailLower,
        user.displayName || 'Rider'
      );
      finishWithProfile(initialProfile, null);

      docUnsub = onSnapshot(
        doc(db, 'riders', docId),
        (snap) => {
          if (cancelled) return;
          if (!snap.exists()) {
            finishWithProfile(null, null);
            return;
          }
          finishWithProfile(
            mapRiderDoc(
              snap.id,
              snap.data() as Record<string, unknown>,
              userEmailLower,
              user.displayName || 'Rider'
            ),
            null
          );
        },
        (err) => {
          console.warn('Rider doc listener warning:', err);
        }
      );
    };

    const lookupRider = async () => {
      let lastError: unknown = null;

      // 1. Direct document lookups (email lowercase, raw email, UID)
      const candidateIds = Array.from(
        new Set([userEmailLower, rawEmail, uid].filter((val) => val.length > 0))
      );
      for (const candidateId of candidateIds) {
        try {
          const snap = await getDoc(doc(db, 'riders', candidateId));
          if (cancelled) return;
          if (snap.exists()) {
            subscribeMatchedDoc(snap.id, snap.data() as Record<string, unknown>);
            return;
          }
        } catch (err) {
          lastError = err;
        }
      }

      // 2. Targeted email query (works even if collection-wide scan is restricted)
      if (rawEmail) {
        try {
          const emailSnap = await getDocs(
            query(collection(db, 'riders'), where('email', '==', rawEmail), limit(1))
          );
          if (cancelled) return;
          if (!emailSnap.empty) {
            const matched = emailSnap.docs[0];
            subscribeMatchedDoc(matched.id, matched.data() as Record<string, unknown>);
            return;
          }
        } catch (err) {
          lastError = err;
        }
      }

      // 3. Collection scan for case-insensitive email match on auto-generated IDs
      try {
        const allSnap = await getDocs(query(collection(db, 'riders'), limit(500)));
        if (cancelled) return;

        const matchedDoc = allSnap.docs.find((docSnap) =>
          doesRiderDocMatchUser(
            docSnap.id,
            docSnap.data() as Record<string, unknown>,
            userEmailLower,
            uid,
            rawPhone
          )
        );

        if (matchedDoc) {
          subscribeMatchedDoc(matchedDoc.id, matchedDoc.data() as Record<string, unknown>);
          return;
        }

        // Collection read succeeded and no matching rider document exists
        finishWithProfile(null, null);
      } catch (err) {
        lastError = err;
        console.warn('Firestore riders lookup error:', lastError);
        finishWithProfile(null, isOwner ? null : formatExactFirebaseError(lastError));
      }
    };

    void lookupRider();

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      if (docUnsub) docUnsub();
    };
  }, [authReady, user, rawEmail, userEmailLower, uid, rawPhone, isOwner, refreshNonce]);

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
      (isOwner || (riderProfile !== null && riderProfile.active === true))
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
