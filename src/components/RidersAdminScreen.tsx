import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Plus, RefreshCw, Users } from 'lucide-react';
import {
  buildFirestoreErrorInfo,
  db,
  getReadableErrorMessage,
  OperationType,
} from '../firebase';
import { isRiderRecordActive, type RiderProfile } from '../types';

export const RidersAdminScreen: React.FC = () => {
  const [riders, setRiders] = useState<RiderProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    const q = query(collection(db, 'riders'), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: RiderProfile[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          list.push({
            id: docSnap.id,
            email: String(data.email || docSnap.id).toLowerCase(),
            name: String(data.name || ''),
            phone: String(data.phone || ''),
            vehicleNumber: String(data.vehicleNumber || ''),
            active: isRiderRecordActive(data),
            online: data.online === true,
            uid: typeof data.uid === 'string' ? data.uid : null,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          });
        });
        list.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
        setRiders(list);
        setLoading(false);
      },
      (err) => {
        const info = buildFirestoreErrorInfo(err, OperationType.LIST, 'riders');
        console.error('Firestore Error: ', JSON.stringify(info));
        setLoadError(getReadableErrorMessage(err, 'Failed to load riders list.'));
        setLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const handleAddRider = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const trimmedVehicle = vehicleNumber.trim().toUpperCase();

    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setFormError('Enter a valid rider email address.');
      return;
    }
    if (trimmedName.length < 1 || trimmedName.length > 100) {
      setFormError('Enter the rider name (1–100 characters).');
      return;
    }
    if (trimmedPhone.length < 5 || trimmedPhone.length > 30) {
      setFormError('Enter a valid phone number.');
      return;
    }
    if (trimmedVehicle.length < 2 || trimmedVehicle.length > 30) {
      setFormError('Enter a valid vehicle number.');
      return;
    }

    setSubmitting(true);
    const riderPath = `riders/${normalizedEmail}`;
    try {
      const existingRider = riders.find((r) => r.id === normalizedEmail || r.email === normalizedEmail);
      if (existingRider) {
        await updateDoc(doc(db, 'riders', existingRider.id), {
          name: trimmedName,
          phone: trimmedPhone,
          vehicleNumber: trimmedVehicle,
          active: true,
          updatedAt: serverTimestamp(),
        });
        setFormSuccess(`Updated and activated ${trimmedName} (${normalizedEmail}).`);
      } else {
        await setDoc(doc(db, 'riders', normalizedEmail), {
          email: normalizedEmail,
          name: trimmedName,
          phone: trimmedPhone,
          vehicleNumber: trimmedVehicle,
          active: true,
          online: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFormSuccess(`Added ${trimmedName} (${normalizedEmail}) as an approved rider.`);
      }
      setEmail('');
      setName('');
      setPhone('');
      setVehicleNumber('');
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.WRITE, riderPath);
      console.error('Firestore Error: ', JSON.stringify(info));
      setFormError(getReadableErrorMessage(err, 'Could not add rider.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (rider: RiderProfile) => {
    setFormError(null);
    setFormSuccess(null);
    setTogglingId(rider.id);
    const riderPath = `riders/${rider.id}`;
    try {
      await updateDoc(doc(db, 'riders', rider.id), {
        active: !rider.active,
        ...(rider.active ? { online: false } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.UPDATE, riderPath);
      console.error('Firestore Error: ', JSON.stringify(info));
      setFormError(getReadableErrorMessage(err, 'Could not update rider status.'));
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Manage riders</h2>
        <p className="text-sm text-slate-500">
          Add approved riders by verified email or deactivate access
        </p>
      </div>

      {/* Add Rider Form */}
      <form
        onSubmit={handleAddRider}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
      >
        <h3 className="text-base font-bold text-slate-900">Add a rider</h3>

        {formError && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 p-3.5 flex items-start gap-2.5 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {formSuccess && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-start gap-2.5 text-sm text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{formSuccess}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="add-rider-email"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Rider email
            </label>
            <input
              id="add-rider-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="rider@gmail.com"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              required
            />
          </div>

          <div>
            <label
              htmlFor="add-rider-name"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Full name
            </label>
            <input
              id="add-rider-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ramesh Kumar"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              required
            />
          </div>

          <div>
            <label
              htmlFor="add-rider-phone"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Phone number
            </label>
            <input
              id="add-rider-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              required
            />
          </div>

          <div>
            <label
              htmlFor="add-rider-vehicle"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Vehicle number
            </label>
            <input
              id="add-rider-vehicle"
              type="text"
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              placeholder="KA-01-AB-1234"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-emerald-600"
              required
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          {submitting ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Saving rider...</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" />
              <span>Add rider</span>
            </>
          )}
        </button>
      </form>

      {/* Riders List */}
      {loadError && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-sm text-red-800"
        >
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="bg-white rounded-2xl border border-slate-200 p-4 animate-pulse h-20"
            />
          ))}
        </div>
      ) : riders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
            <Users className="w-6 h-6" />
          </div>
          <p className="text-base font-bold text-slate-900">No riders added yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Add your first delivery rider using the form above.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {riders.map((rider) => {
            const busy = togglingId === rider.id;
            return (
              <div
                key={rider.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-base font-bold text-slate-900 truncate">
                      {rider.name}
                    </p>
                    <span
                      className={`text-xs font-semibold ${
                        rider.active ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      · {rider.active ? (rider.online ? 'Active · Online' : 'Active') : 'Deactivated'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {rider.email}
                  </p>
                  <p className="font-mono-num text-xs text-slate-600 mt-1">
                    {rider.phone} · {rider.vehicleNumber}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleActive(rider)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl font-semibold text-sm transition-colors shrink-0 disabled:opacity-60 ${
                    rider.active
                      ? 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  {busy
                    ? 'Updating...'
                    : rider.active
                    ? 'Deactivate'
                    : 'Activate'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
