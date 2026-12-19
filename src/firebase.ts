import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = initializeFirestore(
  app,
  { experimentalForceLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.error('Failed to set local auth persistence:', err);
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function extractFirebaseCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) {
      return code.trim();
    }
  }
  return '';
}

export function formatFirebaseCodeAndMessage(
  error: unknown,
  fallback = 'Something went wrong.'
): string {
  if (!error) return fallback;
  const code = extractFirebaseCode(error);
  const message =
    error instanceof Error ? error.message : String(error) || fallback;
  if (code && !message.includes(code)) {
    return `${code}: ${message}`;
  }
  return message || fallback;
}

export function getReadableErrorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (!error) return fallback;
  const raw = error instanceof Error ? error.message : String(error);

  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      return formatFirebaseErrorText(parsed.error, parsed.path ?? undefined);
    }
  } catch {
    // Not JSON-encoded FirestoreErrorInfo
  }

  return formatFirebaseErrorText(raw);
}

function formatFirebaseErrorText(msg: string, path?: string): string {
  const lower = msg.toLowerCase();
  if (lower.includes('quota exceeded')) {
    return 'Firestore daily quota exceeded. Please try again after midnight Pacific or upgrade the Firebase plan.';
  }
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return path
      ? `Permission denied while accessing "${path}". Verify your rider account is active and email is verified.`
      : 'Permission denied. Verify your rider account is active and email is verified.';
  }
  if (lower.includes('client is offline') || lower.includes('unavailable')) {
    return 'Unable to reach Firebase. Check your internet connection and retry.';
  }
  if (lower.includes('failed-precondition') && lower.includes('index')) {
    return 'Firestore index required for this query. Check Firebase Console index link in logs.';
  }
  return msg;
}

export async function testConnection(): Promise<string | null> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return null;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      const msg = 'Unable to connect to Firebase Firestore. Please check your internet connection or Firebase configuration.';
      console.error(msg);
      return msg;
    }
    return null;
  }
}
