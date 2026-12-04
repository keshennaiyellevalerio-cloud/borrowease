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
    const endMs = new Date(b.end_date).getTime();
    const balanceDue = Math.max(
      0,
      Number(b.total_amount_due || 0) - Number(b.amount_paid || 0)
    );

    if (status === 'active' || status === 'overdue') {
      reminders.push({
        id: `ret-${b.id}`,
        title: `Return ${b.equipment_name || 'Camera Gear'} (${b.booking_ref})`,
        detail: `Scheduled return by ${formatDateTime(b.end_date)}.`,
        badge: status === 'overdue' ? 'Overdue' : 'Return Due',
      });
    } else if (
      ['approved', 'preparing', 'ready_for_pickup', 'out_for_delivery'].includes(status) &&
      !Number.isNaN(startMs) &&
      startMs >= now - 24 * 60 * 60 * 1000
    ) {
      reminders.push({
        id: `pick-${b.id}`,
        title:
          b.fulfillment_type === 'delivery'
            ? `Delivery Window · ${b.booking_ref}`
            : `Pickup Window · ${b.booking_ref}`,
        detail: `${b.equipment_name || 'Camera Gear'} starts ${formatDateTime(b.start_date)}.`,
        badge: b.fulfillment_type === 'delivery' ? 'Delivery' : 'Pickup',
      });
    }

    if (
      !['cancelled', 'rejected', 'completed', 'returned'].includes(status) &&
      balanceDue > 0
    ) {
      reminders.push({
        id: `pay-${b.id}`,
        title: `Balance Due · ${b.booking_ref}`,
        detail: `${formatPeso(balanceDue)} remaining for ${b.equipment_name || 'Camera Gear'}.`,
        badge: 'Payment',
      });
    } else if (
      !Number.isNaN(endMs) &&
      endMs < now &&
      ['pending', 'approved', 'preparing', 'ready_for_pickup'].includes(status)
    ) {
      reminders.push({
        id: `win-${b.id}`,
        title: `Date Window Passed · ${b.booking_ref}`,
        detail: 'Check reservation status or contact LENSORA support if rescheduling is needed.',
        badge: 'Notice',
      });
    }
  }

  return reminders.slice(0, 4);
}

export default function CustomerPortal({
  currentUser,
  refreshKey = 0,
  onBrowseCatalog,
  onOpenPayments,
}) {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('all');
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [cancelingId, setCancelingId] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const loadMyBookings = useCallback(async () => {
    if (!currentUser) {
      setBookings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest('/bookings/my');
      setBookings(Array.isArray(data) ? data : data?.bookings || []);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load your bookings.' });
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadMyBookings();
  }, [loadMyBookings, refreshKey]);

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
  const reminders = useMemo(() => buildReminders(bookings), [bookings]);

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

  function scrollToSection(id, tabKey) {
    if (tabKey) setFilterStatus(tabKey);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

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
      await loadMyBookings();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not cancel reservation.' });
    } finally {
      setCancelingId(null);
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8D9CD] pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
            Customer Studio Portal
          </p>
          <h2 className="font-editorial text-4xl font-semibold text-[#302C2A]">
            My Rentals &amp; Booking Tracker
          </h2>
          {currentUser && (
            <p className="mt-1 text-xs text-[#51443C]">
              Signed in as <strong>{currentUser.full_name || currentUser.email}</strong>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onBrowseCatalog && (
            <button
              type="button"
              onClick={onBrowseCatalog}
              className="rounded-lg bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#51443C]"
            >
              Browse Equipment
            </button>
          )}
          <button
            type="button"
            onClick={() => scrollToSection('portal-rentals-section', 'all')}
            className="rounded-lg border border-[#E8D9CD] bg-white px-4 py-2 text-xs font-semibold text-[#302C2A] transition hover:bg-[#F1E9E0]"
          >
            View Rentals
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenPayments ? onOpenPayments() : scrollToSection('portal-payment-summary', null)
            }
            className="rounded-lg border border-[#E8D9CD] bg-white px-4 py-2 text-xs font-semibold text-[#302C2A] transition hover:bg-[#F1E9E0]"
          >
            Payment History
          </button>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
            Total Bookings
          </p>
          <p className="mt-1 font-editorial text-3xl font-semibold text-[#302C2A]">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
            Pending Reservations
          </p>
          <p className="mt-1 font-editorial text-3xl font-semibold text-[#302C2A]">{stats.pending}</p>
        </div>
        <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
            Active Rentals
          </p>
          <p className="mt-1 font-editorial text-3xl font-semibold text-[#302C2A]">{stats.active}</p>
        </div>
        <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
            Completed Rentals
          </p>
          <p className="mt-1 font-editorial text-3xl font-semibold text-[#302C2A]">
            {stats.completed}
          </p>
        </div>
      </div>

      {/* Next Upcoming Rental Banner */}
      <div className="mt-6 rounded-2xl border border-[#E8D9CD] bg-gradient-to-r from-[#FBF8F4] via-[#F7F3EE] to-[#F1E9E0] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
              Next Upcoming Rental
            </p>
            {nextUpcomingRental ? (
              <>
                <h3 className="font-editorial mt-1 text-2xl font-semibold text-[#302C2A]">
                  {nextUpcomingRental.equipment_name || 'Camera Gear'}{' '}
                  <span className="font-sans text-xs font-medium text-[#51443C]">
                    · {nextUpcomingRental.booking_ref}
                  </span>
                </h3>
                <p className="mt-1 text-xs text-[#51443C]">
                  {formatDateTime(nextUpcomingRental.start_date)} →{' '}
                  {formatDateTime(nextUpcomingRental.end_date)} ·{' '}
                  <span className="capitalize">
                    {nextUpcomingRental.fulfillment_type || 'pickup'}
                  </span>{' '}
                  ·{' '}
                  <span className="capitalize">
                    {String(nextUpcomingRental.status || '').replaceAll('_', ' ')}
                  </span>
                </p>
              </>
            ) : (
              <>
                <h3 className="font-editorial mt-1 text-2xl font-semibold text-[#302C2A]">
                  No upcoming rental scheduled
                </h3>
                <p className="mt-1 text-xs text-[#51443C]">
                  Reserve a camera body, lens, or kit from the LENSORA catalog to plan your next shoot.
                </p>
              </>
            )}
          </div>

          {nextUpcomingRental ? (
            <button
              type="button"
              onClick={() => setSelectedBooking(nextUpcomingRental)}
              className="rounded-lg border border-[#302C2A] bg-white px-3.5 py-2 text-xs font-semibold text-[#302C2A] transition hover:bg-[#FBF8F4]"
            >
              View Booking Details
            </button>
          ) : (
            onBrowseCatalog && (
              <button
                type="button"
                onClick={onBrowseCatalog}
                className="rounded-lg bg-[#302C2A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#51443C]"
              >
                Explore Cameras
              </button>
            )
          )}
        </div>
      </div>

      {/* Upcoming Schedule + Recent Activity */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E8D9CD] bg-white p-5 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
              Upcoming Rental Schedule
            </h3>
            <span className="text-[11px] font-medium text-[#8B7468]">
              {upcomingBookings.length} scheduled
            </span>
          </div>

          {upcomingBookings.length > 0 ? (
            <div className="mt-3 space-y-3">
              {upcomingBookings.map((item) => (
                <div
                  key={`up-${item.id}`}
                  className="flex items-center justify-between gap-3 rounded-lg bg-[#F7F3EE] p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#302C2A]">
                      {item.equipment_name || 'Camera Gear'} ({item.booking_ref})
                    </p>
                    <p className="text-[#51443C]">{formatDateTime(item.start_date)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-[#E8D9CD] bg-white px-2.5 py-1 text-[11px] font-medium capitalize text-[#51443C]">
                      {item.fulfillment_type}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedBooking(item)}
                      className="rounded-lg border border-[#E8D9CD] bg-white px-2.5 py-1 text-[11px] font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
                    >
                      Details
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-dashed border-[#E8D9CD] bg-[#FBF8F4] p-4 text-xs text-[#51443C]">
              <p className="font-medium text-[#302C2A]">No upcoming shoots scheduled yet.</p>
              <p className="mt-1 text-[#8B7468]">
                Once a reservation is placed, your pickup or delivery schedule will appear here.
              </p>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E8D9CD] bg-white p-5 lg:col-span-6">
          <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
            Recent Account Activity
          </h3>
          {bookings.length > 0 ? (
            <div className="mt-3 space-y-2.5">
              {bookings.slice(0, 4).map((act) => (
                <div
                  key={`act-${act.id}`}
                  className="flex items-center justify-between gap-3 border-b border-[#F1E9E0] pb-2 text-xs last:border-b-0 last:pb-0"
                >
                  <div className="text-[#51443C]">
                    <strong className="text-[#302C2A]">{act.booking_ref}</strong> ·{' '}
                    {act.equipment_name || 'Equipment'} —{' '}
                    <span className="capitalize">
                      {String(act.status || '').replaceAll('_', ' ')}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] text-[#8B7468]">
                    {formatDateTime(act.updated_at || act.created_at)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#8B7468]">No recent activity recorded.</p>
          )}
        </div>
      </div>

      {/* Booking Reminders & Payment Summary */}
      <div
        id="portal-payment-summary"
        className="mt-6 grid gap-6 lg:grid-cols-12"
      >
        <div className="rounded-xl border border-[#E8D9CD] bg-white p-5 lg:col-span-6">
          <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
            Booking Reminders
          </h3>
          {reminders.length > 0 ? (
            <div className="mt-3 space-y-2.5">
              {reminders.map((rem) => (
                <div
                  key={rem.id}
                  className="flex items-start justify-between gap-3 rounded-lg bg-[#F7F3EE] p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#302C2A]">{rem.title}</p>
                    <p className="mt-0.5 text-[#51443C]">{rem.detail}</p>
                  </div>
                  <span className="shrink-0 rounded-full border border-[#E8D9CD] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#51443C]">
                    {rem.badge}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#8B7468]">
              No urgent pickup, return, or payment reminders right now.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[#E8D9CD] bg-white p-5 lg:col-span-6">
          <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
            Payment Summary
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-[#F7F3EE] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                Total Paid
              </p>
              <p className="mt-1 text-base font-semibold text-[#302C2A]">
                {formatPeso(stats.totalPaid)}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F3EE] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                Open Balance
              </p>
              <p className="mt-1 text-base font-semibold text-[#302C2A]">
                {formatPeso(stats.openBalance)}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F3EE] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                Deposits Held
              </p>
              <p className="mt-1 text-base font-semibold text-[#302C2A]">
                {formatPeso(stats.depositsHeld)}
              </p>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-[#8B7468]">
            Across {stats.total} reservation{stats.total === 1 ? '' : 's'} (total billed{' '}
            {formatPeso(stats.totalDue)}).
          </p>
        </div>
      </div>

      {feedback.text && (
        <div
          className={`mt-6 rounded-xl p-3.5 text-xs font-medium ${
            feedback.type === 'error'
              ? 'bg-[#D7B8AE]/50 text-[#302C2A]'
              : 'bg-[#F1E9E0] text-[#302C2A]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Filter Tabs */}
      <div
        id="portal-rentals-section"
        className="mt-8 flex flex-wrap items-center justify-between gap-3"
      >
        <h3 className="font-editorial text-3xl font-semibold text-[#302C2A]">
          Reservations &amp; 7-Stage Progress
        </h3>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: 'All' },
            { id: 'pending', label: 'Pending' },
            { id: 'active', label: 'Active' },
            { id: 'completed', label: 'Completed' },
            { id: 'cancelled', label: 'Cancelled' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterStatus(tab.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                filterStatus === tab.id
                  ? 'border-[#302C2A] bg-[#302C2A] text-white'
                  : 'border-[#E8D9CD] bg-white text-[#51443C] hover:bg-[#F1E9E0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bookings List */}
      <div className="mt-4 space-y-5">
        {loading ? (
          <div className="rounded-xl border border-[#E8D9CD] bg-white p-8 text-center text-xs text-[#8B7468]">
            Loading your reservations...
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="rounded-xl border border-[#E8D9CD] bg-white p-8 text-center text-xs text-[#8B7468]">
            No reservations match this filter.
          </div>
        ) : (
          filteredBookings.map((booking) => {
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
                    Booked: <strong className="font-medium text-[#51443C]">{formatDateTime(booking.created_at)}</strong>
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
          })
        )}
      </div>

      {/* Booking Details Modal */}
      {selectedBooking && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedBooking(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#302C2A]/60 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-6 text-xs text-[#302C2A] shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8D9CD] pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                  {selectedBooking.booking_ref} ·{' '}
                  {String(selectedBooking.fulfillment_type || 'pickup').toUpperCase()}
                </p>
                <h3 className="font-editorial mt-1 text-2xl font-semibold">
                  {selectedBooking.equipment_brand ? `${selectedBooking.equipment_brand} ` : ''}
                  {selectedBooking.equipment_name || 'Camera Gear'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-2.5 rounded-xl border border-[#E8D9CD] bg-white p-4 text-[#51443C]">
              <p>
                <strong className="text-[#302C2A]">Status:</strong>{' '}
                <span className="capitalize">
                  {String(selectedBooking.status || 'pending').replaceAll('_', ' ')}
                </span>
              </p>
              <p>
                <strong className="text-[#302C2A]">Rental Period:</strong>{' '}
                {formatDateTime(selectedBooking.start_date)} →{' '}
                {formatDateTime(selectedBooking.end_date)} ({selectedBooking.rental_days || 1} day
                {(selectedBooking.rental_days || 1) > 1 ? 's' : ''}, qty{' '}
                {selectedBooking.quantity || 1})
              </p>
              <p>
                <strong className="text-[#302C2A]">Booked On:</strong>{' '}
                {formatDateTime(selectedBooking.created_at)} ·{' '}
                <strong className="text-[#302C2A]">Updated:</strong>{' '}
                {formatDateTime(selectedBooking.updated_at || selectedBooking.created_at)}
              </p>
              <p>
                <strong className="text-[#302C2A]">Totals:</strong> Due{' '}
                {formatPeso(selectedBooking.total_amount_due || 0)} · Paid{' '}
                {formatPeso(selectedBooking.amount_paid || 0)} (
                {selectedBooking.payment_status || 'unpaid'} via{' '}
                {String(selectedBooking.payment_method || 'gcash').toUpperCase()})
              </p>
              <p>
                <strong className="text-[#302C2A]">Security Deposit:</strong>{' '}
                {formatPeso(selectedBooking.deposit_amount || 0)} · Refund:{' '}
                {formatPeso(selectedBooking.refund_amount || 0)} (
                {selectedBooking.refund_status || 'held'})
              </p>
              {selectedBooking.delivery_address && (
                <p>
                  <strong className="text-[#302C2A]">Delivery Address:</strong>{' '}
                  {selectedBooking.delivery_address}
                </p>
              )}
              {selectedBooking.notes && (
                <p>
                  <strong className="text-[#302C2A]">Notes:</strong> {selectedBooking.notes}
                </p>
              )}
              <p className="pt-1 text-[11px] text-[#8B7468]">
                {canCustomerCancel(selectedBooking).reason}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}