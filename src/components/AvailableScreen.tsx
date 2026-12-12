import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, MapPin, Package, RefreshCw } from 'lucide-react';
import {
  formatDateTime,
  formatINR,
  getOrderArea,
  getOrderDisplayId,
  getOrderItemCount,
  getOrderPaymentMethod,
  getOrderTotal,
  isCashOnDelivery,
  type OrderRecord,
} from '../types';

interface AvailableScreenProps {
  orders: OrderRecord[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onAcceptOrder: (order: OrderRecord) => Promise<void>;
  onAcceptedNavigate: () => void;
}

export const AvailableScreen: React.FC<AvailableScreenProps> = ({
  orders,
  loading,
  error,
  onRetry,
  onAcceptOrder,
  onAcceptedNavigate,
}) => {
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acceptedFeedback, setAcceptedFeedback] = useState<string | null>(null);

  const handleAccept = async (order: OrderRecord) => {
    setActionError(null);
    setAcceptedFeedback(null);
    setAcceptingId(order.id);
    try {
      await onAcceptOrder(order);
      setAcceptedFeedback(`Order #${getOrderDisplayId(order)} assigned to you.`);
      setTimeout(() => {
        onAcceptedNavigate();
      }, 450);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to accept order.');
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Available deliveries</h2>
          <p className="text-sm text-slate-500">
            Packed orders ready for pickup
          </p>
        </div>
        {!loading && !error && (
          <span className="text-sm font-semibold text-emerald-700 tabular-nums shrink-0">
            {orders.length} {orders.length === 1 ? 'order' : 'orders'}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-sm text-red-800"
        >
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Could not load available orders</p>
            <p className="mt-0.5 leading-snug">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 min-h-[40px] px-4 py-2 rounded-xl bg-red-100 hover:bg-red-200 text-red-900 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-sm text-red-800"
        >
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1">{actionError}</div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-xs font-semibold text-red-700 underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {acceptedFeedback && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{acceptedFeedback}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="bg-white rounded-2xl border border-slate-200 p-5 animate-pulse space-y-4"
            >
              <div className="h-5 bg-slate-200 rounded w-1/3" />
              <div className="h-4 bg-slate-100 rounded w-2/3" />
              <div className="h-12 bg-slate-100 rounded-xl w-full" />
            </div>
          ))}
        </div>
      ) : orders.length === 0 && !error ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <Package className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900 mb-1">
            No packed orders right now
          </h3>
          <p className="text-sm text-slate-500 max-w-xs mx-auto">
            New orders appear here automatically as soon as the store marks them Packed.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {orders.map((order) => {
            const displayId = getOrderDisplayId(order);
            const area = getOrderArea(order);
            const itemCount = getOrderItemCount(order);
            const total = getOrderTotal(order);
            const paymentMethod = getOrderPaymentMethod(order);
            const cod = isCashOnDelivery(order);
            const isBusy = acceptingId === order.id;

            return (
              <article
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono-num text-sm font-semibold text-slate-900">
                        Order #{displayId}
                      </p>
                      <div className="flex items-center gap-1.5 text-sm text-slate-600 mt-1">
                        <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="font-medium text-slate-800">{area}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono-num text-lg font-bold text-slate-900">
                        {formatINR(total)}
                      </p>
                      <p className="text-xs font-medium text-slate-500">
                        {cod ? 'Cash on delivery' : paymentMethod}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
                    <span>
                      {itemCount} {itemCount === 1 ? 'item' : 'items'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Status: {order.status}</span>
                    {order.createdAt ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTime(order.createdAt)}</span>
                      </>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleAccept(order)}
                  disabled={acceptingId !== null}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
                >
                  {isBusy ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Accepting...</span>
                    </>
                  ) : (
                    <span>Accept delivery</span>
                  )}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
