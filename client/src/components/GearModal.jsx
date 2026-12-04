import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../services/api';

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

function toLocalInputValue(dateObj) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(
    dateObj.getHours()
  )}:${pad(dateObj.getMinutes())}`;
}

function computeRentalDays(startVal, endVal) {
  if (!startVal || !endVal) return 0;
  const diff = new Date(endVal).getTime() - new Date(startVal).getTime();
  if (Number.isNaN(diff) || diff <= 0) return 0;
  return Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

export default function GearModal({
  gearId,
  currentUser,
  shippingRates = [],
  onClose,
  onRequireAuth,
  onBookingCreated,
}) {
  const [details, setDetails] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [loading, setLoading] = useState(false);

  const tomorrow = useMemo(() => new Date(Date.now() + 24 * 60 * 60 * 1000), []);
  const threeDaysLater = useMemo(() => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000), []);
  const deliveryOptions = useMemo(
    () => shippingRates.filter((r) => Number(r.fee_amount) > 0),
    [shippingRates]
  );

  const [form, setForm] = useState({
    start_date: toLocalInputValue(tomorrow),
    end_date: toLocalInputValue(threeDaysLater),
    quantity: 1,
    fulfillment_type: 'pickup',
    shipping_rate_id: '',
    delivery_address: '',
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
      setForm((prev) => ({ ...prev, quantity: 1 }));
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

  const pricing = useMemo(() => {
    if (!details) return { days: 0, subtotal: 0, shipping: 0, deposit: 0, total: 0 };
    const days = computeRentalDays(form.start_date, form.end_date);
    const qty = Math.max(1, Number(form.quantity) || 1);
    const subtotal = Number(details.daily_rate) * days * qty;
    let shipping = 0;
    if (form.fulfillment_type === 'delivery') {
      const rateObj = deliveryOptions.find((r) => String(r.id) === String(form.shipping_rate_id));
      shipping = rateObj ? Number(rateObj.fee_amount) : 0;
    }
    const deposit = Number(details.security_deposit) * qty;
    const total = subtotal + shipping + deposit;
    return { days, subtotal, shipping, deposit, total };
  }, [details, form, deliveryOptions]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess(null);

    if (!currentUser) {
      onRequireAuth();
      return;
    }

    if (pricing.days <= 0) {
      setError('End date/time must be after start date/time.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/bookings', {
        method: 'POST',
        body: {
          equipment_id: details.id,
          quantity: Number(form.quantity),
          start_date: form.start_date,
          end_date: form.end_date,
          fulfillment_type: form.fulfillment_type,
          shipping_rate_id:
            form.fulfillment_type === 'delivery' ? Number(form.shipping_rate_id) : null,
          delivery_address: form.fulfillment_type === 'delivery' ? form.delivery_address : null,
          notes: form.notes,
        },
      });
      setSuccess(res.booking);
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

        {!loading && details && (
          <div className="mt-6 grid gap-8 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <div className="grid gap-4 sm:grid-cols-2">
                <img
                  src={
                    details.image_url ||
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
                      Shaded dates overlap existing reservations or unavailable status.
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
                          src={shot.image_url}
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
                    <label className="block text-xs font-medium text-[#51443C]">Start Date &amp; Time</label>
                    <input
                      type="datetime-local"
                      required
                      value={form.start_date}
                      onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">End Date &amp; Time</label>
                    <input
                      type="datetime-local"
                      required
                      value={form.end_date}
                      onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                    />
                  </div>
                </div>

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

                {success && (
                  <div className="rounded-lg bg-[#F1E9E0] p-3 text-xs text-[#302C2A]">
                    <p className="font-semibold">Reservation Submitted ({success.booking_ref})</p>
                    <p className="mt-0.5 text-[#51443C]">
                      Total Due: ₱{Number(success.total_amount_due).toLocaleString()} · Status: Pending Approval
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    details.available_quantity <= 0 ||
                    details.status !== 'Available'
                  }
                  className="w-full rounded-lg bg-[#302C2A] py-2.5 text-xs font-semibold text-white transition hover:bg-[#51443C] disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Reservation'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}