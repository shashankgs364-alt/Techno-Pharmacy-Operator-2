import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react';
import {
  formatINR,
  getOrderCustomerName,
  getOrderCustomerPhone,
  getOrderDisplayId,
  getOrderFullAddress,
  getOrderItems,
  getOrderNotes,
  getOrderOtpInfo,
  getOrderPaymentMethod,
  getOrderTotal,
  isCashOnDelivery,
  type OrderRecord,
} from '../types';
import type { EnsureOtpResult, MarkDeliveredOptions } from '../hooks/useOrders';

interface MyDeliveriesScreenProps {
  orders: OrderRecord[];
  loading: boolean;
  error: string | null;
  fallbackOtps: Record<string, string>;
  onRetry: () => void;
  onEnsureOrderOtp: (order: OrderRecord) => Promise<EnsureOtpResult>;
  onMarkOutForDelivery: (order: OrderRecord) => Promise<void>;
  onMarkDelivered: (
    order: OrderRecord,
    cashCollectedAmount?: number,
    options?: MarkDeliveredOptions
  ) => Promise<void>;
}

export const MyDeliveriesScreen: React.FC<MyDeliveriesScreenProps> = ({
  orders,
  loading,
  error,
  fallbackOtps,
  onRetry,
  onEnsureOrderOtp,
  onMarkOutForDelivery,
  onMarkDelivered,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmOrder, setConfirmOrder] = useState<OrderRecord | null>(null);
  const [cashInput, setCashInput] = useState<string>('');
  const [otpInput, setOtpInput] = useState<string>('');
  const [expectedOtp, setExpectedOtp] = useState<string>('');
  const [otpChecking, setOtpChecking] = useState<boolean>(false);
  const [otpIsFallback, setOtpIsFallback] = useState<boolean>(false);
  const [otpSaveError, setOtpSaveError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const handleOutForDelivery = async (order: OrderRecord) => {
    setActionError(null);
    setBusyId(order.id);
    try {
      await onMarkOutForDelivery(order);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update delivery status.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const openDeliverConfirmation = (order: OrderRecord) => {
    setActionError(null);
    setModalError(null);
    setOtpSaveError(null);
    const total = getOrderTotal(order);
    setCashInput(String(total));
    setOtpInput('');
    setConfirmOrder(order);

    const existingOtp = getOrderOtpInfo(order);
    if (existingOtp.value) {
      setExpectedOtp(existingOtp.value);
      setOtpIsFallback(Boolean(fallbackOtps[order.id]));
      setOtpChecking(false);
      return;
    }

    setExpectedOtp('');
    setOtpIsFallback(false);
    setOtpChecking(true);

    onEnsureOrderOtp(order)
      .then((res) => {
        setExpectedOtp(res.otp);
        setOtpIsFallback(res.isFallback);
        if (res.saveError) {
          setOtpSaveError(res.saveError);
        }
      })
      .catch((err) => {
        setModalError(
          err instanceof Error ? err.message : 'Failed to load order OTP.'
        );
      })
      .finally(() => {
        setOtpChecking(false);
      });
  };

  const handleConfirmDelivered = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmOrder) return;

    const cod = isCashOnDelivery(confirmOrder);
    let cashAmount: number | undefined;

    if (cod) {
      const parsed = Number(cashInput);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setModalError('Enter a valid cash amount collected in rupees.');
        return;
      }
      cashAmount = parsed;
    }

    const trimmedOtp = otpInput.trim();
    const resolvedOtp = expectedOtp || getOrderOtpInfo(confirmOrder).value;

    if (!trimmedOtp) {
      setModalError('Enter the delivery OTP to complete this order.');
      return;
    }

    if (resolvedOtp && trimmedOtp.toLowerCase() !== resolvedOtp.toLowerCase()) {
      setModalError(
        'Incorrect OTP. Please confirm the delivery OTP with the customer.'
      );
      return;
    }

    setActionError(null);
    setModalError(null);
    setBusyId(confirmOrder.id);
    try {
      await onMarkDelivered(confirmOrder, cashAmount, {
        otpInput: trimmedOtp,
        expectedOtp: resolvedOtp,
      });
      setConfirmOrder(null);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to complete delivery.';
      setModalError(msg);
      setActionError(msg);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">My deliveries</h2>
          <p className="text-sm text-slate-500">
            Active orders assigned to you
          </p>
        </div>
        {!loading && !error && (
          <span className="text-sm font-semibold text-emerald-700 tabular-nums shrink-0">
            {orders.length} active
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
            <p className="font-semibold">Could not load your deliveries</p>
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

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="bg-white rounded-2xl border border-slate-200 p-5 animate-pulse space-y-4"
            >
              <div className="h-5 bg-slate-200 rounded w-1/3" />
              <div className="h-4 bg-slate-100 rounded w-3/4" />
              <div className="h-20 bg-slate-100 rounded-xl w-full" />
              <div className="h-12 bg-slate-100 rounded-xl w-full" />
            </div>
          ))}
        </div>
      ) : orders.length === 0 && !error ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <Truck className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900 mb-1">
            No active deliveries
          </h3>
          <p className="text-sm text-slate-500 max-w-xs mx-auto">
            Accept a packed order from the Available tab to view customer details and start delivery.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {orders.map((order) => {
            const displayId = getOrderDisplayId(order);
            const customerName = getOrderCustomerName(order);
            const customerPhone = getOrderCustomerPhone(order);
            const fullAddress = getOrderFullAddress(order);
            const notes = getOrderNotes(order);
            const items = getOrderItems(order);
            const total = getOrderTotal(order);
            const cod = isCashOnDelivery(order);
            const paymentMethod = getOrderPaymentMethod(order);
            const isOutForDelivery = order.status === 'Out for Delivery';
            const isBusy = busyId === order.id;

            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              fullAddress
            )}`;

            return (
              <article
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  {/* Top row: Order ID, status & amount */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono-num text-xs font-semibold text-slate-500">
                        Order #{displayId}
                      </p>
                      <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                        {customerName}
                      </h3>
                      <p className="text-xs font-semibold text-emerald-700 mt-0.5 flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 shrink-0" />
                        <span>{order.status}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-medium text-slate-500">
                        {cod ? 'Collect cash' : 'Paid online'}
                      </p>
                      <p className="font-mono-num text-xl font-bold text-slate-900">
                        {cod ? formatINR(total) : formatINR(0)}
                      </p>
                      {!cod && (
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {paymentMethod} · {formatINR(total)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Customer phone & full address */}
                  <div className="space-y-2.5 pt-3 border-t border-slate-100 text-sm">
                    <div className="flex items-start gap-2.5">
                      <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <p className="text-slate-700 leading-snug">{fullAddress}</p>
                    </div>

                    {customerPhone && (
                      <div className="flex items-center gap-2.5">
                        <Phone className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="font-mono-num text-slate-800 font-medium">
                          {customerPhone}
                        </span>
                      </div>
                    )}

                    {notes && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200/80 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
                        <span className="font-semibold">Note: </span>
                        {notes}
                      </div>
                    )}
                  </div>

                  {/* Items list */}
                  <div className="pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 mb-2">
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>
                        Order items ({items.length > 0 ? items.length : order.itemCount ?? 0})
                      </span>
                    </div>
                    {items.length > 0 ? (
                      <ul className="space-y-1.5 text-sm">
                        {items.map((item, idx) => {
                          const itemName =
                            item.name ||
                            item.productName ||
                            item.medicineName ||
                            item.title ||
                            `Item ${idx + 1}`;
                          const qty = item.quantity ?? item.qty ?? item.count ?? 1;
                          const price = item.total ?? item.price ?? item.unitPrice ?? item.mrp;
                          return (
                            <li
                              key={`${order.id}-item-${idx}`}
                              className="flex items-baseline justify-between gap-2 text-slate-700"
                            >
                              <span className="truncate">
                                <span className="font-mono-num font-semibold text-slate-900">
                                  {qty}×
                                </span>{' '}
                                {String(itemName)}
                              </span>
                              {typeof price === 'number' && Number.isFinite(price) && (
                                <span className="font-mono-num text-xs text-slate-500 shrink-0">
                                  {formatINR(price)}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Item breakdown not attached on order.
                      </p>
                    )}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-2 gap-2.5">
                    {customerPhone ? (
                      <a
                        href={`tel:${customerPhone.replace(/\s+/g, '')}`}
                        className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Phone className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>Call customer</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-100 text-slate-400 font-semibold text-sm flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>No phone</span>
                      </button>
                    )}

                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <Navigation className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>Open in Maps</span>
                    </a>
                  </div>

                  {!isOutForDelivery ? (
                    <button
                      type="button"
                      onClick={() => handleOutForDelivery(order)}
                      disabled={isBusy}
                      className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
                    >
                      {isBusy ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Updating status...</span>
                        </>
                      ) : (
                        <>
                          <Truck className="w-4 h-4" />
                          <span>Out for delivery</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openDeliverConfirmation(order)}
                      disabled={isBusy}
                      className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Delivered</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Delivery Confirmation & Cash Collected Modal */}
      {confirmOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delivery-title"
        >
          <div className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 p-6 pb-8 sm:pb-6">
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-4 sm:hidden" />

            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3
                  id="confirm-delivery-title"
                  className="text-lg font-bold text-slate-900"
                >
                  {isCashOnDelivery(confirmOrder)
                    ? `Cash collected ${formatINR(Number(cashInput) || getOrderTotal(confirmOrder))}`
                    : 'Confirm delivery'}
                </h3>
                <p className="text-sm text-slate-500 mt-0.5">
                  Order #{getOrderDisplayId(confirmOrder)} · {getOrderCustomerName(confirmOrder)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOrder(null)}
                aria-label="Close confirmation"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelivered} className="space-y-4">
              {modalError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border border-red-200 p-3 flex items-start gap-2.5 text-xs text-red-900 break-words"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              {isCashOnDelivery(confirmOrder) ? (
                <div>
                  <label
                    htmlFor="cash-collected-input"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Confirm cash collected (₹)
                  </label>
                  <input
                    id="cash-collected-input"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    className="w-full min-h-[50px] px-4 rounded-xl border border-slate-300 font-mono-num text-lg font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    required
                  />
                  <p className="text-xs text-slate-500 mt-1.5">
                    Order total: {formatINR(getOrderTotal(confirmOrder))}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-slate-600 bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                  Payment method is <span className="font-semibold text-slate-900">{getOrderPaymentMethod(confirmOrder)}</span>. Confirm that the medicines were handed over to the customer.
                </p>
              )}

              <div>
                <label
                  htmlFor="delivery-otp-input"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Delivery OTP
                </label>
                <input
                  id="delivery-otp-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={12}
                  value={otpInput}
                  onChange={(e) => {
                    setOtpInput(e.target.value);
                    if (modalError) setModalError(null);
                  }}
                  placeholder={otpChecking ? 'Checking order OTP...' : 'Enter OTP from customer'}
                  disabled={otpChecking}
                  className="w-full min-h-[50px] px-4 rounded-xl border border-slate-300 font-mono-num text-lg font-bold tracking-widest text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 disabled:bg-slate-50"
                  required
                />
                {otpChecking ? (
                  <p className="text-xs text-slate-500 mt-1.5">
                    Reading OTP from the order...
                  </p>
                ) : otpIsFallback && expectedOtp ? (
                  <div className="mt-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                    <p>
                      Order had no OTP. Fallback OTP:{' '}
                      <span className="font-mono-num font-bold tracking-wider">
                        {expectedOtp}
                      </span>
                    </p>
                    {otpSaveError && (
                      <p className="mt-1 text-red-700 font-mono break-words">
                        Could not save fallback OTP: {otpSaveError}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 mt-1.5">
                    Ask the customer for the delivery OTP.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmOrder(null)}
                  className="min-h-[48px] px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === confirmOrder.id || otpChecking}
                  className="min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  {busyId === confirmOrder.id ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : isCashOnDelivery(confirmOrder) ? (
                    <span>Confirm {formatINR(Number(cashInput) || 0)}</span>
                  ) : (
                    <span>Mark delivered</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
