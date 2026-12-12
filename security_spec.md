# Techno Pharmacy Rider - Security Specification

## 1. Data Invariants
1. **Rider Authorization**: A user is an approved rider only if `request.auth.token.email_verified == true` and a document exists at `/riders/{emailLower}` (or `/riders/{uid}` matching email) with `active == true`.
2. **Owner Authority**: Only `shashankgs364@gmail.com` (verified email) or an operator can create, activate, deactivate, or delete rider records in `/riders`.
3. **Order Assignment Atomicity & Exclusivity**: A rider can accept an order only when `status == 'Packed'` and no `riderId` is assigned yet. Acceptance sets `riderId == request.auth.uid`, `riderName`, and `riderPhone` without modifying any other order field.
4. **Strict Status Progression**: Rider updates on `orders` must strictly follow `Packed` -> `Out for Delivery` -> `Delivered`. Once `Delivered`, the order is terminally locked for riders.
5. **Rider Field Isolation**: Riders can only modify `status`, `riderId`, `riderName`, `riderPhone`, `deliveredAt`, and `cashCollected` on orders. Riders cannot cancel orders, edit items/totals, edit products, or read other customers' prescriptions.
6. **PII & Prescription Isolation**: `prescriptions`, `users/{userId}/prescriptions`, and other users' profiles cannot be read by riders.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unverified Rider Spoof**: `{ auth: { uid: "u1", token: { email: "rider@gmail.com", email_verified: false } } }` reading `/orders` -> DENIED.
2. **Deactivated Rider Accept**: Rider with `riders/rider@gmail.com.active == false` updating `/orders/ord1` -> DENIED.
3. **Self-Enrollment as Rider**: Non-owner authenticated user creating `/riders/hacker@gmail.com` with `{ active: true }` -> DENIED.
4. **Rider Self-Activation**: Approved rider updating own `/riders/rider@gmail.com` with `{ active: false }` or `{ name: "Hacked" }` -> DENIED (only `online`, `updatedAt`, `uid` allowed).
5. **Hijack Assigned Order**: Rider B updating `/orders/ord1` where `existing.riderId == "riderA"` -> DENIED.
6. **Order Cancellation by Rider**: Assigned rider updating `/orders/ord1` with `{ status: "Cancelled" }` -> DENIED.
7. **State Shortcutting**: Assigned rider updating `/orders/ord1` directly from `status: "Packed"` to `status: "Delivered"` -> DENIED.
8. **Modify Delivered Order**: Assigned rider updating `/orders/ord1` when `existing.status == "Delivered"` -> DENIED.
9. **Shadow Field Injection on Order**: Assigned rider updating `/orders/ord1` with `{ status: "Out for Delivery", total: 0 }` -> DENIED.
10. **Negative Cash Collected**: Assigned rider completing delivery with `{ status: "Delivered", deliveredAt: request.time, cashCollected: -500 }` -> DENIED.
11. **Cross-Customer Prescription Read**: Approved rider reading `/prescriptions/rx1` or `/users/cust1/prescriptions/rx1` -> DENIED.
12. **Product Catalog Tampering**: Approved rider updating `/products/med1` with `{ price: 1 }` -> DENIED.
