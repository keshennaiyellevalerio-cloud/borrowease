import { useCallback, useEffect, useMemo, useState } from 'react';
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

function getShotAspectClass(shot) {
  const explicit = shot?.aspect_ratio;
  if (explicit === '4:3' || explicit === '3:4') {
    return explicit === '4:3' ? 'aspect-[4/3]' : 'aspect-[3/4]';
  }
  const typeLower = String(shot?.photo_type || '').toLowerCase();
  if (typeLower.includes('landscape')) return 'aspect-[4/3]';
  return 'aspect-[3/4]';
}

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
  const dayStart = new Date(
    dayDate.getFullYear(),
    dayDate.getMonth(),
    dayDate.getDate(),
    0,
    0,
    0
  ).getTime();
  const dayEnd = new Date(
    dayDate.getFullYear(),
    dayDate.getMonth(),
    dayDate.getDate(),
    23,
    59,
    59
  ).getTime();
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

function formatReviewDate(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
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
  isWishlisted = false,
  togglingWishlist = false,
  onToggleWishlist,
  onAskStudio,
  onClose,
  onRequireAuth,
  onBookingCreated,
  onViewRentals,
}) {
  const [details, setDetails] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [loading, setLoading] = useState(false);

  const [eligibleGearBookings, setEligibleGearBookings] = useState([]);
  const [selectedReviewBookingId, setSelectedReviewBookingId] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewMessage, setReviewMessage] = useState({ type: '', text: '' });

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
    payment_option: 'full',
    payment_reference: '',
    notes: '',
  });

  const [calendarBase, setCalendarBase] = useState(() => {
    const d = new Date(tomorrow);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [activeShot, setActiveShot] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdBooking, setCreatedBooking] = useState(null);

  useEffect(() => {
    if (deliveryOptions.length > 0 && !form.shipping_rate_id) {
      setForm((prev) => ({ ...prev, shipping_rate_id: String(deliveryOptions[0].id) }));
    }
  }, [deliveryOptions, form.shipping_rate_id]);

  const loadGearAndReviews = useCallback(async () => {
    if (!gearId) return;
    setLoading(true);
    setError('');
    try {
      const [eqRes, availRes] = await Promise.all([
        apiRequest(`/equipment/${gearId}`),
        apiRequest(`/equipment/${gearId}/availability`),
      ]);
      setDetails(eqRes || null);
      setAvailability(availRes || null);

      if (currentUser) {
        const revRes = await apiRequest('/customer/reviews').catch(() => null);
        const elig = Array.isArray(revRes?.eligible_bookings)
          ? revRes.eligible_bookings.filter(
              (item) => Number(item.equipment_id) === Number(gearId) && !item.existing_review_id
            )
          : [];
        setEligibleGearBookings(elig);
        setSelectedReviewBookingId(elig[0] ? String(elig[0].booking_id) : '');
      } else {
        setEligibleGearBookings([]);
        setSelectedReviewBookingId('');
      }
    } catch (err) {
      setError(err.message || 'Failed to load camera details');
    } finally {
      setLoading(false);
    }
  }, [gearId, currentUser]);

  useEffect(() => {
    if (!gearId) return;
    setCreatedBooking(null);
    setActiveShot(null);
    setReviewMessage({ type: '', text: '' });
    loadGearAndReviews();
  }, [gearId, loadGearAndReviews]);

  if (!gearId) return null;

  const gear = details?.equipment || details || {};
  const bookedRanges = availability?.booked_ranges || details?.booked_ranges || [];
  const unavailableForBooking =
    Boolean(availability?.unavailable_for_booking) ||
    Number(gear.available_quantity || 0) <= 0 ||
    ['Inactive', 'Unavailable', 'Under Maintenance', 'Damaged'].includes(gear.status);

  const specRows = [
    { label: 'Condition', value: gear.equipment_condition },
    { label: 'Sensor', value: gear.sensor_info },
    { label: 'Resolution', value: gear.resolution },
    { label: 'Lens Mount', value: gear.lens_compatibility },
    { label: 'Included', value: gear.included_accessories },
  ].filter((row) => row.value && String(row.value).trim());

  const hasGearDetails = Boolean(
    (gear.description && String(gear.description).trim()) || specRows.length > 0
  );

  const sampleShots = Array.isArray(details?.sample_shots)
    ? details.sample_shots.slice(0, 6)
    : Array.isArray(gear?.sample_shots)
    ? gear.sample_shots.slice(0, 6)
    : [];

  const reviews = Array.isArray(details?.reviews) ? details.reviews : [];
  const avgRating = Number(details?.avg_rating || 0);

  const startIso = combineDateAndSlot(form.start_date, form.start_slot);
  const endIso = combineDateAndSlot(form.end_date, form.end_slot);
  const rentalDays = computeRentalDays(startIso, endIso);
  const qty = Math.max(1, Number(form.quantity) || 1);
  const dailyRate = Number(gear.daily_rate || 0);
  const depositPerUnit = Number(gear.security_deposit || 0);
  const rentalSubtotal = rentalDays * dailyRate * qty;
  const depositTotal = depositPerUnit * qty;

  const selectedDelivery = deliveryOptions.find(
    (opt) => String(opt.id) === String(form.shipping_rate_id)
  );
  const shippingFee =
    form.fulfillment_type === 'delivery' ? Number(selectedDelivery?.fee_amount || 0) : 0;

  const estimatedTotal = rentalSubtotal + shippingFee + depositTotal;
  const isWithinSevenDays =
    startIso && new Date(startIso).getTime() - Date.now() <= SEVEN_DAYS_MS;
  const minUpfront = Math.max(1000, Math.round(estimatedTotal * 0.5));
  const upfrontDue =
    isWithinSevenDays || form.payment_option === 'upfront' ? minUpfront : estimatedTotal;

  const overlapDetected = hasRangeOverlap(startIso, endIso, bookedRanges);
  const year = calendarBase.getFullYear();
  const monthIndex = calendarBase.getMonth();
  const monthDays = buildMonthDays(year, monthIndex);
  const monthLabel = calendarBase.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  async function handleReviewSubmit(e) {
    e.preventDefault();
    if (submittingReview || !selectedReviewBookingId) return;
    setReviewMessage({ type: '', text: '' });
    setSubmittingReview(true);
    try {
      await apiRequest('/customer/reviews', {
        method: 'POST',
        body: {
          booking_id: Number(selectedReviewBookingId),
          rating: Number(rating),
          comment: comment.trim(),
        },
      });
      setComment('');
      setRating(5);
      setReviewMessage({ type: 'success', text: 'Review submitted.' });
      await loadGearAndReviews();
    } catch (err) {
      setReviewMessage({ type: 'error', text: err.message || 'Could not submit review.' });
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!currentUser) {
      if (onRequireAuth) onRequireAuth();
      return;
    }

    if (unavailableForBooking) {
      setError('This camera is currently unavailable for booking.');
      return;
    }

    if (rentalDays <= 0) {
      setError('End date/time must be after start date/time.');
      return;
    }

    if (overlapDetected) {
      setError('Selected dates overlap an existing booking or 2-hour turnover buffer.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        equipment_id: gear.id || gearId,
        start_date: startIso,
        end_date: endIso,
        quantity: qty,
        fulfillment_type: form.fulfillment_type,
        shipping_rate_id:
          form.fulfillment_type === 'delivery' ? Number(form.shipping_rate_id) || null : null,
        delivery_address:
          form.fulfillment_type === 'delivery' ? form.delivery_address.trim() : null,
        payment_method: form.payment_method,
        payment_option: isWithinSevenDays ? 'upfront' : form.payment_option,
        payment_reference: form.payment_reference.trim() || null,
        notes: form.notes.trim() || null,
      };

      const res = await apiRequest('/bookings', { method: 'POST', body: payload });
      setCreatedBooking(res);
      if (onBookingCreated) onBookingCreated(res);
    } catch (err) {
      setError(err.message || 'Failed to submit reservation');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#302C2A]/60 p-3 sm:p-6">
      <div className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 text-[#302C2A] shadow-xl sm:p-7">
        <div className="flex items-start justify-between gap-4 border-b border-[#E8D9CD] pb-4">
          <div className="flex items-center gap-3.5">
            {resolveMediaUrl(gear.image_url) && (
              <img
                src={resolveMediaUrl(gear.image_url)}
                alt={gear.name || 'Camera'}
                className="h-14 w-16 shrink-0 rounded-xl border border-[#E8D9CD] bg-white object-contain p-1.5"
              />
            )}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
                {gear.brand || 'LENSORA'} · {gear.category || 'Camera'}
              </p>
              <h2 className="font-editorial text-2xl font-semibold text-[#302C2A] sm:text-3xl">
                {gear.name || 'Camera Reservation'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(!currentUser || currentUser.role === 'customer') && onAskStudio && (
              <button
                type="button"
                onClick={() =>
                  onAskStudio({
                    id: gear.id || gearId,
                    brand: gear.brand,
                    name: gear.name || 'Camera',
                  })
                }
                className="rounded-xl border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-semibold text-[#302C2A] transition hover:bg-[#F1E9E0]"
              >
                Ask Studio
              </button>
            )}

            {(!currentUser || currentUser.role === 'customer') && onToggleWishlist && (
              <button
                type="button"
                disabled={togglingWishlist}
                onClick={() => onToggleWishlist(gear.id || gearId)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  isWishlisted
                    ? 'border-[#302C2A] bg-[#302C2A] text-white'
                    : 'border-[#E8D9CD] bg-white text-[#302C2A] hover:bg-[#F1E9E0]'
                }`}
              >
                {isWishlisted ? '♥ Saved' : '♡ Save'}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-xl border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
            >
              Close
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-[#8B7468]">
            Loading camera details &amp; availability...
          </div>
        ) : createdBooking ? (
          <div className="mt-6 rounded-2xl border border-[#E8D9CD] bg-white p-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
              Reservation Submitted
            </p>
            <h3 className="font-editorial mt-1 text-2xl font-semibold text-[#302C2A]">
              {createdBooking.booking_ref || 'Booking Confirmed'}
            </h3>
            <p className="mt-2 text-xs text-[#51443C]">
              Your camera reservation has been recorded and is awaiting studio confirmation.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {onViewRentals && (
                <button
                  type="button"
                  onClick={onViewRentals}
                  className="rounded-xl bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
                >
                  View My Rentals
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-4 py-2 text-xs font-medium text-[#302C2A]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            {/* Left Column: Details & Specs + Calendar + Shot on This Camera + Renter Reviews */}
            <div className="space-y-6 lg:col-span-6">
              {hasGearDetails && (
                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#302C2A]">
                      Overview &amp; Specifications
                    </h3>
                    {gear.status && (
                      <span className="rounded-full bg-[#FBF8F4] px-2.5 py-0.5 text-[11px] font-medium text-[#51443C] ring-1 ring-[#E8D9CD]">
                        {gear.status}
                      </span>
                    )}
                  </div>

                  {gear.description && String(gear.description).trim() && (
                    <p className="mt-2 text-xs leading-relaxed text-[#51443C]">
                      {gear.description}
                    </p>
                  )}

                  {specRows.length > 0 && (
                    <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 border-t border-[#F1E9E0] pt-3 text-xs sm:grid-cols-2">
                      {specRows.map((row) => (
                        <div key={row.label} className="min-w-0">
                          <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#8B7468]">
                            {row.label}
                          </dt>
                          <dd className="mt-0.5 text-[#302C2A]">{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              )}

              <div className="rounded-2xl border border-[#E8D9CD] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#302C2A]">Availability Calendar</h3>
                    <p className="text-[11px] text-[#8B7468]">
                      Shaded dates overlap existing reservations (includes 2-hr turnover buffer).
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCalendarBase(new Date(year, monthIndex - 1, 1))}
                      className="rounded-lg border border-[#E8D9CD] px-2.5 py-1 text-xs hover:bg-[#F7F3EE]"
                    >
                      Prev
                    </button>
                    <span className="px-2 text-xs font-medium">{monthLabel}</span>
                    <button
                      type="button"
                      onClick={() => setCalendarBase(new Date(year, monthIndex + 1, 1))}
                      className="rounded-lg border border-[#E8D9CD] px-2.5 py-1 text-xs hover:bg-[#F7F3EE]"
                    >
                      Next
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#8B7468]">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div key={d} className="py-1">
                      {d}
                    </div>
                  ))}
                </div>

                <div className="mt-1 grid grid-cols-7 gap-1 text-center text-xs">
                  {monthDays.map((dayObj, idx) => {
                    if (!dayObj) return <div key={`empty-${idx}`} className="h-8" />;
                    const isoDate = toDateInputValue(dayObj);
                    const blocked = isDateBlocked(dayObj, bookedRanges, unavailableForBooking);
                    const isStart = form.start_date === isoDate;
                    const isEnd = form.end_date === isoDate;

                    return (
                      <button
                        key={isoDate}
                        type="button"
                        disabled={blocked}
                        onClick={() => {
                          if (!form.start_date || isoDate < form.start_date) {
                            setForm((prev) => ({ ...prev, start_date: isoDate }));
                          } else {
                            setForm((prev) => ({ ...prev, end_date: isoDate }));
                          }
                        }}
                        className={`h-8 rounded-lg text-xs transition ${
                          blocked
                            ? 'cursor-not-allowed bg-[#F3EAE0] text-[#B8A69B] line-through'
                            : isStart || isEnd
                            ? 'bg-[#302C2A] font-semibold text-white'
                            : 'hover:bg-[#F7F3EE] text-[#302C2A]'
                        }`}
                      >
                        {dayObj.getDate()}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Shot on This Camera */}
              <div className="rounded-2xl border border-[#E8D9CD] bg-white p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#302C2A]">Shot on This Camera</h3>
                  {sampleShots.length > 0 && (
                    <span className="text-[11px] text-[#8B7468]">
                      {sampleShots.length} of 6 sample shots
                    </span>
                  )}
                </div>

                {sampleShots.length === 0 ? (
                  <p className="mt-1.5 text-xs text-[#8B7468]">No sample shots uploaded yet.</p>
                ) : (
                  <div className="mt-3 grid grid-cols-3 items-start gap-2">
                    {sampleShots.map((shot) => {
                      const imgSrc = resolveMediaUrl(shot.image_url || shot.url);
                      return (
                        <button
                          key={shot.id || imgSrc}
                          type="button"
                          onClick={() => setActiveShot({ ...shot, resolvedUrl: imgSrc })}
                          className={`group relative w-full overflow-hidden rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] ${getShotAspectClass(
                            shot
                          )}`}
                        >
                          <img
                            src={imgSrc}
                            alt={shot.caption || shot.photo_type || 'Sample shot'}
                            className="h-full w-full object-cover transition group-hover:scale-105"
                          />
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeShot && (
                  <div className="mt-3 rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] p-2.5">
                    <div className="flex items-center justify-between text-[11px] text-[#8B7468]">
                      <span>{activeShot.caption || activeShot.photo_type || 'Sample Shot'}</span>
                      <button
                        type="button"
                        onClick={() => setActiveShot(null)}
                        className="font-medium text-[#302C2A] hover:underline"
                      >
                        Hide
                      </button>
                    </div>
                    <img
                      src={activeShot.resolvedUrl}
                      alt={activeShot.caption || 'Sample shot preview'}
                      className="mt-2 max-h-60 w-full rounded-lg bg-white object-contain"
                    />
                  </div>
                )}
              </div>

              {/* Renter Reviews & Ratings */}
              <div className="rounded-2xl border border-[#E8D9CD] bg-white p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#302C2A]">Renter Reviews</h3>
                  {reviews.length > 0 && (
                    <span className="rounded-full bg-[#F7F3EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#302C2A]">
                      ★ {avgRating.toFixed(1)} ({reviews.length})
                    </span>
                  )}
                </div>

                {reviews.length === 0 ? (
                  <p className="mt-1.5 text-xs text-[#8B7468]">No reviews for this gear yet.</p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-xl border border-[#F1E9E0] bg-[#FBF8F4] p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#302C2A]">
                            {rev.reviewer_name || 'Renter'}
                          </span>
                          <span className="font-semibold text-[#302C2A]">
                            {rev.rating} / 5 ★
                          </span>
                        </div>
                        <p className="mt-1 text-[#51443C]">{rev.comment}</p>
                        {rev.admin_reply && (
                          <p className="mt-1.5 rounded-lg bg-white p-2 text-[11px] text-[#51443C]">
                            <strong className="text-[#302C2A]">LENSORA Reply:</strong>{' '}
                            {rev.admin_reply}
                          </p>
                        )}
                        {rev.created_at && (
                          <p className="mt-1 text-[10px] text-[#8B7468]">
                            {formatReviewDate(rev.created_at)}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {eligibleGearBookings.length > 0 && (
                  <form
                    onSubmit={handleReviewSubmit}
                    className="mt-4 space-y-2.5 border-t border-[#F1E9E0] pt-3"
                  >
                    <p className="text-[11px] font-semibold text-[#302C2A]">
                      Rate &amp; Comment on Completed Rental
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={selectedReviewBookingId}
                        onChange={(e) => setSelectedReviewBookingId(e.target.value)}
                        className="rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-2.5 py-1.5 text-xs"
                      >
                        {eligibleGearBookings.map((eb) => (
                          <option key={eb.booking_id} value={eb.booking_id}>
                            {eb.booking_ref}
                          </option>
                        ))}
                      </select>
                      <select
                        value={rating}
                        onChange={(e) => setRating(Number(e.target.value))}
                        className="rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-2.5 py-1.5 text-xs"
                      >
                        <option value={5}>5 Stars</option>
                        <option value={4}>4 Stars</option>
                        <option value={3}>3 Stars</option>
                        <option value={2}>2 Stars</option>
                        <option value={1}>1 Star</option>
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      required
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Write your comment..."
                      className="w-full rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-2.5 py-1.5 text-xs"
                    />
                    {reviewMessage.text && (
                      <p
                        className={`text-[11px] font-medium ${
                          reviewMessage.type === 'error' ? 'text-[#9E3528]' : 'text-[#2B6239]'
                        }`}
                      >
                        {reviewMessage.text}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={submittingReview}
                      className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#51443C] disabled:opacity-50"
                    >
                      {submittingReview ? 'Submitting...' : 'Post Review'}
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Right Column: Reservation Form & Summary */}
            <form onSubmit={handleSubmit} className="space-y-4 lg:col-span-6">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#51443C]">Pickup Date</label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#51443C]">Pickup Slot</label>
                  <select
                    value={form.start_slot}
                    onChange={(e) => setForm({ ...form, start_slot: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                  >
                    {FIXED_TIME_SLOTS.map((slot) => (
                      <option key={slot.value} value={slot.value}>
                        {slot.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#51443C]">Return Date</label>
                  <input
                    type="date"
                    value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#51443C]">Return Slot</label>
                  <select
                    value={form.end_slot}
                    onChange={(e) => setForm({ ...form, end_slot: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                  >
                    {FIXED_TIME_SLOTS.map((slot) => (
                      <option key={slot.value} value={slot.value}>
                        {slot.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {form.start_date && form.end_date && (
                <p className="text-[11px] text-[#8B7468]">
                  {formatSlotSummary(form.start_date, form.start_slot)} →{' '}
                  {formatSlotSummary(form.end_date, form.end_slot)}
                </p>
              )}

              <div>
                <label className="block text-xs font-medium text-[#51443C]">Quantity</label>
                <input
                  type="number"
                  min="1"
                  max={Math.max(1, Number(gear.available_quantity || 1))}
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#51443C]">Fulfillment Method</label>
                <div className="mt-1.5 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, fulfillment_type: 'pickup' })}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      form.fulfillment_type === 'pickup'
                        ? 'border-[#302C2A] bg-[#302C2A] text-white'
                        : 'border-[#E8D9CD] bg-white text-[#302C2A]'
                    }`}
                  >
                    Store Pickup (₱0)
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, fulfillment_type: 'delivery' })}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      form.fulfillment_type === 'delivery'
                        ? 'border-[#302C2A] bg-[#302C2A] text-white'
                        : 'border-[#E8D9CD] bg-white text-[#302C2A]'
                    }`}
                  >
                    Home Delivery
                  </button>
                </div>
              </div>

              {form.fulfillment_type === 'delivery' && (
                <div className="space-y-3 rounded-xl border border-[#E8D9CD] bg-white p-3.5">
                  {deliveryOptions.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-[#51443C]">
                        Delivery Zone
                      </label>
                      <select
                        value={form.shipping_rate_id}
                        onChange={(e) => setForm({ ...form, shipping_rate_id: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-2 text-xs"
                      >
                        {deliveryOptions.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.zone_name || opt.label} — ₱
                            {Number(opt.fee_amount || 0).toLocaleString()}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">
                      Delivery Address
                    </label>
                    <input
                      type="text"
                      value={form.delivery_address}
                      onChange={(e) => setForm({ ...form, delivery_address: e.target.value })}
                      placeholder="Street, subdivision/barangay, city"
                      required={form.fulfillment_type === 'delivery'}
                      className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#51443C]">
                  Payment Method &amp; Slot Security
                </label>
                <select
                  value={form.payment_method}
                  onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                >
                  <option value="gcash">GCash</option>
                  <option value="maya">Maya</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash</option>
                </select>
                <p className="mt-1 text-[11px] text-[#8B7468]">
                  {PAYMENT_INSTRUCTIONS[form.payment_method]}
                </p>

                {!isWithinSevenDays && (
                  <select
                    value={form.payment_option}
                    onChange={(e) => setForm({ ...form, payment_option: e.target.value })}
                    className="mt-2 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                  >
                    <option value="full">
                      Full Payment (₱{estimatedTotal.toLocaleString()})
                    </option>
                    <option value="upfront">
                      Secure Slot Upfront (₱{minUpfront.toLocaleString()} – min ₱1,000 or 50%)
                    </option>
                  </select>
                )}

                <input
                  type="text"
                  value={form.payment_reference}
                  onChange={(e) => setForm({ ...form, payment_reference: e.target.value })}
                  placeholder="Payment Ref / GCash or Bank ID (optional)"
                  className="mt-2 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#51443C]">
                  Shoot Notes (Optional)
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="e.g. Studio shoot, extra battery request"
                  className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-1.5 rounded-xl border border-[#E8D9CD] bg-white p-3.5 text-xs">
                <div className="flex justify-between text-[#51443C]">
                  <span>
                    Rental ({rentalDays} {rentalDays === 1 ? 'day' : 'days'} × {qty})
                  </span>
                  <span>₱{rentalSubtotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-[#51443C]">
                  <span>Shipping Fee</span>
                  <span>₱{shippingFee.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-[#51443C]">
                  <span>Refundable Security Deposit</span>
                  <span>₱{depositTotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-[#51443C]">
                  <span>Required Upfront</span>
                  <span>₱{upfrontDue.toLocaleString()}</span>
                </div>
                <div className="flex justify-between border-t border-[#E8D9CD] pt-1.5 font-semibold text-[#302C2A]">
                  <span>Estimated Total</span>
                  <span>₱{estimatedTotal.toLocaleString()}</span>
                </div>
              </div>

              {error && (
                <p className="rounded-xl bg-[#D7B8AE]/60 px-3 py-2 text-xs font-medium text-[#302C2A]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || unavailableForBooking}
                className="w-full rounded-xl bg-[#302C2A] py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-[#51443C] disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit Reservation'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}