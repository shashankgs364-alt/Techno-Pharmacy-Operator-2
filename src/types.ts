import type { Timestamp } from 'firebase/firestore';

export const OWNER_EMAIL = 'shashankgs364@gmail.com';

export type OrderStatus = 'Packed' | 'Out for Delivery' | 'Delivered' | string;

export interface RiderProfile {
  id: string;
  email: string;
  name: string;
  phone: string;
  vehicleNumber: string;
  active: boolean;
  online: boolean;
  uid?: string | null;
  createdAt?: Timestamp | Date | unknown;
  updatedAt?: Timestamp | Date | unknown;
}

export function isRiderRecordActive(data: Record<string, unknown>): boolean {
  const val = data.active;
  if (typeof val === 'boolean') return val === true;
  if (typeof val === 'string') return val.trim().toLowerCase() === 'active';
  const statusVal = data.status;
  if (typeof statusVal === 'string') return statusVal.trim().toLowerCase() === 'active';
  return false;
}

export interface OrderItemRaw {
  name?: string;
  productName?: string;
  title?: string;
  medicineName?: string;
  quantity?: number;
  qty?: number;
  count?: number;
  price?: number;
  unitPrice?: number;
  mrp?: number;
  total?: number;
  [key: string]: unknown;
}

export interface OrderAddressObject {
  line1?: string;
  line2?: string;
  street?: string;
  area?: string;
  locality?: string;
  landmark?: string;
  city?: string;
  state?: string;
  pincode?: string;
  zip?: string;
  fullAddress?: string;
  [key: string]: unknown;
}

export interface OrderRecord {
  id: string;
  orderId?: string;
  orderNumber?: string;
  userId?: string;
  customerId?: string;
  uid?: string;
  customerName?: string;
  name?: string;
  userName?: string;
  customerPhone?: string;
  phone?: string;
  mobile?: string;
  contactPhone?: string;
  address?: string | OrderAddressObject;
  deliveryAddress?: string | OrderAddressObject;
  shippingAddress?: string | OrderAddressObject;
  customerAddress?: string | OrderAddressObject;
  area?: string;
  deliveryArea?: string;
  locality?: string;
  notes?: string;
  deliveryNotes?: string;
  instructions?: string;
  note?: string;
  items?: OrderItemRaw[];
  orderItems?: OrderItemRaw[];
  products?: OrderItemRaw[];
  itemCount?: number;
  total?: number;
  totalAmount?: number;
  amount?: number;
  grandTotal?: number;
  paymentMethod?: string;
  paymentMode?: string;
  paymentType?: string;
  paymentStatus?: string;
  status: OrderStatus;
  riderId?: string | null;
  riderName?: string | null;
  riderPhone?: string | null;
  deliveredAt?: Timestamp | Date | number | string | null;
  cashCollected?: number | boolean | null;
  deliveryOtp?: string | number | null;
  otp?: string | number | null;
  deliveryOTP?: string | number | null;
  orderOtp?: string | number | null;
  verificationOtp?: string | number | null;
  verificationCode?: string | number | null;
  deliveryCode?: string | number | null;
  pin?: string | number | null;
  otpVerified?: boolean | null;
  otpVerifiedAt?: Timestamp | Date | number | string | null;
  createdAt?: Timestamp | Date | number | string | null;
  updatedAt?: Timestamp | Date | number | string | null;
  customer?: {
    name?: string;
    phone?: string;
    address?: string | OrderAddressObject;
  };
  delivery?: {
    otp?: string | number | null;
    deliveryOtp?: string | number | null;
    code?: string | number | null;
    [key: string]: unknown;
  };
  verification?: {
    otp?: string | number | null;
    code?: string | number | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface OrderOtpInfo {
  value: string;
  fieldName: string | null;
}

const OTP_CANDIDATE_FIELDS = [
  'deliveryOtp',
  'otp',
  'deliveryOTP',
  'orderOtp',
  'verificationOtp',
  'verificationCode',
  'deliveryCode',
  'pin',
] as const;

function normalizeOtpValue(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(Math.trunc(raw));
  return '';
}

export function extractOtpFromData(data: Record<string, unknown> | null | undefined): OrderOtpInfo {
  if (!data) return { value: '', fieldName: null };

  for (const field of OTP_CANDIDATE_FIELDS) {
    const normalized = normalizeOtpValue(data[field]);
    if (normalized) {
      return { value: normalized, fieldName: field };
    }
  }

  const nestedSources: Array<{ parent: string; keys: string[] }> = [
    { parent: 'delivery', keys: ['deliveryOtp', 'otp', 'code'] },
    { parent: 'verification', keys: ['otp', 'code'] },
  ];

  for (const source of nestedSources) {
    const nested = data[source.parent];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      const nestedRecord = nested as Record<string, unknown>;
      for (const key of source.keys) {
        const normalized = normalizeOtpValue(nestedRecord[key]);
        if (normalized) {
          return { value: normalized, fieldName: `${source.parent}.${key}` };
        }
      }
    }
  }

  return { value: '', fieldName: null };
}

export function getOrderOtpInfo(order: OrderRecord): OrderOtpInfo {
  return extractOtpFromData(order as Record<string, unknown>);
}

export function getOrderDisplayId(order: OrderRecord): string {
  const raw = order.orderId || order.orderNumber || order.id;
  return String(raw);
}

export function formatAddressObject(addr: unknown): string {
  if (!addr) return '';
  if (typeof addr === 'string') return addr.trim();
  if (typeof addr === 'object') {
    const obj = addr as OrderAddressObject;
    if (typeof obj.fullAddress === 'string' && obj.fullAddress.trim()) {
      return obj.fullAddress.trim();
    }
    const parts = [
      obj.line1 || obj.street,
      obj.line2,
      obj.landmark ? `Near ${obj.landmark}` : undefined,
      obj.area || obj.locality,
      obj.city,
      obj.state,
      obj.pincode || obj.zip,
    ]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .map((p) => p.trim());
    return parts.join(', ');
  }
  return '';
}

export function getOrderFullAddress(order: OrderRecord): string {
  const candidates = [
    order.address,
    order.deliveryAddress,
    order.shippingAddress,
    order.customerAddress,
    order.customer?.address,
  ];
  for (const candidate of candidates) {
    const formatted = formatAddressObject(candidate);
    if (formatted) return formatted;
  }
  return 'Address not provided';
}

export function getOrderArea(order: OrderRecord): string {
  const direct = order.area || order.deliveryArea || order.locality;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();

  for (const candidate of [order.address, order.deliveryAddress, order.shippingAddress]) {
    if (candidate && typeof candidate === 'object') {
      const obj = candidate as OrderAddressObject;
      const areaVal = obj.area || obj.locality || obj.city;
      if (typeof areaVal === 'string' && areaVal.trim()) return areaVal.trim();
    }
  }

  const full = getOrderFullAddress(order);
  if (full && full !== 'Address not provided') {
    const segments = full.split(',').map((s) => s.trim()).filter(Boolean);
    if (segments.length >= 2) return segments[segments.length - 2];
    if (segments.length === 1) return segments[0];
  }
  return 'Local Area';
}

export function getOrderCustomerName(order: OrderRecord): string {
  const name =
    order.customerName ||
    order.customer?.name ||
    order.name ||
    order.userName;
  return typeof name === 'string' && name.trim() ? name.trim() : 'Customer';
}

export function getOrderCustomerPhone(order: OrderRecord): string {
  const phone =
    order.customerPhone ||
    order.customer?.phone ||
    order.phone ||
    order.mobile ||
    order.contactPhone;
  return typeof phone === 'string' ? phone.trim() : '';
}

export function getOrderNotes(order: OrderRecord): string {
  const notes = order.notes || order.deliveryNotes || order.instructions || order.note;
  return typeof notes === 'string' ? notes.trim() : '';
}

export function getOrderItems(order: OrderRecord): OrderItemRaw[] {
  if (Array.isArray(order.items)) return order.items;
  if (Array.isArray(order.orderItems)) return order.orderItems;
  if (Array.isArray(order.products)) return order.products;
  return [];
}

export function getOrderItemCount(order: OrderRecord): number {
  const items = getOrderItems(order);
  if (items.length > 0) {
    const summed = items.reduce((sum, item) => {
      const q = Number(item.quantity ?? item.qty ?? item.count ?? 1);
      return sum + (Number.isFinite(q) && q > 0 ? q : 1);
    }, 0);
    if (summed > 0) return summed;
  }
  if (typeof order.itemCount === 'number' && Number.isFinite(order.itemCount)) {
    return order.itemCount;
  }
  return 0;
}

export function getOrderTotal(order: OrderRecord): number {
  const raw = order.total ?? order.totalAmount ?? order.grandTotal ?? order.amount ?? 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getOrderPaymentMethod(order: OrderRecord): string {
  const method = order.paymentMethod || order.paymentMode || order.paymentType || order.paymentStatus;
  if (typeof method === 'string' && method.trim()) return method.trim();
  return 'Cash on Delivery';
}

export function isCashOnDelivery(order: OrderRecord): boolean {
  const method = getOrderPaymentMethod(order).toLowerCase();
  return (
    method.includes('cod') ||
    method.includes('cash') ||
    method.includes('pay on delivery')
  );
}

export function toDateValue(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val === 'number') return new Date(val);
  if (typeof val === 'string') {
    const parsed = new Date(val);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof val === 'object' && val !== null) {
    const maybeTs = val as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      return maybeTs.toDate();
    }
    if (typeof maybeTs.seconds === 'number') {
      return new Date(maybeTs.seconds * 1000);
    }
  }
  return null;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

export function formatDateTime(val: unknown): string {
  const date = toDateValue(val);
  if (!date) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function isToday(val: unknown): boolean {
  const date = toDateValue(val);
  if (!date) return false;
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}
