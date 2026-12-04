import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, resolveMediaUrl } from '../services/api';

const TRACKER_STAGES = [
  { key: 'submitted', label: 'Reservation Submitted' },
  { key: 'waiting_approval', label: 'Waiting for Approval' },
  { key: 'approved', label: 'Approved' },
  { key: 'preparing', label: 'Preparing Equipment' },
  { key: 'ready_dispatched', label: 'Ready for Pickup / Dispatched' },
  { key: 'active', label: 'Active Rental' },
  { key: 'completed', label: 'Returned & Completed' },
];

const CUSTOMER_NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'rentals', label: 'My Rentals' },
  { key: 'payments', label: 'Payment History' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'wishlist', label: 'Wishlist' },
  { key: 'reviews', label: 'Reviews' },
];

const PESO_FORMATTER = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatPeso(amount) {
  const num = Number(amount);
  return `₱${PESO_FORMATTER.format(Number.isFinite(num) ? num : 0)}`;
}

function getStageIndex(booking) {
  const status = String(booking.status || 'pending').toLowerCase();
  const delivery = String(booking.delivery_status || '').toLowerCase();

  if (status === 'completed' || status === 'returned') return 6;
  if (status === 'active' || status === 'overdue') return 5;
  if (
    status === 'ready_for_pickup' ||
    status === 'out_for_delivery' ||
    delivery === 'dispatched' ||
    delivery === 'delivered'
  ) {
    return 4;
  }
  if (status === 'preparing') return 3;
  if (status === 'approved' || status === 'confirmed') return 2;
  if (status === 'pending') return 1;
  return 0;
}

function formatDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatShortDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function canCustomerCancel(booking) {
  const status = String(booking.status || '').toLowerCase();
  const blockedStatuses = ['cancelled', 'completed', 'returned', 'active', 'overdue', 'rejected'];
  if (blockedStatuses.includes(status)) {
    return {
      allowed: false,
      reason: `Cancellation unavailable because this reservation is ${status.replaceAll('_', ' ')}.`,
    };
  }
  const paidAmount = Number(booking.amount_paid || 0);
  const startMs = new Date(booking.start_date).getTime();
  const daysUntilStart = Number.isNaN(startMs)
    ? -1
    : (startMs - Date.now()) / (1000 * 60 * 60 * 24);

  if (daysUntilStart <= 7) {
    return {
      allowed: false,
      reason:
        'Self-serve cancellation closes within 7 days of rental start (≥ 7 days advance notice required).',
    };
  }
  return {
    allowed: true,
    reason:
      paidAmount > 0
        ? 'Eligible for cancellation (> 7 days before start) · Paid deposit/balance qualifies for refund.'
        : 'Eligible for cancellation (> 7 days before start) · No payment collected yet.',
  };
}

function buildReminders(bookings) {
  const now = Date.now();
  const reminders = [];

  for (const b of bookings) {
    const status = String(b.status || '').toLowerCase();
    const startMs = new Date(b.start_date).getTime();
    const balanceDue = Math.max(
      0,
      Number(b.total_amount_due || 0) - Number(b.amount_paid || 0)
    );

    if (status === 'active' || status === 'overdue') {
      reminders.push({
        id: `ret-${b.id}`,
        category: 'Return Reminder',
        title: `Return ${b.equipment_name || 'Camera Gear'} (${b.booking_ref})`,
        detail: `Scheduled return by ${formatDateTime(b.end_date)}.`,
        badge: status === 'overdue' ? 'Overdue' : 'Return Due',
        timestamp: b.end_date || b.updated_at || b.created_at,
      });
    } else if (
      ['approved', 'preparing', 'ready_for_pickup', 'out_for_delivery'].includes(status) &&
      !Number.isNaN(startMs) &&
      startMs >= now - 24 * 60 * 60 * 1000
    ) {
      reminders.push({
        id: `pick-${b.id}`,
        category: 'Pickup Reminder',
        title:
          b.fulfillment_type === 'delivery'
            ? `Delivery Window · ${b.booking_ref}`
            : `Pickup Window · ${b.booking_ref}`,
        detail: `${b.equipment_name || 'Camera Gear'} starts ${formatDateTime(b.start_date)}.`,
        badge: b.fulfillment_type === 'delivery' ? 'Delivery' : 'Pickup',
        timestamp: b.start_date || b.updated_at || b.created_at,
      });
    }

    if (
      !['cancelled', 'rejected', 'completed', 'returned'].includes(status) &&
      balanceDue > 0
    ) {
      reminders.push({
        id: `pay-${b.id}`,
        category: 'Payment Update',
        title: `Balance Due · ${b.booking_ref}`,
        detail: `${formatPeso(balanceDue)} remaining for ${b.equipment_name || 'Camera Gear'}.`,
        badge: 'Payment',
        timestamp: b.updated_at || b.created_at,
      });
    }
  }

  return reminders;
}

function buildNotifications(bookings) {
  const list = [];

  for (const b of bookings) {
    const status = String(b.status || '').toLowerCase();
    const refundStatus = String(b.refund_status || '').toLowerCase();
    const payStatus = String(b.payment_status || '').toLowerCase();
    const gearLabel = b.equipment_name || 'Camera Gear';
    const ts = b.updated_at || b.created_at;

    if (['approved', 'preparing', 'ready_for_pickup', 'out_for_delivery'].includes(status)) {
      list.push({
        id: `notif-app-${b.id}`,
        type: 'Booking Approval',
        title: `${b.booking_ref} · ${gearLabel}`,
        message: `Reservation status is currently "${status.replaceAll('_', ' ')}".`,
        time: formatDateTime(ts),
      });
    } else if (status === 'rejected') {
      list.push({
        id: `notif-rej-${b.id}`,
        type: 'Booking Update',
        title: `${b.booking_ref} · ${gearLabel}`,
        message: 'Reservation was rejected by LENSORA.',
        time: formatDateTime(ts),
      });
    } else if (status === 'cancelled') {
      list.push({
        id: `notif-can-${b.id}`,
        type: 'Cancellation Update',
        title: `${b.booking_ref} · ${gearLabel}`,
        message:
          b.cancellation_reason ||
          (refundStatus === 'refunded'
            ? `Cancelled and refund of ${formatPeso(b.refund_amount || b.amount_paid)} recorded.`
            : 'Reservation was cancelled.'),
        time: formatDateTime(ts),
      });
    } else if (status === 'active' || status === 'overdue') {
      list.push({
        id: `notif-ret-${b.id}`,
        type: 'Return Reminder',
        title: `${b.booking_ref} · ${gearLabel}`,
        message:
          status === 'overdue'
            ? `Rental return window passed (${formatDateTime(b.end_date)}).`
            : `Return scheduled for ${formatDateTime(b.end_date)}.`,
        time: formatDateTime(ts),
      });
    } else if (['completed', 'returned'].includes(status)) {
      list.push({
        id: `notif-comp-${b.id}`,
        type: 'Rental Completed',
        title: `${b.booking_ref} · ${gearLabel}`,
        message:
          refundStatus === 'refunded'
            ? `Rental completed and deposit refund of ${formatPeso(b.refund_amount)} recorded.`
            : 'Rental return completed.',
        time: formatDateTime(ts),
      });
    }

    if (payStatus === 'paid' || refundStatus === 'refunded') {
      list.push({
        id: `notif-pay-${b.id}`,
        type: 'Payment Update',
        title: `${b.booking_ref} · ${gearLabel}`,
        message:
          refundStatus === 'refunded'
            ? `Refund status: refunded (${formatPeso(b.refund_amount || b.amount_paid)}).`
            : `Payment recorded: ${formatPeso(b.amount_paid)} (${payStatus}).`,
        time: formatDateTime(ts),
      });
    }
  }

  for (const rem of buildReminders(bookings)) {
    if (!list.some((n) => n.id === `notif-ret-${rem.id.replace('ret-', '')}`)) {
      list.push({
        id: `notif-rem-${rem.id}`,
        type: rem.category,
        title: rem.title,
        message: rem.detail,
        time: formatDateTime(rem.timestamp),
      });
    }
  }

  return list;
}

function getPaymentRowMeta(booking) {
  const status = String(booking.status || '').toLowerCase();
  const refundStatus = String(booking.refund_status || 'held').toLowerCase();
  const payStatus = String(booking.payment_status || 'unpaid').toLowerCase();
  const totalDue = Number(booking.total_amount_due || 0);
  const amountPaid = Number(booking.amount_paid || 0);

  if (refundStatus === 'refunded' || payStatus === 'refunded') {
    return { bucket: 'refunded', label: 'Refunded', pill: 'bg-[#E6EEF9] text-[#2F5B9E]' };
  }
  if (payStatus === 'paid' || (totalDue > 0 && amountPaid >= totalDue)) {
    return { bucket: 'paid', label: 'Paid', pill: 'bg-[#E4F0E7] text-[#2B6239]' };
  }
  if (['cancelled', 'rejected'].includes(status)) {
    return {
      bucket: 'pending',
      label: payStatus === 'partially_paid' ? 'Partially Paid (Closed)' : 'Unpaid (Closed)',
      pill: 'bg-[#ECE6DF] text-[#51443C]',
    };
  }
  return {
    bucket: 'pending',
    label: payStatus === 'partially_paid' ? 'Partially Paid' : 'Pending',
    pill: 'bg-[#F9ECDC] text-[#B86A1B]',
  };
}

export default function CustomerPortal({
  currentUser,
  refreshKey = 0,
  onBrowseCatalog,
  onSelectGear,
  onWishlistChanged,
}) {
  const [activeSection, setActiveSection] = useState('dashboard');
  const [bookings, setBookings] = useState([]);
  const [wishlistItems, setWishlistItems] = useState([]);
  const [eligibleBookings, setEligibleBookings] = useState([]);
  const [myReviews, setMyReviews] = useState([]);

  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [notificationFilter, setNotificationFilter] = useState('all');
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [cancelingId, setCancelingId] = useState(null);
  const [removingWishId, setRemovingWishId] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);

  const [reviewBookingId, setReviewBookingId] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const loadPortalData = useCallback(async () => {
    if (!currentUser) {
      setBookings([]);
      setWishlistItems([]);
      setEligibleBookings([]);
      setMyReviews([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [bkRes, wishRes, revRes] = await Promise.all([
        apiRequest('/bookings/my'),
        apiRequest('/customer/wishlist').catch(() => []),
        apiRequest('/customer/reviews').catch(() => ({ eligible_bookings: [], reviews: [] })),
      ]);

      setBookings(Array.isArray(bkRes) ? bkRes : bkRes?.bookings || []);
      setWishlistItems(Array.isArray(wishRes) ? wishRes : []);

      const elig = Array.isArray(revRes?.eligible_bookings) ? revRes.eligible_bookings : [];
      setEligibleBookings(elig);
      setMyReviews(Array.isArray(revRes?.reviews) ? revRes.reviews : []);

      const firstUnreviewed = elig.find((item) => !item.existing_review_id);
      setReviewBookingId((prev) => {
        if (
          prev &&
          elig.some((e) => String(e.booking_id) === String(prev) && !e.existing_review_id)
        ) {
          return prev;
        }
        return firstUnreviewed ? String(firstUnreviewed.booking_id) : '';
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load portal data.' });
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadPortalData();
  }, [loadPortalData, refreshKey]);

  const stats = useMemo(() => {
    const total = bookings.length;
    const pending = bookings.filter((b) => b.status === 'pending').length;
    const active = bookings.filter((b) =>
      ['approved', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'active', 'overdue'].includes(
        b.status
      )
    ).length;
    const completed = bookings.filter((b) => ['completed', 'returned'].includes(b.status)).length;
    const totalPaid = bookings.reduce((sum, b) => sum + Number(b.amount_paid || 0), 0);
    const totalDue = bookings.reduce((sum, b) => sum + Number(b.total_amount_due || 0), 0);
    const openBalance = bookings
      .filter((b) => !['cancelled', 'rejected'].includes(String(b.status || '').toLowerCase()))
      .reduce(
        (sum, b) =>
          sum + Math.max(0, Number(b.total_amount_due || 0) - Number(b.amount_paid || 0)),
        0
      );
    const depositsHeld = bookings
      .filter(
        (b) =>
          !['cancelled', 'rejected'].includes(String(b.status || '').toLowerCase()) &&
          String(b.refund_status || 'held').toLowerCase() !== 'refunded'
      )
      .reduce((sum, b) => sum + Number(b.deposit_amount || 0), 0);

    return {
      total,
      pending,
      active,
      completed,
      totalPaid,
      totalDue,
      openBalance,
      depositsHeld,
    };
  }, [bookings]);

  const upcomingBookings = useMemo(() => {
    const now = Date.now();
    return bookings
      .filter(
        (b) =>
          !['cancelled', 'rejected', 'completed', 'returned'].includes(b.status) &&
          new Date(b.start_date).getTime() >= now - 24 * 60 * 60 * 1000
      )
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())
      .slice(0, 3);
  }, [bookings]);

  const nextUpcomingRental = upcomingBookings[0] || null;
  const reminders = useMemo(() => buildReminders(bookings).slice(0, 4), [bookings]);
  const notifications = useMemo(() => buildNotifications(bookings), [bookings]);

  const filteredNotifications = useMemo(() => {
    if (notificationFilter === 'all') return notifications;
    if (notificationFilter === 'reminders') {
      return notifications.filter((n) => n.type.toLowerCase().includes('reminder'));
    }
    if (notificationFilter === 'payments') {
      return notifications.filter((n) => n.type.toLowerCase().includes('payment'));
    }
    return notifications.filter(
      (n) =>
        n.type.toLowerCase().includes('booking') ||
        n.type.toLowerCase().includes('cancellation') ||
        n.type.toLowerCase().includes('completed')
    );
  }, [notifications, notificationFilter]);

  const filteredBookings = useMemo(() => {
    if (filterStatus === 'all') return bookings;
    if (filterStatus === 'active') {
      return bookings.filter((b) =>
        ['approved', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'active', 'overdue'].includes(
          b.status
        )
      );
    }
    if (filterStatus === 'completed') {
      return bookings.filter((b) => ['completed', 'returned'].includes(b.status));
    }
    return bookings.filter((b) => b.status === filterStatus);
  }, [bookings, filterStatus]);

  const paymentRows = useMemo(() => {
    return bookings
      .map((b, idx) => {
        const meta = getPaymentRowMeta(b);
        const rawTxn = b.payment_reference || b.payment_id || b.id || idx + 1;
        const txnId =
          String(rawTxn).startsWith('#') || String(rawTxn).includes('-')
            ? String(rawTxn)
            : `TXN-${String(rawTxn).padStart(4, '0')}`;

        return {
          id: b.id ?? idx,
          txnId,
          bookingRef: b.booking_ref || `#BK-${b.id}`,
          equipmentName: b.equipment_name || 'Camera Gear',
          method: String(b.payment_method || 'GCash').replaceAll('_', ' ').toUpperCase(),
          amount:
            Number(b.amount_paid || 0) > 0
              ? Number(b.amount_paid)
              : Number(b.total_amount_due || 0),
          deposit: Number(b.deposit_amount || 0),
          refundStatus: b.refund_status || 'held',
          dateLabel: formatShortDate(b.payment_date || b.created_at),
          meta,
        };
      })
      .filter((row) => paymentFilter === 'all' || row.meta.bucket === paymentFilter);
  }, [bookings, paymentFilter]);

  const unreviewedCompletedBookings = useMemo(
    () => eligibleBookings.filter((item) => !item.existing_review_id),
    [eligibleBookings]
  );

  async function handleConfirmCancel(booking) {
    if (cancelingId) return;
    setFeedback({ type: '', text: '' });
    setCancelingId(booking.id);
    try {
      const res = await apiRequest(`/bookings/${booking.id}/cancel`, {
        method: 'PATCH',
      });
      setConfirmCancelId(null);
      if (selectedBooking?.id === booking.id) {
        setSelectedBooking(null);
      }
      setFeedback({ type: 'success', text: res.message || 'Reservation cancelled.' });
      await loadPortalData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not cancel reservation.' });
    } finally {
      setCancelingId(null);
    }
  }

  async function handleRemoveWishlist(equipmentId) {
    if (removingWishId) return;
    setFeedback({ type: '', text: '' });
    setRemovingWishId(equipmentId);
    try {
      await apiRequest(`/customer/wishlist/${equipmentId}`, { method: 'DELETE' });
      setWishlistItems((prev) =>
        prev.filter((item) => Number(item.equipment_id) !== Number(equipmentId))
      );
      if (onWishlistChanged) {
        await onWishlistChanged();
      }
      setFeedback({ type: 'success', text: 'Equipment removed from wishlist.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to remove wishlist item.' });
    } finally {
      setRemovingWishId(null);
    }
  }

  async function handleReviewSubmit(e) {
    e.preventDefault();
    if (submittingReview || !reviewBookingId) return;
    setFeedback({ type: '', text: '' });
    setSubmittingReview(true);
    try {
      await apiRequest('/customer/reviews', {
        method: 'POST',
        body: {
          booking_id: Number(reviewBookingId),
          rating: Number(reviewRating),
          comment: reviewComment.trim(),
        },
      });
      setReviewComment('');
      setReviewRating(5);
      setFeedback({ type: 'success', text: 'Thank you! Your rental review has been saved.' });
      await loadPortalData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not submit review.' });
    } finally {
      setSubmittingReview(false);
    }
  }

  function renderBookingCard(booking) {
    const stageIdx = getStageIndex(booking);
    const cancelInfo = canCustomerCancel(booking);
    const isConfirming = confirmCancelId === booking.id;
    const hasPaidDeposit = Number(booking.amount_paid || 0) > 0;
    const statusLower = String(booking.status || 'pending').toLowerCase();
    const isRejectedOrCancelled = ['rejected', 'cancelled'].includes(statusLower);
    const thumbSrc = resolveMediaUrl(booking.equipment_image);

    return (
      <div
        key={booking.id}
        className="rounded-2xl border border-[#E8D9CD] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F1E9E0] pb-4">
          <div className="flex items-start gap-4">
            {thumbSrc && (
              <img
                src={thumbSrc}
                alt={booking.equipment_name}
                className="h-16 w-20 rounded-lg border border-[#E8D9CD] object-cover"
              />
            )}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                {booking.booking_ref} ·{' '}
                {String(booking.fulfillment_type || 'pickup').toUpperCase()}
              </p>
              <h4 className="font-editorial text-2xl font-semibold text-[#302C2A]">
                {booking.equipment_brand ? `${booking.equipment_brand} ` : ''}
                {booking.equipment_name || 'Camera Gear'}{' '}
                <span className="font-sans text-xs font-normal text-[#51443C]">
                  ({booking.quantity || 1} unit{(booking.quantity || 1) > 1 ? 's' : ''})
                </span>
              </h4>
              <p className="mt-0.5 text-xs text-[#51443C]">
                {formatDateTime(booking.start_date)} → {formatDateTime(booking.end_date)} (
                {booking.rental_days || 1} day{(booking.rental_days || 1) > 1 ? 's' : ''})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#F1E9E0] px-3 py-1 text-xs font-semibold capitalize text-[#302C2A]">
              {statusLower.replaceAll('_', ' ')}
            </span>
            <button
              type="button"
              onClick={() => setSelectedBooking(booking)}
              className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F7F3EE]"
            >
              Details
            </button>
            {cancelInfo.allowed && !isConfirming && (
              <button
                type="button"
                disabled={cancelingId === booking.id}
                onClick={() => setConfirmCancelId(booking.id)}
                className="rounded-lg border border-[#302C2A] bg-white px-3 py-1.5 text-xs font-semibold text-[#302C2A] hover:bg-[#F7F3EE] disabled:opacity-50"
              >
                Cancel Reservation
              </button>
            )}
          </div>
        </div>

        {/* Progress Timestamps */}
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-[#8B7468]">
          <span>
            Booked:{' '}
            <strong className="font-medium text-[#51443C]">
              {formatDateTime(booking.created_at)}
            </strong>
          </span>
          <span>
            Last Updated:{' '}
            <strong className="font-medium text-[#51443C]">
              {formatDateTime(booking.updated_at || booking.created_at)}
            </strong>
          </span>
        </div>

        {/* Cancellation & Refund Details when Cancelled / Rejected / Refunded */}
        {(statusLower === 'cancelled' ||
          statusLower === 'rejected' ||
          String(booking.refund_status || '').toLowerCase() === 'refunded') && (
          <div className="mt-3 rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] p-3 text-xs text-[#51443C]">
            <p className="font-semibold text-[#302C2A]">
              {statusLower === 'cancelled'
                ? 'Cancellation & Refund Status'
                : statusLower === 'rejected'
                ? 'Reservation Status'
                : 'Deposit Refund Update'}
            </p>
            <p className="mt-0.5">
              {booking.cancellation_reason ||
                (statusLower === 'cancelled'
                  ? 'Cancelled per LENSORA reservation policy.'
                  : statusLower === 'rejected'
                  ? 'Reservation was not approved by the studio.'
                  : 'Refund recorded on account.')}{' '}
              {Number(booking.refund_amount || 0) > 0 && (
                <span>
                  · Refund Amount:{' '}
                  <strong className="text-[#302C2A]">
                    {formatPeso(booking.refund_amount)}
                  </strong>{' '}
                  ({booking.refund_status || 'refunded'})
                </span>
              )}
            </p>
          </div>
        )}

        {/* Inline Cancellation Confirmation Box */}
        {cancelInfo.allowed && isConfirming && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D7B8AE] bg-[#F7F3EE] p-3.5 text-xs text-[#302C2A]">
            <div>
              <p className="font-semibold">
                Confirm cancellation for {booking.booking_ref}?
              </p>
              <p className="mt-0.5 text-[#51443C]">
                {hasPaidDeposit
                  ? `Since this booking is more than 7 days away, your ${formatPeso(
                      booking.amount_paid || 0
                    )} deposit/payment will be marked for refund.`
                  : 'This unpaid reservation will be cancelled immediately and release the time slot.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={cancelingId === booking.id}
                onClick={() => setConfirmCancelId(null)}
                className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#51443C] hover:bg-[#F1E9E0] disabled:opacity-50"
              >
                Keep Reservation
              </button>
              <button
                type="button"
                disabled={cancelingId === booking.id}
                onClick={() => handleConfirmCancel(booking)}
                className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#51443C] disabled:opacity-50"
              >
                {cancelingId === booking.id ? 'Cancelling...' : 'Yes, Cancel Reservation'}
              </button>
            </div>
          </div>
        )}

        {/* 7-Stage Booking Tracker */}
        <div className="mt-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
            {isRejectedOrCancelled
              ? `Booking ${statusLower.toUpperCase()}`
              : `Booking Tracker · Stage ${stageIdx + 1} of 7`}
          </p>
          <div className="grid gap-2 sm:grid-cols-7">
            {TRACKER_STAGES.map((stage, idx) => {
              const reached = !isRejectedOrCancelled && idx <= stageIdx;
              return (
                <div
                  key={stage.key}
                  className={`rounded-lg border p-2 text-[11px] ${
                    reached
                      ? 'border-[#302C2A] bg-[#F1E9E0] font-semibold text-[#302C2A]'
                      : 'border-[#F1E9E0] bg-[#F7F3EE] text-[#8B7468]'
                  }`}
                >
                  <span className="block text-[10px] opacity-75">0{idx + 1}</span>
                  <span>{stage.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Financial Summary + Cancellation Policy Note */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#F1E9E0] pt-3 text-xs text-[#51443C]">
          <div className="flex flex-wrap gap-4">
            <span>
              Total Due: <strong>{formatPeso(booking.total_amount_due || 0)}</strong>
            </span>
            <span>
              Paid: <strong>{formatPeso(booking.amount_paid || 0)}</strong> (
              <span className="capitalize">{booking.payment_status || 'unpaid'}</span>)
            </span>
            <span>
              Deposit: <strong>{formatPeso(booking.deposit_amount || 0)}</strong> (
              <span className="capitalize">{booking.refund_status || 'held'}</span>)
            </span>
          </div>
          <span className="text-[11px] text-[#8B7468]">{cancelInfo.reason}</span>
        </div>
      </div>
    );
  }

  const displayName = currentUser?.full_name || currentUser?.email || 'Customer';
  const displayEmail = currentUser?.email || '';

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-8">
        {/* Left Navigation Rail */}
        <aside
          aria-label="Customer Portal Navigation"
          className="w-full shrink-0 space-y-4 rounded-2xl border border-[#E8D9CD] bg-[#F7F3EE] p-3.5 lg:sticky lg:top-6 lg:w-[240px]"
        >
          <div className="border-b border-[#E8D9CD] px-2 pb-3">
            <p className="font-editorial text-lg font-semibold tracking-tight text-[#302C2A]">
              LENSORA.
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
              CUSTOMER PORTAL
            </p>
          </div>

          <nav className="flex flex-row gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {CUSTOMER_NAV_ITEMS.map((item) => {
              const isSelected = activeSection === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={isSelected ? 'page' : undefined}
                  onClick={() => setActiveSection(item.key)}
                  className={`shrink-0 rounded-xl px-3.5 py-2 text-left text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A] ${
                    isSelected
                      ? 'bg-[#302C2A] font-semibold text-white'
                      : 'text-[#51443C] hover:bg-[#ECE6DF] hover:text-[#302C2A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {currentUser && (
            <div className="hidden rounded-xl border border-[#E8D9CD] bg-white p-3 lg:block">
              <p className="truncate text-xs font-semibold text-[#302C2A]">{displayName}</p>
              {displayEmail && (
                <p className="truncate text-[11px] text-[#8B7468]">{displayEmail}</p>
              )}
            </div>
          )}
        </aside>

        {/* Main Content Area */}
        <main className="min-w-0 flex-1 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8D9CD] pb-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
                Customer Studio Portal
              </p>
              <h2 className="font-editorial text-4xl font-semibold text-[#302C2A]">
                {activeSection === 'dashboard' && 'Customer Dashboard'}
                {activeSection === 'rentals' && 'My Rentals & Booking Tracker'}
                {activeSection === 'payments' && 'Payment History'}
                {activeSection === 'notifications' && 'Notifications'}
                {activeSection === 'wishlist' && 'Saved Wishlist'}
                {activeSection === 'reviews' && 'Rental Reviews'}
              </h2>
              {currentUser && (
                <p className="mt-1 text-xs text-[#51443C]">
                  Signed in as <strong>{displayName}</strong>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onBrowseCatalog && (
                <button
                  type="button"
                  onClick={onBrowseCatalog}
                  className="rounded-lg bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#51443C]"
                >
                  Browse Equipment
                </button>
              )}
              {activeSection !== 'rentals' && (
                <button
                  type="button"
                  onClick={() => setActiveSection('rentals')}
                  className="rounded-lg border border-[#E8D9CD] bg-white px-4 py-2 text-xs font-semibold text-[#302C2A] transition hover:bg-[#F1E9E0]"
                >
                  View Rentals
                </button>
              )}
              {activeSection !== 'payments' && (
                <button
                  type="button"
                  onClick={() => setActiveSection('payments')}
                  className="rounded-lg border border-[#E8D9CD] bg-white px-4 py-2 text-xs font-semibold text-[#302C2A] transition hover:bg-[#F1E9E0]"
                >
                  Payment History
                </button>
              )}
            </div>
          </div>

          {feedback.text && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                feedback.type === 'error'
                  ? 'border-[#D7B8AE] bg-[#F9E6E2] text-[#302C2A]'
                  : 'border-[#D6E6DA] bg-[#EDF6EF] text-[#2B6239]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl border border-[#E8D9CD] bg-white p-10 text-center text-sm text-[#8B7468]">
              Loading your LENSORA customer portal...
            </div>
          ) : activeSection === 'dashboard' ? (
            <div className="space-y-6">
              {/* 4 KPI Summary Cards */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                    Total Rentals
                  </p>
                  <p className="font-editorial mt-2 text-3xl font-semibold text-[#302C2A]">
                    {stats.total}
                  </p>
                  <p className="mt-1 text-xs text-[#51443C]">
                    {stats.pending} pending approval
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                    Active Rentals
                  </p>
                  <p className="font-editorial mt-2 text-3xl font-semibold text-[#302C2A]">
                    {stats.active}
                  </p>
                  <p className="mt-1 text-xs text-[#51443C]">
                    {stats.completed} completed
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                    Open Balance
                  </p>
                  <p className="font-editorial mt-2 text-3xl font-semibold text-[#302C2A]">
                    {formatPeso(stats.openBalance)}
                  </p>
                  <p className="mt-1 text-xs text-[#51443C]">
                    Paid so far: {formatPeso(stats.totalPaid)}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                    Deposits Held
                  </p>
                  <p className="font-editorial mt-2 text-3xl font-semibold text-[#302C2A]">
                    {formatPeso(stats.depositsHeld)}
                  </p>
                  <p className="mt-1 text-xs text-[#51443C]">
                    Refundable upon return
                  </p>
                </div>
              </div>

              {/* Next Upcoming Rental Card + Reminders */}
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-6 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
                      Next Upcoming Rental
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveSection('rentals')}
                      className="text-xs font-semibold text-[#302C2A] underline-offset-2 hover:underline"
                    >
                      All Rentals ({bookings.length})
                    </button>
                  </div>

                  {nextUpcomingRental ? (
                    <div className="mt-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-medium text-[#8B7468]">
                            {nextUpcomingRental.booking_ref} ·{' '}
                            {String(nextUpcomingRental.fulfillment_type || 'pickup').toUpperCase()}
                          </p>
                          <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
                            {nextUpcomingRental.equipment_name || 'Camera Gear'}
                          </h3>
                        </div>
                        <span className="rounded-full bg-[#F1E9E0] px-3 py-1 text-xs font-semibold capitalize text-[#302C2A]">
                          {String(nextUpcomingRental.status || 'pending').replaceAll('_', ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-[#51443C]">
                        Pickup / Start: <strong>{formatDateTime(nextUpcomingRental.start_date)}</strong>
                      </p>
                      <p className="text-xs text-[#51443C]">
                        Return / End: <strong>{formatDateTime(nextUpcomingRental.end_date)}</strong>
                      </p>
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedBooking(nextUpcomingRental)}
                          className="rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-3.5 py-1.5 text-xs font-semibold text-[#302C2A] hover:bg-[#F1E9E0]"
                        >
                          Inspect Reservation Details
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-[#E8D9CD] bg-[#FBF8F4] p-6 text-center">
                      <p className="text-xs font-medium text-[#302C2A]">
                        No upcoming rentals scheduled.
                      </p>
                      <p className="mt-1 text-xs text-[#8B7468]">
                        Explore the catalog to reserve cameras, lenses, or studio kits.
                      </p>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-6 lg:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
                      Reminders &amp; Alerts
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveSection('notifications')}
                      className="text-xs font-semibold text-[#302C2A] underline-offset-2 hover:underline"
                    >
                      Notifications ({notifications.length})
                    </button>
                  </div>

                  {reminders.length === 0 ? (
                    <p className="mt-4 text-xs text-[#8B7468]">
                      No active pickup, return, or payment reminders right now.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {reminders.map((rem) => (
                        <div
                          key={rem.id}
                          className="rounded-xl border border-[#F1E9E0] bg-[#FBF8F4] p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#302C2A]">{rem.title}</span>
                            <span className="rounded-full bg-[#F1E9E0] px-2 py-0.5 text-[10px] font-semibold text-[#51443C]">
                              {rem.badge}
                            </span>
                          </div>
                          <p className="mt-1 text-[#51443C]">{rem.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : activeSection === 'rentals' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {[
                  { key: 'all', label: `All (${bookings.length})` },
                  { key: 'pending', label: 'Pending' },
                  { key: 'active', label: 'Active & Upcoming' },
                  { key: 'completed', label: 'Completed' },
                  { key: 'cancelled', label: 'Cancelled' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilterStatus(tab.key)}
                    className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                      filterStatus === tab.key
                        ? 'bg-[#302C2A] text-white'
                        : 'border border-[#E8D9CD] bg-white text-[#51443C] hover:bg-[#F1E9E0]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filteredBookings.length === 0 ? (
                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-10 text-center text-xs text-[#8B7468]">
                  No reservations found for this filter.
                </div>
              ) : (
                <div className="space-y-4">{filteredBookings.map(renderBookingCard)}</div>
              )}
            </div>
          ) : activeSection === 'payments' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {[
                  { key: 'all', label: 'All Transactions' },
                  { key: 'paid', label: 'Paid' },
                  { key: 'pending', label: 'Pending / Partial' },
                  { key: 'refunded', label: 'Refunded' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setPaymentFilter(tab.key)}
                    className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                      paymentFilter === tab.key
                        ? 'bg-[#302C2A] text-white'
                        : 'border border-[#E8D9CD] bg-white text-[#51443C] hover:bg-[#F1E9E0]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto rounded-2xl border border-[#E8D9CD] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E8D9CD] bg-[#FBF8F4] text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                    <tr>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">Booking</th>
                      <th className="px-4 py-3">Equipment</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Deposit</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1E9E0]">
                    {paymentRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-[#8B7468]">
                          No payment records found.
                        </td>
                      </tr>
                    ) : (
                      paymentRows.map((row) => (
                        <tr key={row.id} className="hover:bg-[#FBF8F4]">
                          <td className="px-4 py-3 font-mono font-medium text-[#302C2A]">
                            {row.txnId}
                          </td>
                          <td className="px-4 py-3 font-medium text-[#302C2A]">
                            {row.bookingRef}
                          </td>
                          <td className="px-4 py-3 text-[#51443C]">{row.equipmentName}</td>
                          <td className="px-4 py-3 text-[#51443C]">{row.method}</td>
                          <td className="px-4 py-3 font-semibold text-[#302C2A]">
                            {formatPeso(row.amount)}
                          </td>
                          <td className="px-4 py-3 text-[#51443C]">
                            {formatPeso(row.deposit)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${row.meta.pill}`}
                            >
                              {row.meta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#8B7468]">{row.dateLabel}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : activeSection === 'notifications' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {[
                  { key: 'all', label: 'All Updates' },
                  { key: 'bookings', label: 'Bookings & Cancellations' },
                  { key: 'payments', label: 'Payments' },
                  { key: 'reminders', label: 'Pickup & Return Reminders' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setNotificationFilter(tab.key)}
                    className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                      notificationFilter === tab.key
                        ? 'bg-[#302C2A] text-white'
                        : 'border border-[#E8D9CD] bg-white text-[#51443C] hover:bg-[#F1E9E0]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filteredNotifications.length === 0 ? (
                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-8 text-center text-xs text-[#8B7468]">
                  No notifications in this category.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredNotifications.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-2xl border border-[#E8D9CD] bg-white p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-full bg-[#F1E9E0] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#302C2A]">
                          {n.type}
                        </span>
                        <span className="text-[11px] text-[#8B7468]">{n.time}</span>
                      </div>
                      <p className="mt-2 font-semibold text-[#302C2A]">{n.title}</p>
                      <p className="mt-0.5 text-[#51443C]">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeSection === 'wishlist' ? (
            <div className="space-y-4">
              {wishlistItems.length === 0 ? (
                <div className="rounded-2xl border border-[#E8D9CD] bg-white p-8 text-center text-xs text-[#8B7468]">
                  Your wishlist is currently empty. Save cameras from the catalog or detail modal to
                  revisit them here.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {wishlistItems.map((item) => {
                    const imgSrc = resolveMediaUrl(item.image_url);
                    return (
                      <div
                        key={item.id || item.equipment_id}
                        className="flex flex-col justify-between rounded-2xl border border-[#E8D9CD] bg-white p-4"
                      >
                        <div>
                          {imgSrc && (
                            <img
                              src={imgSrc}
                              alt={item.name}
                              className="mb-3 h-36 w-full rounded-xl border border-[#E8D9CD] object-cover"
                            />
                          )}
                          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                            {item.brand} · {item.category}
                          </p>
                          <h4 className="font-editorial mt-1 text-xl font-semibold text-[#302C2A]">
                            {item.name}
                          </h4>
                          <p className="mt-1 text-xs font-semibold text-[#302C2A]">
                            {formatPeso(item.daily_rate)} / day
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#F1E9E0] pt-3">
                          <button
                            type="button"
                            disabled={removingWishId === item.equipment_id}
                            onClick={() => handleRemoveWishlist(item.equipment_id)}
                            className="rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-1.5 text-xs font-medium text-[#51443C] hover:bg-[#F1E9E0] disabled:opacity-50"
                          >
                            {removingWishId === item.equipment_id ? 'Removing...' : 'Remove'}
                          </button>

                          {onSelectGear ? (
                            <button
                              type="button"
                              onClick={() => onSelectGear(item.equipment_id)}
                              className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#51443C]"
                            >
                              Reserve
                            </button>
                          ) : (
                            onBrowseCatalog && (
                              <button
                                type="button"
                                onClick={onBrowseCatalog}
                                className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#51443C]"
                              >
                                Reserve
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-[#E8D9CD] bg-white p-6 lg:col-span-5">
                <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
                  Write a Rental Review
                </h3>
                <p className="mt-1 text-xs text-[#51443C]">
                  Reviews are available for completed rentals that have not yet been reviewed.
                </p>

                {unreviewedCompletedBookings.length === 0 ? (
                  <div className="mt-4 rounded-xl border border-dashed border-[#E8D9CD] bg-[#FBF8F4] p-4 text-xs text-[#8B7468]">
                    You have no unreviewed completed rentals right now.
                  </div>
                ) : (
                  <form onSubmit={handleReviewSubmit} className="mt-4 space-y-3 text-xs">
                    <div>
                      <label className="block font-medium text-[#51443C]">
                        Completed Booking
                      </label>
                      <select
                        value={reviewBookingId}
                        onChange={(e) => setReviewBookingId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-2"
                      >
                        {unreviewedCompletedBookings.map((eb) => (
                          <option key={eb.booking_id} value={eb.booking_id}>
                            {eb.booking_ref} — {eb.equipment_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-medium text-[#51443C]">Star Rating</label>
                      <select
                        value={reviewRating}
                        onChange={(e) => setReviewRating(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-2"
                      >
                        <option value={5}>5 Stars — Excellent</option>
                        <option value={4}>4 Stars — Good</option>
                        <option value={3}>3 Stars — Fair</option>
                        <option value={2}>2 Stars — Needs Improvement</option>
                        <option value={1}>1 Star — Poor</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-medium text-[#51443C]">Comment</label>
                      <textarea
                        rows={3}
                        required
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Share how the camera or lens performed during your shoot..."
                        className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-2"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submittingReview}
                      className="w-full rounded-xl bg-[#302C2A] py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#51443C] disabled:opacity-50"
                    >
                      {submittingReview ? 'Submitting...' : 'Submit Review'}
                    </button>
                  </form>
                )}
              </div>

              <div className="space-y-3 rounded-2xl border border-[#E8D9CD] bg-white p-6 lg:col-span-7">
                <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
                  My Submitted Reviews ({myReviews.length})
                </h3>
                {myReviews.length === 0 ? (
                  <p className="text-xs text-[#8B7468]">No reviews submitted yet.</p>
                ) : (
                  myReviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-xl border border-[#F1E9E0] bg-[#FBF8F4] p-4 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#302C2A]">
                          {rev.equipment_name || 'Camera Gear'} ({rev.booking_ref})
                        </span>
                        <span className="font-semibold text-[#302C2A]">
                          {rev.rating} / 5 ★
                        </span>
                      </div>
                      <p className="mt-1.5 text-[#51443C]">{rev.comment}</p>
                      {rev.admin_reply && (
                        <p className="mt-2 rounded-lg bg-white p-2.5 text-[11px] text-[#51443C]">
                          <strong className="text-[#302C2A]">LENSORA Reply:</strong>{' '}
                          {rev.admin_reply}
                        </p>
                      )}
                      <p className="mt-1.5 text-[10px] text-[#8B7468]">
                        {formatShortDate(rev.created_at)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Booking Details Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#302C2A]/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-6 text-xs text-[#302C2A] shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8D9CD] pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
                  Reservation Receipt &amp; Details
                </p>
                <h3 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A]">
                  {selectedBooking.booking_ref}
                </h3>
                <p className="mt-0.5 text-xs text-[#51443C]">
                  {selectedBooking.equipment_brand
                    ? `${selectedBooking.equipment_brand} `
                    : ''}
                  {selectedBooking.equipment_name} ·{' '}
                  <span className="font-semibold capitalize">
                    {String(selectedBooking.status || 'pending').replaceAll('_', ' ')}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="rounded-xl border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
              >
                Close
              </button>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                  Schedule &amp; Fulfillment
                </p>
                <p className="mt-2">
                  <strong>Start:</strong> {formatDateTime(selectedBooking.start_date)}
                </p>
                <p className="mt-1">
                  <strong>End:</strong> {formatDateTime(selectedBooking.end_date)}
                </p>
                <p className="mt-1">
                  <strong>Duration:</strong> {selectedBooking.rental_days || 1} day(s) · Qty:{' '}
                  {selectedBooking.quantity || 1}
                </p>
                <p className="mt-1 capitalize">
                  <strong>Fulfillment:</strong> {selectedBooking.fulfillment_type || 'pickup'}
                </p>
                {selectedBooking.delivery_address && (
                  <p className="mt-1">
                    <strong>Address:</strong> {selectedBooking.delivery_address}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                  Payment &amp; Deposit
                </p>
                <p className="mt-2">
                  <strong>Total Amount Due:</strong>{' '}
                  {formatPeso(selectedBooking.total_amount_due || 0)}
                </p>
                <p className="mt-1">
                  <strong>Amount Paid:</strong> {formatPeso(selectedBooking.amount_paid || 0)}
                </p>
                <p className="mt-1 capitalize">
                  <strong>Payment Status:</strong> {selectedBooking.payment_status || 'unpaid'}
                </p>
                <p className="mt-1">
                  <strong>Security Deposit:</strong>{' '}
                  {formatPeso(selectedBooking.deposit_amount || 0)}
                </p>
                <p className="mt-1 capitalize">
                  <strong>Refund Status:</strong> {selectedBooking.refund_status || 'held'}
                  {Number(selectedBooking.refund_amount || 0) > 0
                    ? ` (${formatPeso(selectedBooking.refund_amount)})`
                    : ''}
                </p>
              </div>
            </div>

            {selectedBooking.notes && (
              <div className="mt-4 rounded-xl border border-[#E8D9CD] bg-white p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                  Notes
                </p>
                <p className="mt-1 text-[#51443C]">{selectedBooking.notes}</p>
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="rounded-xl bg-[#302C2A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}