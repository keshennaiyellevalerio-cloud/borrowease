import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../services/api';

const TRACKER_STAGES = [
  { key: 'submitted', label: 'Reservation Submitted' },
  { key: 'waiting_approval', label: 'Waiting for Approval' },
  { key: 'approved', label: 'Approved' },
  { key: 'preparing', label: 'Preparing Equipment' },
  { key: 'ready_dispatched', label: 'Ready for Pickup / Dispatched' },
  { key: 'active', label: 'Active Rental' },
  { key: 'completed', label: 'Returned & Completed' },
];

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
  const blockedStatuses = ['cancelled', 'completed', 'returned', 'active', 'overdue', 'rejected'];
  if (blockedStatuses.includes(String(booking.status || '').toLowerCase())) {
    return { allowed: false, reason: `Status is ${booking.status}` };
  }
  const paidAmount = Number(booking.amount_paid || 0);
  const daysUntilStart = (new Date(booking.start_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24);

  if (daysUntilStart <= 7) {
    return {
      allowed: false,
      reason: 'Reservations within 7 days of rental start cannot be cancelled self-serve',
    };
  }
  return {
    allowed: true,
    reason:
      paidAmount > 0
        ? 'Eligible for cancellation & deposit refund (> 7 days before start)'
        : 'Eligible for cancellation (> 7 days before start)',
  };
}

export default function CustomerPortal({
  currentUser,
  refreshKey = 0,
  onBrowseCatalog,
}) {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('all');
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [cancelingId, setCancelingId] = useState(null);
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
    return { total, pending, active, completed };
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

  async function handleConfirmCancel(booking) {
    if (cancelingId) return;
    setFeedback({ type: '', text: '' });
    setCancelingId(booking.id);
    try {
      const res = await apiRequest(`/bookings/${booking.id}/cancel`, {
        method: 'PATCH',
      });
      setConfirmCancelId(null);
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
        {onBrowseCatalog && (
          <button
            type="button"
            onClick={onBrowseCatalog}
            className="rounded-lg bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
          >
            Browse Equipment Catalog
          </button>
        )}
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

      {/* Upcoming Schedule + Recent Activity */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E8D9CD] bg-white p-5 lg:col-span-6">
          <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
            Upcoming Rental Schedule
          </h3>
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
                  <span className="rounded-full border border-[#E8D9CD] bg-white px-2.5 py-1 text-[11px] font-medium capitalize text-[#51443C]">
                    {item.fulfillment_type}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#8B7468]">No upcoming shoots scheduled yet.</p>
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
                    <span className="capitalize">{String(act.status || '').replaceAll('_', ' ')}</span>
                  </div>
                  <span className="text-[11px] text-[#8B7468]">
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
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-editorial text-3xl font-semibold text-[#302C2A]">
          Reservations &amp; 7-Stage Progress
        </h3>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: 'All' },
            { id: 'pending', label: 'Pending' },
            { id: 'active', label: 'Active / Preparing' },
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
            const isRejectedOrCancelled = ['rejected', 'cancelled'].includes(
              String(booking.status || '').toLowerCase()
            );

            return (
              <div
                key={booking.id}
                className="rounded-2xl border border-[#E8D9CD] bg-white p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F1E9E0] pb-4">
                  <div className="flex items-start gap-4">
                    {booking.equipment_image && (
                      <img
                        src={booking.equipment_image}
                        alt={booking.equipment_name}
                        className="h-16 w-20 rounded-lg border border-[#E8D9CD] object-cover"
                      />
                    )}
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                        {booking.booking_ref} · {String(booking.fulfillment_type || 'pickup').toUpperCase()}
                      </p>
                      <h4 className="font-editorial text-2xl font-semibold text-[#302C2A]">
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

                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[#F1E9E0] px-3 py-1 text-xs font-semibold capitalize text-[#302C2A]">
                      {String(booking.status || 'pending').replaceAll('_', ' ')}
                    </span>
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

                {/* Inline Cancellation Confirmation Box */}
                {cancelInfo.allowed && isConfirming && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D7B8AE] bg-[#F7F3EE] p-3.5 text-xs text-[#302C2A]">
                    <div>
                      <p className="font-semibold">
                        Confirm cancellation for {booking.booking_ref}?
                      </p>
                      <p className="mt-0.5 text-[#51443C]">
                        {hasPaidDeposit
                          ? `Since this booking is more than 7 days away, your ₱${Number(
                              booking.amount_paid || 0
                            ).toLocaleString()} deposit/payment will be marked for refund.`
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
                      ? `Booking ${String(booking.status).toUpperCase()}`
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
                      Total Due: <strong>₱{Number(booking.total_amount_due || 0).toLocaleString()}</strong>
                    </span>
                    <span>
                      Paid: <strong>₱{Number(booking.amount_paid || 0).toLocaleString()}</strong> (
                      <span className="capitalize">{booking.payment_status || 'unpaid'}</span>)
                    </span>
                    <span>
                      Deposit: <strong>₱{Number(booking.deposit_amount || 0).toLocaleString()}</strong> (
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
    </section>
  );
}