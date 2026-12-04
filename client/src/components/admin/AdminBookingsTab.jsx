import { useEffect, useMemo, useState } from 'react';

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'active', label: 'Active' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'rejected', label: 'Rejected' },
];

const PESO_FORMATTER = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatPeso(amount) {
  const num = Number(amount);
  return `₱${PESO_FORMATTER.format(Number.isFinite(num) ? num : 0)}`;
}

function parseValidDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateRangeShort(startStr, endStr) {
  const start = parseValidDate(startStr);
  const end = parseValidDate(endStr);
  if (!start || !end) return '—';

  const sameMonthYear =
    start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const startMonth = start.toLocaleDateString('en-US', { month: 'short' });
  const endMonth = end.toLocaleDateString('en-US', { month: 'short' });

  if (sameMonthYear) {
    return `${startMonth} ${start.getDate()} – ${end.getDate()}, ${end.getFullYear()}`;
  }
  return `${startMonth} ${start.getDate()} – ${endMonth} ${end.getDate()}, ${end.getFullYear()}`;
}

function formatDateTimeFull(dtStr) {
  const dateObj = parseValidDate(dtStr);
  if (!dateObj) return dtStr ? String(dtStr) : '—';
  return dateObj.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function computeDaysCount(startStr, endStr) {
  const start = parseValidDate(startStr);
  const end = parseValidDate(endStr);
  if (!start || !end) return 1;
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return 1;
  return Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
}

function getStatusBadgeMeta(rawStatus) {
  const normalized = String(rawStatus || '').trim().toLowerCase();

  if (normalized === 'pending') {
    return {
      label: 'Pending',
      pillClass: 'bg-[#F9ECDC] text-[#B86A1B]',
      dotClass: 'bg-[#D98A2B]',
    };
  }
  if (['approved', 'preparing', 'ready_for_pickup'].includes(normalized)) {
    const labelMap = {
      approved: 'Approved',
      preparing: 'Preparing',
      ready_for_pickup: 'Ready for Pickup',
    };
    return {
      label: labelMap[normalized],
      pillClass: 'bg-[#E4F0E7] text-[#2B6239]',
      dotClass: 'bg-[#2B6239]',
    };
  }
  if (['active', 'out_for_delivery', 'overdue'].includes(normalized)) {
    const labelMap = {
      active: 'Active',
      out_for_delivery: 'Out for Delivery',
      overdue: 'Overdue',
    };
    return {
      label: labelMap[normalized],
      pillClass: 'bg-[#E3F3EA] text-[#1F6B43]',
      dotClass: 'bg-[#1F6B43]',
    };
  }
  if (normalized === 'completed') {
    return {
      label: 'Completed',
      pillClass: 'bg-[#E6EEF9] text-[#2F5B9E]',
      dotClass: 'bg-[#2F5B9E]',
    };
  }
  if (normalized === 'cancelled') {
    return {
      label: 'Cancelled',
      pillClass: 'bg-[#ECE6DF] text-[#51443C]',
      dotClass: 'bg-[#6E5E53]',
    };
  }
  if (normalized === 'rejected') {
    return {
      label: 'Rejected',
      pillClass: 'bg-[#F9E4E1] text-[#9E3528]',
      dotClass: 'bg-[#9E3528]',
    };
  }

  return {
    label: rawStatus || 'Unknown',
    pillClass: 'bg-[#ECE6DF] text-[#51443C]',
    dotClass: 'bg-[#6E5E53]',
  };
}

export default function AdminBookingsTab({
  bookings = [],
  inspectingId,
  returnForm,
  setReturnForm,
  onStatusChange,
  onMarkPaid,
  onOpenReturnInspector,
  onReturnSubmit,
}) {
  const [activeTab, setActiveTab] = useState('all');
  const [selectedBookingId, setSelectedBookingId] = useState(null);

  const safeBookings = useMemo(
    () => (Array.isArray(bookings) ? bookings : []),
    [bookings]
  );

  const filteredBookings = useMemo(() => {
    if (activeTab === 'all') return safeBookings;
    return safeBookings.filter((booking) => {
      const status = String(booking.status || '').trim().toLowerCase();
      if (activeTab === 'approved') {
        return ['approved', 'preparing', 'ready_for_pickup'].includes(status);
      }
      if (activeTab === 'active') {
        return ['active', 'out_for_delivery', 'overdue'].includes(status);
      }
      return status === activeTab;
    });
  }, [safeBookings, activeTab]);

  const selectedBooking = useMemo(
    () => safeBookings.find((b) => b.id === selectedBookingId) || null,
    [safeBookings, selectedBookingId]
  );

  useEffect(() => {
    if (!selectedBookingId) return;
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setSelectedBookingId(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedBookingId]);

  return (
    <section aria-label="Rentals Management" className="space-y-5 pb-10">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
          RESERVATIONS &amp; DISPATCH
        </p>
        <h2 className="font-editorial mt-1 text-3xl font-semibold tracking-tight text-[#302C2A] sm:text-4xl">
          Rentals Management
        </h2>
        <p className="mt-1 text-xs text-[#51443C] sm:text-sm">
          Review camera reservations, approvals, and active rentals.
        </p>
      </header>

      {/* Status Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter rentals by status"
        className="flex flex-wrap items-center gap-1.5"
      >
        {STATUS_TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-xl px-4 py-2 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A] ${
                isActive
                  ? 'bg-[#302C2A] text-white'
                  : 'bg-transparent text-[#51443C] hover:bg-[#ECE6DF]/70 hover:text-[#302C2A]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Rentals Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#E8D9CD] bg-white">
        <table className="w-full min-w-[780px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E8D9CD] bg-[#FBF8F4] text-[11px] font-semibold uppercase tracking-wider text-[#6E5E53]">
              <th scope="col" className="px-4 py-3.5">Booking ID</th>
              <th scope="col" className="px-4 py-3.5">Customer</th>
              <th scope="col" className="px-4 py-3.5">Equipment</th>
              <th scope="col" className="px-4 py-3.5">Rental Dates</th>
              <th scope="col" className="px-4 py-3.5">Total</th>
              <th scope="col" className="px-4 py-3.5">Status</th>
              <th scope="col" className="px-4 py-3.5 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EFE6DC]">
            {filteredBookings.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#8B7468]">
                  No bookings found in this filter.
                </td>
              </tr>
            ) : (
              filteredBookings.map((booking) => {
                const badge = getStatusBadgeMeta(booking.status);
                const rawRef = booking.booking_ref || `BK-${booking.id}`;
                const displayRef = String(rawRef).startsWith('#') ? rawRef : `#${rawRef}`;
                const qty = Math.max(1, Number(booking.quantity) || 1);
                const cameraLabel = booking.equipment_name
                  ? `${booking.equipment_brand ? `${booking.equipment_brand} ` : ''}${booking.equipment_name}${qty > 1 ? ` × ${qty}` : ''}`
                  : 'Camera Rental';

                return (
                  <tr key={booking.id} className="transition hover:bg-[#FBF8F4]/80">
                    <td className="px-4 py-3.5 font-medium text-[#302C2A]">
                      <div>{displayRef}</div>
                      <span className="text-[10px] uppercase tracking-wider text-[#8B7468]">
                        {booking.fulfillment_type === 'delivery' ? 'Delivery' : 'Pickup'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-[#51443C]">
                      <div className="font-medium text-[#302C2A]">
                        {booking.customer_name || 'Customer'}
                      </div>
                      {booking.customer_phone && (
                        <div className="text-[11px] text-[#8B7468]">{booking.customer_phone}</div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-[#302C2A]">{cameraLabel}</td>
                    <td className="px-4 py-3.5 text-[#51443C]">
                      {formatDateRangeShort(booking.start_date, booking.end_date)}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-[#302C2A]">
                      {formatPeso(booking.total_amount_due)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${badge.pillClass}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`}
                        />
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedBookingId(booking.id)}
                        className="rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-1.5 text-xs font-medium text-[#302C2A] transition hover:bg-[#FBF8F4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A]"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Booking Details & Actions Dialog */}
      {selectedBooking && (() => {
        const b = selectedBooking;
        const badge = getStatusBadgeMeta(b.status);
        const days = computeDaysCount(b.start_date, b.end_date);
        const qty = Math.max(1, Number(b.quantity) || 1);
        const totalDue = Number(b.total_amount_due || 0);
        const amountPaid = Number(b.amount_paid || 0);
        const isPaid =
          String(b.payment_status || '').trim().toLowerCase() === 'paid' ||
          (totalDue > 0 && amountPaid >= totalDue);
        const isInspecting = inspectingId === b.id;
        const statusLower = String(b.status || '').trim().toLowerCase();

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="booking-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedBookingId(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#302C2A]/60 p-3 sm:p-6"
          >
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 text-[#302C2A] shadow-xl sm:p-6">
              <div className="flex items-start justify-between gap-4 border-b border-[#E8D9CD] pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B7468]">
                    {b.booking_ref || `#BK-${b.id}`} ·{' '}
                    {String(b.customer_name || 'CUSTOMER').toUpperCase()}
                    {b.customer_email ? ` (${String(b.customer_email).toUpperCase()})` : ''} ·{' '}
                    {String(b.fulfillment_type || 'pickup').toUpperCase()}
                  </p>
                  <h3
                    id="booking-modal-title"
                    className="font-editorial mt-1 text-2xl font-semibold text-[#302C2A]"
                  >
                    {b.equipment_brand ? `${b.equipment_brand} ` : ''}
                    {b.equipment_name || 'Camera Rental'} × {qty}
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${badge.pillClass}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`}
                    />
                    {badge.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedBookingId(null)}
                    className="rounded-xl border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
                  >
                    Close
                  </button>
                </div>
              </div>

              <div className="mt-4 space-y-2 rounded-xl border border-[#E8D9CD] bg-white p-4 text-xs text-[#51443C]">
                <p>
                  <strong className="font-medium text-[#302C2A]">Booked on:</strong>{' '}
                  {formatDateTimeFull(b.created_at)}
                  {b.customer_phone ? ` · ${b.customer_phone}` : ''}
                </p>
                <p>
                  <strong className="font-medium text-[#302C2A]">Rental Window:</strong>{' '}
                  {formatDateTimeFull(b.start_date)} → {formatDateTimeFull(b.end_date)} ({days}{' '}
                  {days === 1 ? 'day' : 'days'})
                </p>
                <p>
                  <strong className="font-medium text-[#302C2A]">Total Due:</strong>{' '}
                  {formatPeso(totalDue)} ·{' '}
                  <strong className="font-medium text-[#302C2A]">Paid:</strong>{' '}
                  {formatPeso(amountPaid)} ({b.payment_status || 'unpaid'} via{' '}
                  {String(b.payment_method || 'cash').toUpperCase()}
                  {b.payment_reference ? ` · Ref: ${b.payment_reference}` : ''}) ·{' '}
                  <strong className="font-medium text-[#302C2A]">Deposit:</strong>{' '}
                  {formatPeso(b.deposit_amount)} ({b.refund_status || 'held'})
                </p>
                {b.delivery_address && (
                  <p>
                    <strong className="font-medium text-[#302C2A]">Delivery Address:</strong>{' '}
                    {b.delivery_address}
                  </p>
                )}
                {b.notes && (
                  <p>
                    <strong className="font-medium text-[#302C2A]">Shoot Notes:</strong> {b.notes}
                  </p>
                )}
              </div>

              {/* Workflow Actions */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {statusLower === 'pending' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStatusChange?.(b.id, 'approved')}
                      className="rounded-xl bg-[#302C2A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
                    >
                      Approve Reservation
                    </button>
                    <button
                      type="button"
                      onClick={() => onStatusChange?.(b.id, 'rejected')}
                      className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs font-medium text-[#9E3528] hover:bg-[#F9E4E1]"
                    >
                      Reject
                    </button>
                  </>
                )}

                {statusLower === 'approved' && (
                  <button
                    type="button"
                    onClick={() => onStatusChange?.(b.id, 'preparing', 'preparing')}
                    className="rounded-xl bg-[#302C2A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
                  >
                    Start Preparing
                  </button>
                )}

                {statusLower === 'preparing' && (
                  <button
                    type="button"
                    onClick={() =>
                      onStatusChange?.(
                        b.id,
                        b.fulfillment_type === 'delivery' ? 'out_for_delivery' : 'ready_for_pickup',
                        b.fulfillment_type === 'delivery' ? 'dispatched' : 'preparing'
                      )
                    }
                    className="rounded-xl bg-[#302C2A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
                  >
                    {b.fulfillment_type === 'delivery'
                      ? 'Mark Out for Delivery'
                      : 'Mark Ready for Pickup'}
                  </button>
                )}

                {['ready_for_pickup', 'out_for_delivery'].includes(statusLower) && (
                  <button
                    type="button"
                    onClick={() => onStatusChange?.(b.id, 'active', 'delivered')}
                    className="rounded-xl bg-[#302C2A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
                  >
                    Mark Active Rental
                  </button>
                )}

                {!isPaid && !['cancelled', 'rejected', 'completed'].includes(statusLower) && (
                  <button
                    type="button"
                    onClick={() => onMarkPaid?.(b)}
                    className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
                  >
                    Record Full Payment ({formatPeso(totalDue)})
                  </button>
                )}

                {['active', 'overdue'].includes(statusLower) && (
                  <button
                    type="button"
                    onClick={() => onOpenReturnInspector?.(b)}
                    className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
                  >
                    {isInspecting ? 'Hide Return Inspector' : 'Inspect Return'}
                  </button>
                )}
              </div>

              {/* Return Inspector Form */}
              {isInspecting && returnForm && setReturnForm && (
                <form
                  onSubmit={(e) => onReturnSubmit?.(e, b.id)}
                  className="mt-4 space-y-3 rounded-xl border border-[#E8D9CD] bg-white p-4 text-xs"
                >
                  <p className="font-semibold text-[#302C2A]">Return &amp; Deposit Inspection</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor={`return-cond-${b.id}`}
                        className="block text-[11px] font-medium text-[#51443C]"
                      >
                        Condition
                      </label>
                      <select
                        id={`return-cond-${b.id}`}
                        value={returnForm.return_condition}
                        onChange={(e) =>
                          setReturnForm({ ...returnForm, return_condition: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-2.5 py-1.5 text-xs"
                      >
                        <option value="good">Good</option>
                        <option value="fair">Fair</option>
                        <option value="damaged">Damaged</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor={`return-late-${b.id}`}
                        className="block text-[11px] font-medium text-[#51443C]"
                      >
                        Late Fee (₱)
                      </label>
                      <input
                        id={`return-late-${b.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={returnForm.late_fee}
                        onChange={(e) =>
                          setReturnForm({ ...returnForm, late_fee: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`return-refund-${b.id}`}
                        className="block text-[11px] font-medium text-[#51443C]"
                      >
                        Deposit Refund (₱)
                      </label>
                      <input
                        id={`return-refund-${b.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={returnForm.deposit_refund_amount}
                        onChange={(e) =>
                          setReturnForm({
                            ...returnForm,
                            deposit_refund_amount: e.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`return-notes-${b.id}`}
                      className="block text-[11px] font-medium text-[#51443C]"
                    >
                      Inspection Notes
                    </label>
                    <input
                      id={`return-notes-${b.id}`}
                      type="text"
                      value={returnForm.inspection_notes}
                      onChange={(e) =>
                        setReturnForm({ ...returnForm, inspection_notes: e.target.value })
                      }
                      placeholder="Sensor check, accessories verified, notes..."
                      className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="rounded-xl bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
                    >
                      Complete Return
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        );
      })()}
    </section>
  );
}