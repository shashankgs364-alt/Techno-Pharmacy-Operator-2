import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  buildFirestoreErrorInfo,
  db,
  extractFirebaseCode,
  formatFirebaseCodeAndMessage,
  getReadableErrorMessage,
  OperationType,
} from '../firebase';
import {
  extractOtpFromData,
  getOrderOtpInfo,
  getOrderTotal,
  isToday,
  toDateValue,
  type OrderRecord,
  type RiderProfile,
} from '../types';

export interface EnsureOtpResult {
  otp: string;
  fieldName: string;
  isFallback: boolean;
  saveError?: string | null;
}

export interface MarkDeliveredOptions {
  otpInput: string;
  expectedOtp?: string;
}

export interface OrdersState {
  availableOrders: OrderRecord[];
  activeDeliveries: OrderRecord[];
  pastDeliveries: OrderRecord[];
  todayDeliveriesCount: number;
  todayCashCollected: number;
  availableLoading: boolean;
  myOrdersLoading: boolean;
  availableError: string | null;
  myOrdersError: string | null;
  fallbackOtps: Record<string, string>;
  retryOrders: () => void;
  acceptOrder: (order: OrderRecord) => Promise<void>;
  ensureOrderOtp: (order: OrderRecord) => Promise<EnsureOtpResult>;
  markOutForDelivery: (order: OrderRecord) => Promise<void>;
  markDelivered: (
    order: OrderRecord,
    cashCollectedAmount?: number,
    options?: MarkDeliveredOptions
  ) => Promise<void>;
}

function generateFallbackOtp(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const buffer = new Uint32Array(1);
    window.crypto.getRandomValues(buffer);
    return String(1000 + (buffer[0] % 9000));
  }
  return String(1000 + Math.floor(Math.random() * 9000));
}

function mapOrderSnapshot(
  docId: string,
  data: Partial<OrderRecord>
): OrderRecord {
  return {
    ...data,
    id: docId,
    status: typeof data.status === 'string' ? data.status : 'Packed',
  };
}

export function useOrders(
  user: User | null,
  isApproved: boolean,
  riderProfile: RiderProfile | null
): OrdersState {
  const [availableOrders, setAvailableOrders] = useState<OrderRecord[]>([]);
  const [myOrdersByEmail, setMyOrdersByEmail] = useState<Record<string, OrderRecord>>({});
  const [myOrdersByUid, setMyOrdersByUid] = useState<Record<string, OrderRecord>>({});
  const [myOrdersByPhone, setMyOrdersByPhone] = useState<Record<string, OrderRecord>>({});
  const [availableLoading, setAvailableLoading] = useState(true);
  const [myOrdersLoading, setMyOrdersLoading] = useState(true);
  const [availableError, setAvailableError] = useState<string | null>(null);
  const [myOrdersError, setMyOrdersError] = useState<string | null>(null);
  const [fallbackOtps, setFallbackOtps] = useState<Record<string, string>>({});
  const [retryNonce, setRetryNonce] = useState(0);

  const uid = user?.uid ?? null;
  const rawEmail = user?.email?.trim() ?? '';
  const emailLower = rawEmail.toLowerCase();
  const riderProfileEmail = riderProfile?.email?.trim().toLowerCase() ?? '';
  const primaryRiderEmail = rawEmail || riderProfileEmail || emailLower;

  const retryOrders = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  // Live Dispatch Listener: Available ("Packed" & unassigned) orders
  useEffect(() => {
    if (!uid || !isApproved) {
      setAvailableOrders([]);
      setAvailableLoading(false);
      setAvailableError(null);
      return;
    }

    setAvailableLoading(true);
    setAvailableError(null);

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        setAvailableLoading(false);
        setAvailableError(
          'Live dispatch took too long to respond. Tap Retry to reconnect.'
        );
      }
    }, 12000);

    let unsubscribe: (() => void) | undefined;
    try {
      const availableQuery = query(
        collection(db, 'orders'),
        where('status', '==', 'Packed'),
        limit(50)
      );

      unsubscribe = onSnapshot(
        availableQuery,
        (snapshot) => {
          settled = true;
          window.clearTimeout(timeoutId);
          const list: OrderRecord[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as Partial<OrderRecord>;
            const riderIdVal = data.riderId;
            const isUnassigned =
              riderIdVal === undefined || riderIdVal === null || riderIdVal === '';
            if (isUnassigned) {
              list.push(mapOrderSnapshot(docSnap.id, data));
            }
          });

          list.sort((a, b) => {
            const tA = toDateValue(a.createdAt)?.getTime() ?? 0;
            const tB = toDateValue(b.createdAt)?.getTime() ?? 0;
            return tB - tA;
          });

          setAvailableOrders(list);
          setAvailableLoading(false);
          setAvailableError(null);
        },
        (err) => {
          settled = true;
          window.clearTimeout(timeoutId);
          const info = buildFirestoreErrorInfo(err, OperationType.LIST, 'orders (available)');
          console.error('Firestore Error: ', JSON.stringify(info));
          setAvailableError(
            getReadableErrorMessage(err, 'Failed to load available orders.')
          );
          setAvailableLoading(false);
        }
      );
    } catch (err) {
      settled = true;
      window.clearTimeout(timeoutId);
      setAvailableError(
        getReadableErrorMessage(err, 'Failed to start live dispatch listener.')
      );
      setAvailableLoading(false);
    }

    return () => {
      window.clearTimeout(timeoutId);
      if (unsubscribe) unsubscribe();
    };
  }, [uid, isApproved, retryNonce]);

  // Primary Assigned Orders Listener: query by rider email
  useEffect(() => {
    const primaryKey = primaryRiderEmail || uid;
    if (!uid || !isApproved || !primaryKey) {
      setMyOrdersByEmail({});
      setMyOrdersLoading(false);
      setMyOrdersError(null);
      return;
    }

    setMyOrdersLoading(true);
    setMyOrdersError(null);

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        setMyOrdersLoading(false);
        setMyOrdersError(
          'Timed out loading your deliveries. Tap Retry to reconnect.'
        );
      }
    }, 12000);

    let unsubscribe: (() => void) | undefined;
    try {
      const myQuery = query(
        collection(db, 'orders'),
        where('riderId', '==', primaryKey),
        limit(100)
      );

      unsubscribe = onSnapshot(
        myQuery,
        (snapshot) => {
          settled = true;
          window.clearTimeout(timeoutId);
          const nextMap: Record<string, OrderRecord> = {};
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as Partial<OrderRecord>;
            nextMap[docSnap.id] = {
              ...data,
              id: docSnap.id,
              status: typeof data.status === 'string' ? data.status : '',
            };
          });
          setMyOrdersByEmail(nextMap);
          setMyOrdersLoading(false);
          setMyOrdersError(null);
        },
        (err) => {
          settled = true;
          window.clearTimeout(timeoutId);
          const info = buildFirestoreErrorInfo(err, OperationType.LIST, 'orders (assigned)');
          console.error('Firestore Error: ', JSON.stringify(info));
          setMyOrdersError(
            getReadableErrorMessage(err, 'Failed to load your assigned deliveries.')
          );
          setMyOrdersLoading(false);
        }
      );
    } catch (err) {
      settled = true;
      window.clearTimeout(timeoutId);
      setMyOrdersError(
        getReadableErrorMessage(err, 'Failed to listen to assigned orders.')
      );
      setMyOrdersLoading(false);
    }

    return () => {
      window.clearTimeout(timeoutId);
      if (unsubscribe) unsubscribe();
    };
  }, [uid, isApproved, primaryRiderEmail, retryNonce]);

  // Secondary Assigned Orders Listener: query by rider UID if different from email
  useEffect(() => {
    if (!uid || !isApproved || !primaryRiderEmail || primaryRiderEmail === uid) {
      setMyOrdersByUid({});
      return;
    }

    let unsubscribe: (() => void) | undefined;
    try {
      const uidQuery = query(
        collection(db, 'orders'),
        where('riderId', '==', uid),
        limit(100)
      );
      unsubscribe = onSnapshot(
        uidQuery,
        (snapshot) => {
          const nextMap: Record<string, OrderRecord> = {};
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as Partial<OrderRecord>;
            nextMap[docSnap.id] = {
              ...data,
              id: docSnap.id,
              status: typeof data.status === 'string' ? data.status : '',
            };
          });
          setMyOrdersByUid(nextMap);
        },
        () => {
          setMyOrdersByUid({});
        }
      );
    } catch {
      setMyOrdersByUid({});
    }

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [uid, isApproved, primaryRiderEmail, retryNonce]);

  // Tertiary listener: orders assigned by riderEmail field
  useEffect(() => {
    if (!uid || !isApproved || !primaryRiderEmail) {
      setMyOrdersByPhone({});
      return;
    }

    let unsubscribe: (() => void) | undefined;
    try {
      const riderEmailQuery = query(
        collection(db, 'orders'),
        where('riderEmail', '==', primaryRiderEmail),
        limit(100)
      );
      unsubscribe = onSnapshot(
        riderEmailQuery,
        (snapshot) => {
          const nextMap: Record<string, OrderRecord> = {};
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as Partial<OrderRecord>;
            nextMap[docSnap.id] = {
              ...data,
              id: docSnap.id,
              status: typeof data.status === 'string' ? data.status : '',
            };
          });
          setMyOrdersByPhone(nextMap);
        },
        () => {
          setMyOrdersByPhone({});
        }
      );
    } catch {
      setMyOrdersByPhone({});
    }

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [uid, isApproved, primaryRiderEmail, retryNonce]);

  const myOrders = useMemo(() => {
    const merged: Record<string, OrderRecord> = {
      ...myOrdersByPhone,
      ...myOrdersByUid,
      ...myOrdersByEmail,
    };
    return Object.values(merged);
  }, [myOrdersByEmail, myOrdersByUid, myOrdersByPhone]);

  const activeDeliveries = useMemo(() => {
    return myOrders
      .filter((o) => o.status === 'Packed' || o.status === 'Out for Delivery')
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'Out for Delivery' ? -1 : 1;
        }
        const tA = toDateValue(a.createdAt)?.getTime() ?? 0;
        const tB = toDateValue(b.createdAt)?.getTime() ?? 0;
        return tA - tB;
      });
  }, [myOrders]);

  const pastDeliveries = useMemo(() => {
    return myOrders
      .filter((o) => o.status === 'Delivered')
      .sort((a, b) => {
        const tA =
          toDateValue(a.deliveredAt ?? a.updatedAt ?? a.createdAt)?.getTime() ?? 0;
        const tB =
          toDateValue(b.deliveredAt ?? b.updatedAt ?? b.createdAt)?.getTime() ?? 0;
        return tB - tA;
      });
  }, [myOrders]);

  const { todayDeliveriesCount, todayCashCollected } = useMemo(() => {
    let count = 0;
    let cash = 0;
    for (const order of pastDeliveries) {
      const refDate = order.deliveredAt ?? order.updatedAt ?? order.createdAt;
      if (isToday(refDate)) {
        count += 1;
        if (typeof order.cashCollected === 'number' && Number.isFinite(order.cashCollected)) {
          cash += order.cashCollected;
        } else if (order.cashCollected === true) {
          cash += getOrderTotal(order);
        }
      }
    }
    return { todayDeliveriesCount: count, todayCashCollected: cash };
  }, [pastDeliveries]);

  const acceptOrder = useCallback(
    async (order: OrderRecord) => {
      if (!user) throw new Error('You must be signed in to accept an order.');
      const orderPath = `orders/${order.id}`;
      const orderRef = doc(db, 'orders', order.id);

      const riderIdentifier =
        riderProfile?.email?.trim().toLowerCase() ||
        user.email?.trim().toLowerCase() ||
        user.uid;
      const riderName =
        riderProfile?.name?.trim() ||
        user.displayName?.trim() ||
        user.email?.split('@')[0] ||
        'Rider';
      const riderPhoneVal = riderProfile?.phone?.trim() || '';

      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(orderRef);
          if (!snap.exists()) {
            throw new Error('This order no longer exists.');
          }
          const current = snap.data();
          if (current.status !== 'Packed') {
            throw new Error(
              `Order is no longer packed (current status: ${String(current.status)}).`
            );
          }
          if (current.riderId !== undefined && current.riderId !== null && current.riderId !== '') {
            throw new Error('This order has already been accepted by another rider.');
          }

          tx.update(orderRef, {
            riderId: riderIdentifier,
            riderName,
            riderPhone: riderPhoneVal,
          });
        });
      } catch (err) {
        const code = extractFirebaseCode(err);
        const message = err instanceof Error ? err.message : String(err);
        const info = buildFirestoreErrorInfo(err, OperationType.UPDATE, orderPath);
        console.error('Firestore Error: ', { code, message, info });
        throw new Error(
          formatFirebaseCodeAndMessage(err, 'Could not accept this delivery.')
        );
      }
    },
    [user, riderProfile]
  );

  const ensureOrderOtp = useCallback(
    async (order: OrderRecord): Promise<EnsureOtpResult> => {
      const existingFromSnapshot = getOrderOtpInfo(order);
      if (existingFromSnapshot.value) {
        return {
          otp: existingFromSnapshot.value,
          fieldName: existingFromSnapshot.fieldName || 'deliveryOtp',
          isFallback: Boolean(fallbackOtps[order.id]),
        };
      }

      const orderPath = `orders/${order.id}`;
      const orderRef = doc(db, 'orders', order.id);

      let latestData: Record<string, unknown> | undefined;
      try {
        const freshSnap = await getDoc(orderRef);
        if (freshSnap.exists()) {
          latestData = freshSnap.data() as Record<string, unknown>;
          const existingFresh = extractOtpFromData(latestData);
          if (existingFresh.value) {
            return {
              otp: existingFresh.value,
              fieldName: existingFresh.fieldName || 'deliveryOtp',
              isFallback: Boolean(fallbackOtps[order.id]),
            };
          }
        }
      } catch (err) {
        const code = extractFirebaseCode(err);
        const message = err instanceof Error ? err.message : String(err);
        console.error('Firestore OTP read error:', { code, message, path: orderPath });
      }

      const fallbackOtp = fallbackOtps[order.id] || generateFallbackOtp();
      setFallbackOtps((prev) =>
        prev[order.id] === fallbackOtp ? prev : { ...prev, [order.id]: fallbackOtp }
      );

      try {
        await updateDoc(orderRef, {
          deliveryOtp: fallbackOtp,
        });
        return {
          otp: fallbackOtp,
          fieldName: 'deliveryOtp',
          isFallback: true,
        };
      } catch (err) {
        const code = extractFirebaseCode(err);
        const message = err instanceof Error ? err.message : String(err);
        console.error('Firestore fallback OTP write error:', {
          code,
          message,
          path: orderPath,
        });
        return {
          otp: fallbackOtp,
          fieldName: 'deliveryOtp',
          isFallback: true,
          saveError: formatFirebaseCodeAndMessage(
            err,
            'Could not save fallback OTP to Firestore.'
          ),
        };
      }
    },
    [fallbackOtps]
  );

  const markOutForDelivery = useCallback(
    async (order: OrderRecord) => {
      const orderPath = `orders/${order.id}`;
      const orderRef = doc(db, 'orders', order.id);

      let hasExistingOtp = Boolean(getOrderOtpInfo(order).value);
      if (!hasExistingOtp) {
        try {
          const freshSnap = await getDoc(orderRef);
          if (freshSnap.exists()) {
            const freshOtp = extractOtpFromData(
              freshSnap.data() as Record<string, unknown>
            );
            hasExistingOtp = Boolean(freshOtp.value);
          }
        } catch (readErr) {
          const code = extractFirebaseCode(readErr);
          const message =
            readErr instanceof Error ? readErr.message : String(readErr);
          console.error('Firestore OTP check before dispatch failed:', {
            code,
            message,
            path: orderPath,
          });
        }
      }

      const payload: {
        status: string;
        deliveryOtp?: string;
      } = {
        status: 'Out for Delivery',
      };

      let generatedFallback: string | null = null;
      if (!hasExistingOtp) {
        generatedFallback = fallbackOtps[order.id] || generateFallbackOtp();
        payload.deliveryOtp = generatedFallback;
      }

      try {
        await updateDoc(orderRef, payload);
        if (generatedFallback) {
          setFallbackOtps((prev) => ({ ...prev, [order.id]: generatedFallback! }));
        }
      } catch (err) {
        const code = extractFirebaseCode(err);
        const message = err instanceof Error ? err.message : String(err);
        console.error('Firestore Out for Delivery update failed:', {
          code,
          message,
          path: orderPath,
        });

        // If rules rejected writing fallback deliveryOtp, retry status-only update and surface exact error if that also fails
        if (generatedFallback && code === 'permission-denied') {
          try {
            await updateDoc(orderRef, { status: 'Out for Delivery' });
            return;
          } catch (retryErr) {
            const retryCode = extractFirebaseCode(retryErr);
            const retryMsg =
              retryErr instanceof Error ? retryErr.message : String(retryErr);
            console.error('Firestore status-only update failed:', {
              code: retryCode,
              message: retryMsg,
              path: orderPath,
            });
            throw new Error(
              formatFirebaseCodeAndMessage(
                retryErr,
                'Could not update order to Out for Delivery.'
              )
            );
          }
        }

        throw new Error(
          formatFirebaseCodeAndMessage(
            err,
            'Could not update order to Out for Delivery.'
          )
        );
      }
    },
    [fallbackOtps]
  );

  const markDelivered = useCallback(
    async (
      order: OrderRecord,
      cashCollectedAmount?: number,
      options?: MarkDeliveredOptions
    ) => {
      const orderPath = `orders/${order.id}`;
      const orderRef = doc(db, 'orders', order.id);

      const enteredOtp = options?.otpInput?.trim() ?? '';
      let orderOtp = getOrderOtpInfo(order).value || options?.expectedOtp?.trim() || '';

      if (!orderOtp) {
        try {
          const freshSnap = await getDoc(orderRef);
          if (freshSnap.exists()) {
            orderOtp = extractOtpFromData(
              freshSnap.data() as Record<string, unknown>
            ).value;
          }
        } catch (readErr) {
          const code = extractFirebaseCode(readErr);
          const message =
            readErr instanceof Error ? readErr.message : String(readErr);
          console.error('Firestore OTP fetch failed during delivery:', {
            code,
            message,
            path: orderPath,
          });
        }
      }

      if (orderOtp) {
        if (!enteredOtp) {
          throw new Error('Enter the delivery OTP before marking as delivered.');
        }
        if (enteredOtp.toLowerCase() !== orderOtp.toLowerCase()) {
          throw new Error(
            'Incorrect OTP. Please confirm the delivery OTP with the customer.'
          );
        }
      }

      const payload: {
        status: string;
        deliveredAt: ReturnType<typeof serverTimestamp>;
        cashCollected?: number;
        otpVerified?: boolean;
        otpVerifiedAt?: ReturnType<typeof serverTimestamp>;
        deliveryOtp?: string;
      } = {
        status: 'Delivered',
        deliveredAt: serverTimestamp(),
      };

      if (orderOtp) {
        payload.otpVerified = true;
        payload.otpVerifiedAt = serverTimestamp();
        if (!getOrderOtpInfo(order).value && fallbackOtps[order.id]) {
          payload.deliveryOtp = fallbackOtps[order.id];
        }
      }

      if (
        typeof cashCollectedAmount === 'number' &&
        Number.isFinite(cashCollectedAmount)
      ) {
        payload.cashCollected = cashCollectedAmount;
      }

      try {
        await updateDoc(orderRef, payload);
      } catch (err) {
        const code = extractFirebaseCode(err);
        const message = err instanceof Error ? err.message : String(err);
        console.error('Firestore Delivered update failed:', {
          code,
          message,
          path: orderPath,
          payloadKeys: Object.keys(payload),
        });
        throw new Error(
          formatFirebaseCodeAndMessage(err, 'Could not mark order as Delivered.')
        );
      }
    },
    [fallbackOtps]
  );

  return {
    availableOrders,
    activeDeliveries,
    pastDeliveries,
    todayDeliveriesCount,
    todayCashCollected,
    availableLoading,
    myOrdersLoading,
    availableError,
    myOrdersError,
    fallbackOtps,
    retryOrders,
    acceptOrder,
    ensureOrderOtp,
    markOutForDelivery,
    markDelivered,
  };
}
