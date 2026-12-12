import React from 'react';
import { AlertCircle, CheckCircle2, History, RefreshCw } from 'lucide-react';
import {
  formatDateTime,
  formatINR,
  getOrderArea,
  getOrderCustomerName,
  getOrderDisplayId,
  getOrderTotal,
  type OrderRecord,
} from '../types';

interface HistoryScreenProps {
  orders: OrderRecord[];
  todayDeliveriesCount: number;
  todayCashCollected: number;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export const HistoryScreen: React.FC<HistoryScreenProps> = ({
  orders,
  todayDeliveriesCount,
  todayCashCollected,
  loading,
  error,
  onRetry,
}) => {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Delivery history</h2>
        <p className="text-sm text-slate-500">
          Completed orders & today&apos;s summary
        </p>
      </div>

      {/* Today's summary */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">
            Today&apos;s deliveries
          </p>
          <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {todayDeliveriesCount}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">
            Cash collected today
          </p>
          <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
            {formatINR(todayCashCollected)}
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-sm text-red-800"
        >
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Could not load delivery history</p>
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

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="bg-white rounded-2xl border border-slate-200 p-4 animate-pulse space-y-2.5"
            >
              <div className="h-4 bg-slate-200 rounded w-1/3" />
              <div className="h-3.5 bg-slate-100 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : orders.length === 0 && !error ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <History className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900 mb-1">
            No completed deliveries yet
          </h3>
          <p className="text-sm text-slate-500 max-w-xs mx-auto">
            Completed orders and collected cash totals will appear here.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {orders.map((order) => {
            const displayId = getOrderDisplayId(order);
            const total = getOrderTotal(order);
            const deliveredDate = formatDateTime(
              order.deliveredAt ?? order.updatedAt ?? order.createdAt
            );
            const cashAmount =
              typeof order.cashCollected === 'number' &&
              Number.isFinite(order.cashCollected)
                ? order.cashCollected
                : order.cashCollected === true
                ? total
                : null;

            return (
              <div
                key={order.id}
                className="p-4 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <p className="font-mono-num text-sm font-semibold text-slate-900 truncate">
                      Order #{displayId}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 truncate">
                    {getOrderCustomerName(order)} · {getOrderArea(order)}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {deliveredDate}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className="font-mono-num text-base font-bold text-slate-900">
                    {formatINR(total)}
                  </p>
                  {cashAmount !== null ? (
                    <p className="text-xs font-medium text-emerald-700 tabular-nums">
                      Cash {formatINR(cashAmount)}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500">Prepaid</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
