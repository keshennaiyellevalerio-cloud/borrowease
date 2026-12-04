import { useEffect, useMemo, useState } from 'react';
import { apiRequest, resolveMediaUrl } from '../services/api';

const FIXED_TIME_SLOTS = [
  { value: '08:00', label: '8:00 AM' },
  { value: '09:00', label: '9:00 AM' },
  { value: '10:00', label: '10:00 AM' },
  { value: '11:00', label: '11:00 AM' },
  { value: '12:00', label: '12:00 PM' },
  { value: '13:00', label: '1:00 PM' },
  { value: '14:00', label: '2:00 PM' },
  { value: '15:00', label: '3:00 PM' },
  { value: '16:00', label: '4:00 PM' },
  { value: '17:00', label: '5:00 PM' },
  { value: '18:00', label: '6:00 PM' },
  { value: '19:00', label: '7:00 PM' },
  { value: '20:00', label: '8:00 PM' },
  { value: '21:00', label: '9:00 PM' },
  { value: '22:00', label: '10:00 PM' },
  { value: '23:00', label: '11:00 PM' },
];

const TURNOVER_BUFFER_MS = 2 * 60 * 60 * 1000; // 2-hour buffer between bookings
const GRACE_HOURS = 3; // Up to 27 hours (24h + 3h) still counts as 1 rental day
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function buildMonthDays(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(year, monthIndex, day));
  }
  return cells;
}

function isDateBlocked(dayDate, bookedRanges, unavailableForBooking) {
  if (!dayDate) return false;
  if (unavailableForBooking) return true;
  const dayStart = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate(), 0, 0, 0).getTime();
  const dayEnd = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate(), 23, 59, 59).getTime();
  return (bookedRanges || []).some((range) => {
    const start = new Date(range.start_date).getTime();
    const end = new Date(range.end_date).getTime();
    return start <= dayEnd && end >= dayStart;
  });
}

function hasRangeOverlap(startIso, endIso, bookedRanges, bufferMs = TURNOVER_BUFFER_MS) {
  if (!startIso || !endIso || !bookedRanges?.length) return false;
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return false;
  return bookedRanges.some((r) => {
    const rs = new Date(r.start_date).getTime();
    const re = new Date(r.end_date).getTime();
    if (Number.isNaN(rs) || Number.isNaN(re)) return false;
    return s < re + bufferMs && e > rs - bufferMs;
  });
}

function toDateInputValue(dateObj) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;
}

function combineDateAndSlot(dateStr, slotStr) {
  if (!dateStr || !slotStr) return '';
  return `${dateStr}T${slotStr}:00`;
}

function computeRentalDays(startIso, endIso, graceHours = GRACE_HOURS) {
  if (!startIso || !endIso) return 0;
  const diffMs = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (Number.isNaN(diffMs) || diffMs <= 0) return 0;
  const dayMs = 24 * 60 * 60 * 1000;
  const graceMs = graceHours * 60 * 60 * 1000;
  if (diffMs <= dayMs + graceMs) return 1;
  return Math.max(1, Math.ceil((diffMs - graceMs) / dayMs));
}

function formatSlotSummary(dateStr, slotValue) {
  if (!dateStr || !slotValue) return '';
  const slotObj = FIXED_TIME_SLOTS.find((s) => s.value === slotValue);
  const dateObj = new Date(`${dateStr}T${slotValue}:00`);
  if (Number.isNaN(dateObj.getTime())) return `${dateStr} ${slotObj?.label || slotValue}`;
  const formattedDate = dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${formattedDate} · ${slotObj?.label || slotValue}`;
}

const PAYMENT_INSTRUCTIONS = {
  gcash: 'GCash · LENSORA Studio (0917-555-0194) — Include your full name in the transfer note.',
  maya: 'Maya · LENSORA Studio (0918-555-0142) — Send upfront slot payment & enter reference.',
  bank_transfer: 'BPI / UnionBank · LENSORA Gear Rental — Enter bank transfer reference after sending.',
  cash: 'Cash · Settle upfront deposit at LENSORA Studio or upon courier handoff.',
};

export default function GearModal({
  gearId,
  currentUser,
  shippingRates = [],
  onClose,
  onRequireAuth,
  onBookingCreated,
  onViewRentals,
}) {
  const [details, setDetails] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [loading, setLoading] = useState(false);

  const tomorrow = useMemo(() => new Date(Date.now() + 24 * 60 * 60 * 1000), []);
  const threeDaysLater = useMemo(() => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000), []);

  const safeShippingRates = useMemo(() => {
    if (Array.isArray(shippingRates)) return shippingRates;
    if (Array.isArray(shippingRates?.rates)) return shippingRates.rates;
    if (Array.isArray(shippingRates?.shipping_rates)) return shippingRates.shipping_rates;
    return [];
  }, [shippingRates]);

  const deliveryOptions = useMemo(
    () => safeShippingRates.filter((r) => Number(r.fee_amount) > 0),
    [safeShippingRates]
  );

  const [form, setForm] = useState({
    start_date: toDateInputValue(tomorrow),
    start_slot: '09:00',
    end_date: toDateInputValue(threeDaysLater),
    end_slot: '18:00',
    quantity: 1,
    fulfillment_type: 'pickup',
    shipping_rate_id: '',
    delivery_address: '',
    payment_method: 'gcash',
    payment_plan: 'upfront', // 'upfront' | 'full' | 'later'
    payment_reference: '',
    notes: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  const now = new Date();
  const [calMonth, setCalMonth] = useState({ year: now.getFullYear(), month: now.getMonth() });

  useEffect(() => {
    if (deliveryOptions.length > 0 && !form.shipping_rate_id) {
      setForm((prev) => ({ ...prev, shipping_rate_id: String(deliveryOptions[0].id) }));
    }
  }, [deliveryOptions, form.shipping_rate_id]);

  useEffect(() => {
    if (!gearId) return;
    let active = true;
    async function loadData() {
      setLoading(true);
      setDetails(null);
      setAvailability(null);
      setError('');
      setSuccess(null);
      setForm((prev) => ({ ...prev, quantity: 1, payment_reference: '' }));
      try {
        const [detailRes, availRes] = await Promise.all([
          apiRequest(`/equipment/${gearId}`),
          apiRequest(`/equipment/${gearId}/availability`),
        ]);
        if (active) {
          setDetails(detailRes);
          setAvailability(availRes);
        }
      } catch (err) {
        if (active) setError(err.message || 'Failed to load camera details');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => {
      active = false;
    };
  }, [gearId]);

  const startDateTime = useMemo(
    () => combineDateAndSlot(form.start_date, form.start_slot),
    [form.start_date, form.start_slot]
  );
  const endDateTime = useMemo(
    () => combineDateAndSlot(form.end_date, form.end_slot),
    [form.end_date, form.end_slot]
  );

  const isWithinSevenDays = useMemo(() => {
    if (!startDateTime) return false;
    const startMs = new Date(startDateTime).getTime();
    if (Number.isNaN(startMs)) return false;
    return startMs - Date.now() <= SEVEN_DAYS_MS;
  }, [startDateTime]);

  useEffect(() => {
    if (isWithinSevenDays && form.payment_plan === 'later') {
      setForm((prev) => ({ ...prev, payment_plan: 'upfront' }));
    }
  }, [isWithinSevenDays, form.payment_plan]);

  const pricing = useMemo(() => {
    if (!details) {
      return { days: 0, subtotal: 0, shipping: 0, deposit: 0, total: 0, requiredUpfront: 0, payNowAmount: 0 };
    }
    const days = computeRentalDays(startDateTime, endDateTime);
    const qty = Math.max(1, Number(form.quantity) || 1);
    const subtotal = Number(details.daily_rate) * days * qty;
    let shipping = 0;
    if (form.fulfillment_type === 'delivery') {
      const rateObj = deliveryOptions.find((r) => String(r.id) === String(form.shipping_rate_id));
      shipping = rateObj ? Number(rateObj.fee_amount) : 0;
    }
    const deposit = Number(details.security_deposit) * qty;
    const total = subtotal + shipping + deposit;
    const requiredUpfront = total > 0 ? Math.min(total, Math.max(1000, (subtotal + deposit) * 0.5)) : 0;

    const effectivePlan = isWithinSevenDays && form.payment_plan === 'later' ? 'upfront' : form.payment_plan;
    let payNowAmount = 0;
    if (effectivePlan === 'upfront') payNowAmount = requiredUpfront;
    else if (effectivePlan === 'full') payNowAmount = total;

    return { days, subtotal, shipping, deposit, total, requiredUpfront, payNowAmount };
  }, [
    details,
    startDateTime,
    endDateTime,
    form.quantity,
    form.fulfillment_type,
    form.shipping_rate_id,
    form.payment_plan,
    isWithinSevenDays,
    deliveryOptions,
  ]);

  const overlappingDates = useMemo(
    () => hasRangeOverlap(startDateTime, endDateTime, availability?.booked_ranges),
    [startDateTime, endDateTime, availability?.booked_ranges]
  );

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSuccess(null);

    if (!currentUser) {
      onRequireAuth();
      return;
    }

    if (pricing.days <= 0) {
      setError('End date and time slot must be after start date and time slot.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/bookings', {
        method: 'POST',
        body: {
          equipment_id: details.id,
          quantity: Number(form.quantity),
          start_date: startDateTime,
          end_date: endDateTime,
          fulfillment_type: form.fulfillment_type,
          shipping_rate_id:
            form.fulfillment_type === 'delivery' ? Number(form.shipping_rate_id) : null,
          delivery_address: form.fulfillment_type === 'delivery' ? form.delivery_address : null,
          payment_method: form.payment_method,
          payment_reference: form.payment_reference.trim() || null,
          required_upfront_amount: pricing.requiredUpfront,
          amount_paid: pricing.payNowAmount,
          notes: form.notes,
        },
      });
      setSuccess({
        ...res.booking,
        windowLabel: `${formatSlotSummary(form.start_date, form.start_slot)} → ${formatSlotSummary(
          form.end_date,
          form.end_slot
        )}`,
      });
      const updatedAvail = await apiRequest(`/equipment/${details.id}/availability`);
      setAvailability(updatedAvail);
      if (onBookingCreated) onBookingCreated(res.booking);
    } catch (err) {
      setError(err.message || 'Could not submit reservation');
    } finally {
      setSubmitting(false);
    }
  }

  if (!gearId) return null;

  const calendarDays = buildMonthDays(calMonth.year, calMonth.month);
  const monthLabel = new Date(calMonth.year, calMonth.month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const isUnavailable =
    Number(details?.available_quantity || 0) <= 0 ||
    ['Unavailable', 'Maintenance', 'Under Maintenance', 'Inactive'].includes(details?.status) ||
    Boolean(availability?.unavailable_for_booking);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#302C2A]/60 p-4">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#E8D9CD] bg-[#F7F3EE] p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-[#E8D9CD] pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
              {details?.brand || 'LENSORA'} · {details?.category || 'Equipment'}
            </p>
            <h3 className="font-editorial text-3xl font-semibold text-[#302C2A]">
              {loading ? 'Loading camera details...' : details?.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#51443C] hover:bg-[#F1E9E0]"
          >
            Close
          </button>
        </div>

        {success && (
          <div className="mt-5 rounded-xl border border-[#51443C]/30 bg-[#F1E9E0] p-4 text-[#302C2A]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                  Reservation Confirmed · Ref #{success.booking_ref}
                </p>
                <h4 className="font-editorial text-2xl font-semibold text-[#302C2A]">
                  Booked Successfully — {success.equipment_name}
                </h4>
                <p className="mt-0.5 text-xs text-[#51443C]">{success.windowLabel}</p>
              </div>
              <span className="rounded-full bg-[#302C2A] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">
                Reserved
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8D9CD] pt-3 text-xs text-[#51443C]">
              <div>
                <span>
                  Total Due: <strong>₱{Number(success.total_amount_due).toLocaleString()}</strong>
                </span>
                <span className="mx-2">·</span>
                <span>
                  Recorded Payment: <strong>₱{Number(success.amount_paid || 0).toLocaleString()}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                {onViewRentals && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onViewRentals();
                    }}
                    className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#51443C]"
                  >
                    View in My Rentals
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSuccess(null)}
                  className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#51443C] hover:bg-[#F7F3EE]"
                >
                  Book Another Slot
                </button>
              </div>
            </div>
          </div>
        )}

        {!loading && details && (
          <div className="mt-6 grid gap-8 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <div className="grid gap-4 sm:grid-cols-2">
                <img
                  src={
                    resolveMediaUrl(details.image_url) ||
                    'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=900&q=80'
                  }
                  alt={details.name}
                  className="h-48 w-full rounded-xl border border-[#E8D9CD] object-cover"
                />
                <div className="space-y-1.5 rounded-xl border border-[#E8D9CD] bg-white p-4 text-xs text-[#51443C]">
                  <p className="text-base font-semibold text-[#302C2A]">
                    ₱{Number(details.daily_rate).toLocaleString()} / day
                  </p>
                  <p className="text-[#8B7468]">
                    Refundable Deposit: ₱{Number(details.security_deposit).toLocaleString()} / unit
                  </p>
                  <p className="pt-1">{details.description}</p>
                  <p className="pt-1"><strong>Sensor:</strong> {details.sensor_info || 'N/A'}</p>
                  <p><strong>Mount:</strong> {details.lens_compatibility || 'N/A'}</p>
                  <p><strong>Included:</strong> {details.included_accessories || 'Standard kit'}</p>
                </div>
              </div>

              <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-editorial text-xl font-semibold text-[#302C2A]">
                      Availability Calendar
                    </h4>
                    <p className="text-[11px] text-[#8B7468]">
                      Shaded dates overlap existing reservations (includes 2-hr turnover buffer).
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCalMonth((prev) => {
                          const n = new Date(prev.year, prev.month - 1, 1);
                          return { year: n.getFullYear(), month: n.getMonth() };
                        })
                      }
                      className="rounded border border-[#E8D9CD] px-2 py-1 text-xs text-[#51443C]"
                    >
                      Prev
                    </button>
                    <span className="text-xs font-semibold">{monthLabel}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCalMonth((prev) => {
                          const n = new Date(prev.year, prev.month + 1, 1);
                          return { year: n.getFullYear(), month: n.getMonth() };
                        })
                      }
                      className="rounded border border-[#E8D9CD] px-2 py-1 text-xs text-[#51443C]"
                    >
                      Next
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div key={d} className="py-1 font-semibold text-[#8B7468]">
                      {d}
                    </div>
                  ))}
                  {calendarDays.map((dayDate, idx) => {
                    if (!dayDate) return <div key={`empty-${idx}`} className="py-1.5" />;
                    const blocked = isDateBlocked(
                      dayDate,
                      availability?.booked_ranges,
                      availability?.unavailable_for_booking
                    );
                    return (
                      <div
                        key={dayDate.toISOString()}
                        className={`rounded py-1.5 text-xs ${
                          blocked
                            ? 'bg-[#E8D9CD] text-[#8B7468] line-through'
                            : 'bg-[#F7F3EE] text-[#302C2A]'
                        }`}
                      >
                        {dayDate.getDate()}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h4 className="font-editorial text-xl font-semibold text-[#302C2A]">
                  Shot on This Camera
                </h4>
                {details.sample_shots?.length > 0 ? (
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    {details.sample_shots.map((shot) => (
                      <div
                        key={shot.id}
                        className="overflow-hidden rounded-xl border border-[#E8D9CD] bg-white"
                      >
                        <img
                          src={resolveMediaUrl(shot.image_url)}
                          alt={shot.caption || shot.photo_type}
                          className="h-32 w-full object-cover"
                        />
                        <div className="p-2.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8B7468]">
                            {shot.photo_type}
                          </span>
                          <p className="text-xs text-[#51443C]">{shot.caption}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-[#8B7468]">No sample shots uploaded yet.</p>
                )}
              </div>
            </div>

            <div className="lg:col-span-5">
              <form
                onSubmit={handleSubmit}
                className="space-y-4 rounded-xl border border-[#E8D9CD] bg-white p-5"
              >
                <h4 className="font-editorial text-2xl font-semibold text-[#302C2A]">
                  Reserve This Gear
                </h4>

                {!currentUser && (
                  <div className="rounded-lg bg-[#F1E9E0] p-3 text-xs text-[#51443C]">
                    Guest browsing is active. Clicking <strong>Submit Reservation</strong> will prompt you to sign in or register.
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">Start Date</label>
                    <input
                      type="date"
                      required
                      value={form.start_date}
                      onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">Start Time Slot</label>
                    <select
                      value={form.start_slot}
                      onChange={(e) => setForm({ ...form, start_slot: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                    >
                      {FIXED_TIME_SLOTS.map((slot) => (
                        <option key={slot.value} value={slot.value}>
                          {slot.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">End Date</label>
                    <input
                      type="date"
                      required
                      value={form.end_date}
                      onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">End Time Slot</label>
                    <select
                      value={form.end_slot}
                      onChange={(e) => setForm({ ...form, end_slot: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                    >
                      {FIXED_TIME_SLOTS.map((slot) => (
                        <option key={slot.value} value={slot.value}>
                          {slot.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {overlappingDates && (
                  <p className="rounded-lg bg-[#D7B8AE]/40 px-3 py-2 text-xs text-[#302C2A]">
                    Selected time slot falls within a reservation or 2-hour turnover window—availability will be verified on submission.
                  </p>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#51443C]">
                    Quantity (Max {Math.max(1, details.available_quantity || 1)} available)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, details.available_quantity || 1)}
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#51443C]">Fulfillment Method</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, fulfillment_type: 'pickup' })}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                        form.fulfillment_type === 'pickup'
                          ? 'border-[#302C2A] bg-[#302C2A] text-white'
                          : 'border-[#E8D9CD] bg-[#F7F3EE] text-[#51443C]'
                      }`}
                    >
                      Store Pickup (₱0)
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, fulfillment_type: 'delivery' })}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                        form.fulfillment_type === 'delivery'
                          ? 'border-[#302C2A] bg-[#302C2A] text-white'
                          : 'border-[#E8D9CD] bg-[#F7F3EE] text-[#51443C]'
                      }`}
                    >
                      Home Delivery
                    </button>
                  </div>
                </div>

                {form.fulfillment_type === 'delivery' && (
                  <div className="space-y-3 rounded-lg bg-[#F7F3EE] p-3">
                    <div>
                      <label className="block text-xs font-medium text-[#51443C]">Delivery Area</label>
                      <select
                        value={form.shipping_rate_id}
                        onChange={(e) => setForm({ ...form, shipping_rate_id: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                      >
                        {deliveryOptions.map((rate) => (
                          <option key={rate.id} value={rate.id}>
                            {rate.area_name} — ₱{Number(rate.fee_amount).toLocaleString()} ({rate.estimated_days})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#51443C]">Delivery Address</label>
                      <textarea
                        rows={2}
                        required
                        value={form.delivery_address}
                        onChange={(e) => setForm({ ...form, delivery_address: e.target.value })}
                        placeholder="Street, building/unit, city..."
                        className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 rounded-lg border border-[#E8D9CD] bg-[#F7F3EE] p-3">
                  <label className="block text-xs font-semibold text-[#302C2A]">
                    Payment Method &amp; Slot Security
                  </label>
                  <select
                    value={form.payment_method}
                    onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                    className="w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                  >
                    <option value="gcash">GCash</option>
                    <option value="maya">Maya</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cash">Cash on Pickup / Delivery</option>
                  </select>
                  <p className="text-[11px] text-[#8B7468]">
                    {PAYMENT_INSTRUCTIONS[form.payment_method]}
                  </p>

                  <select
                    value={form.payment_plan}
                    onChange={(e) => setForm({ ...form, payment_plan: e.target.value })}
                    className="w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                  >
                    <option value="upfront">
                      Secure Slot Upfront (₱{pricing.requiredUpfront.toLocaleString()} — min ₱1,000 or 50%)
                    </option>
                    <option value="full">
                      Pay Full Amount Now (₱{pricing.total.toLocaleString()})
                    </option>
                    <option value="later" disabled={isWithinSevenDays}>
                      {isWithinSevenDays
                        ? 'Pay Later Unavailable (Within 7 Days of Start)'
                        : 'Pay at Studio / Courier (₱0 recorded now)'}
                    </option>
                  </select>

                  <p className="text-[11px] text-[#8B7468]">
                    {isWithinSevenDays
                      ? 'Bookings within 7 days of rental start require an upfront slot deposit and cannot be cancelled self-serve.'
                      : 'Cancellations are locked within 7 days of the rental start date to protect slot availability.'}
                  </p>

                  <input
                    type="text"
                    value={form.payment_reference}
                    onChange={(e) => setForm({ ...form, payment_reference: e.target.value })}
                    placeholder="Payment Ref / GCash or Bank ID (optional)"
                    className="w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#51443C]">Shoot Notes (Optional)</label>
                  <input
                    type="text"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="e.g. Studio shoot, extra battery request"
                    className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-1.5 border-t border-[#F1E9E0] pt-3 text-xs">
                  <div className="flex justify-between text-[#51443C]">
                    <span>Rental ({pricing.days} day{pricing.days === 1 ? '' : 's'} × {form.quantity})</span>
                    <span>₱{pricing.subtotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[#51443C]">
                    <span>Shipping Fee</span>
                    <span>₱{pricing.shipping.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[#8B7468]">
                    <span>Refundable Security Deposit</span>
                    <span>₱{pricing.deposit.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[#51443C]">
                    <span>Required Upfront (min ₱1,000 or 50%)</span>
                    <span>₱{pricing.requiredUpfront.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#F1E9E0] pt-2 text-sm font-semibold text-[#302C2A]">
                    <span>Estimated Total</span>
                    <span>₱{pricing.total.toLocaleString()}</span>
                  </div>
                </div>

                {error && (
                  <div className="rounded-lg bg-[#D7B8AE]/50 p-3 text-xs font-medium text-[#302C2A]">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || isUnavailable}
                  className="w-full rounded-xl bg-[#302C2A] py-3 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-[#51443C] disabled:opacity-50"
                >
                  {submitting
                    ? 'Submitting Reservation...'
                    : isUnavailable
                    ? 'Currently Unavailable'
                    : 'Submit Reservation'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}