import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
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
  getReadableErrorMessage,
  OperationType,
} from '../firebase';
import {
  getOrderTotal,
  isToday,
  toDateValue,
  type OrderRecord,
  type RiderProfile,
} from '../types';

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
  retryOrders: () => void;
  acceptOrder: (order: OrderRecord) => Promise<void>;
  markOutForDelivery: (order: OrderRecord) => Promise<void>;
  markDelivered: (order: OrderRecord, cashCollectedAmount?: number) => Promise<void>;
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
  const [retryNonce, setRetryNonce] = useState(0);

  const uid = user?.uid ?? null;
  const rawEmail = user?.email?.trim() ?? '';
  const emailLower = rawEmail.toLowerCase();
  const riderProfileEmail = riderProfile?.email?.trim().toLowerCase() ?? '';
  const primaryRiderEmail = riderProfileEmail || emailLower;
  const riderPhone = riderProfile?.phone?.trim() ?? '';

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
          const info = buildFirestoreErrorInfo(err, OperationType.LIST, 'orders');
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
          const info = buildFirestoreErrorInfo(err, OperationType.LIST, 'orders');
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

  // Tertiary listener: orders assigned by riderPhone (if Operator app only set riderPhone)
  useEffect(() => {
    if (!uid || !isApproved || !riderPhone) {
      setMyOrdersByPhone({});
      return;
    }

    let unsubscribe: (() => void) | undefined;
    try {
      const phoneQuery = query(
        collection(db, 'orders'),
        where('riderPhone', '==', riderPhone),
        limit(100)
      );
      unsubscribe = onSnapshot(
        phoneQuery,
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
  }, [uid, isApproved, riderPhone, retryNonce]);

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
        const info = buildFirestoreErrorInfo(err, OperationType.UPDATE, orderPath);
        console.error('Firestore Error: ', JSON.stringify(info));
        throw new Error(
          getReadableErrorMessage(err, 'Could not accept this delivery.')
        );
      }
    },
    [user, riderProfile]
  );

  const markOutForDelivery = useCallback(async (order: OrderRecord) => {
    const orderPath = `orders/${order.id}`;
    const orderRef = doc(db, 'orders', order.id);
    try {
      await updateDoc(orderRef, {
        status: 'Out for Delivery',
      });
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.UPDATE, orderPath);
      console.error('Firestore Error: ', JSON.stringify(info));
      throw new Error(
        getReadableErrorMessage(err, 'Could not update order to Out for Delivery.')
      );
    }
  }, []);

  const markDelivered = useCallback(
    async (order: OrderRecord, cashCollectedAmount?: number) => {
      const orderPath = `orders/${order.id}`;
      const orderRef = doc(db, 'orders', order.id);
      const payload: {
        status: string;
        deliveredAt: ReturnType<typeof serverTimestamp>;
        cashCollected?: number;
      } = {
        status: 'Delivered',
        deliveredAt: serverTimestamp(),
      };

      if (typeof cashCollectedAmount === 'number' && Number.isFinite(cashCollectedAmount)) {
        payload.cashCollected = cashCollectedAmount;
      }

      try {
        await updateDoc(orderRef, payload);
      } catch (err) {
        const info = buildFirestoreErrorInfo(err, OperationType.UPDATE, orderPath);
        console.error('Firestore Error: ', JSON.stringify(info));
        throw new Error(
          getReadableErrorMessage(err, 'Could not mark order as Delivered.')
        );
      }
    },
    []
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
    retryOrders,
    acceptOrder,
    markOutForDelivery,
    markDelivered,
  };
}
