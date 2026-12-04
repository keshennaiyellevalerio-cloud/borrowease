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

export default function AdminBookingsTab({
  bookings,
  inspectingId,
  returnForm,
  setReturnForm,
  onStatusChange,
  onMarkPaid,
  onOpenReturnInspector,
  onReturnSubmit,
}) {
  if (bookings.length === 0) {
    return (
      <div className="mt-8 rounded-xl border border-[#E8D9CD] bg-white p-8 text-center text-sm text-[#8B7468]">
        No reservations found yet.
      </div>
    );
  }

  return (
    <div className="mt-8 space-y-4">
      {bookings.map((b) => (
        <div key={b.id} className="rounded-xl border border-[#E8D9CD] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="text-xs font-semibold uppercase text-[#8B7468]">
                {b.booking_ref} · {b.customer_name} ({b.customer_email}) ·{' '}
                {String(b.fulfillment_type || 'pickup').toUpperCase()}
              </span>
              <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
                {b.equipment_name || 'Camera Gear'} × {b.quantity || 1}
              </h3>
              <p className="mt-1 text-xs text-[#51443C]">
                <strong>Booked on:</strong> {formatDateTime(b.created_at)}
                {b.customer_phone ? ` · ${b.customer_phone}` : ''}
              </p>
              <p className="mt-0.5 text-xs text-[#51443C]">
                <strong>Rental Window:</strong> {formatDateTime(b.start_date)} →{' '}
                {formatDateTime(b.end_date)} ({b.rental_days || 1} day
                {(b.rental_days || 1) > 1 ? 's' : ''})
              </p>
              <p className="mt-0.5 text-xs text-[#51443C]">
                Total Due: ₱{Number(b.total_amount_due || 0).toLocaleString()} · Paid: ₱
                {Number(b.amount_paid || 0).toLocaleString()} ({b.payment_status || 'unpaid'}
                {b.payment_method ? ` via ${String(b.payment_method).toUpperCase()}` : ''}
                {b.payment_reference ? ` · Ref: ${b.payment_reference}` : ''}) · Deposit: ₱
                {Number(b.deposit_amount || 0).toLocaleString()} ({b.refund_status || 'held'})
              </p>
              {b.fulfillment_type === 'delivery' && b.delivery_address && (
                <p className="mt-0.5 text-xs text-[#8B7468]">
                  <strong>Delivery Address:</strong> {b.delivery_address}
                </p>
              )}
            </div>
            <span className="rounded-full bg-[#F1E9E0] px-3 py-1 text-xs font-semibold capitalize">
              {String(b.status || '').replaceAll('_', ' ')}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {b.status === 'pending' && (
              <>
                <button
                  type="button"
                  onClick={() => onStatusChange(b.id, 'approved')}
                  className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#51443C]"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => onStatusChange(b.id, 'rejected')}
                  className="rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-1.5 text-xs font-medium text-[#51443C] hover:bg-[#F7F3EE]"
                >
                  Reject
                </button>
              </>
            )}
            {b.status === 'approved' && (
              <button
                type="button"
                onClick={() => onStatusChange(b.id, 'preparing')}
                className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#51443C]"
              >
                Start Preparing Gear
              </button>
            )}
            {b.status === 'preparing' && (
              <button
                type="button"
                onClick={() =>
                  onStatusChange(
                    b.id,
                    b.fulfillment_type === 'delivery' ? 'out_for_delivery' : 'ready_for_pickup',
                    b.fulfillment_type === 'delivery' ? 'dispatched' : 'ready'
                  )
                }
                className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#51443C]"
              >
                {b.fulfillment_type === 'delivery'
                  ? 'Dispatch for Delivery'
                  : 'Mark Ready for Pickup'}
              </button>
            )}
            {['ready_for_pickup', 'out_for_delivery'].includes(b.status) && (
              <button
                type="button"
                onClick={() => onStatusChange(b.id, 'active', 'delivered')}
                className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#51443C]"
              >
                Release / Start Rental
              </button>
            )}
            {['active', 'overdue'].includes(b.status) && (
              <button
                type="button"
                onClick={() => onOpenReturnInspector(b)}
                className="rounded-lg bg-[#51443C] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#302C2A]"
              >
                Inspect Return &amp; Deposit
              </button>
            )}
            {b.payment_status !== 'paid' && !['cancelled', 'rejected'].includes(b.status) && (
              <button
                type="button"
                onClick={() => onMarkPaid(b)}
                className="rounded-lg border border-[#E8D9CD] bg-[#F7F3EE] px-3.5 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
              >
                Record Full Payment (₱{Number(b.total_amount_due || 0).toLocaleString()})
              </button>
            )}
          </div>

          {inspectingId === b.id && (
            <form
              onSubmit={(e) => onReturnSubmit(e, b.id)}
              className="mt-4 grid gap-3 rounded-lg bg-[#F7F3EE] p-4 text-xs sm:grid-cols-4"
            >
              <div>
                <label className="block font-medium">Condition</label>
                <select
                  value={returnForm.return_condition}
                  onChange={(e) =>
                    setReturnForm({ ...returnForm, return_condition: e.target.value })
                  }
                  className="mt-1 w-full rounded border border-[#E8D9CD] bg-white px-2.5 py-1.5"
                >
                  <option value="good">Good</option>
                  <option value="fair">Fair</option>
                  <option value="damaged">Damaged</option>
                </select>
              </div>
              <div>
                <label className="block font-medium">Late Fee (₱)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={returnForm.late_fee}
                  onChange={(e) => setReturnForm({ ...returnForm, late_fee: e.target.value })}
                  className="mt-1 w-full rounded border border-[#E8D9CD] bg-white px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-medium">Additional Charges (₱)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={returnForm.additional_charges}
                  onChange={(e) =>
                    setReturnForm({
                      ...returnForm,
                      additional_charges: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded border border-[#E8D9CD] bg-white px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-medium">Deposit Refund (₱)</label>
                <input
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
                  className="mt-1 w-full rounded border border-[#E8D9CD] bg-white px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium">Missing Accessories</label>
                <input
                  type="text"
                  value={returnForm.missing_accessories}
                  onChange={(e) =>
                    setReturnForm({
                      ...returnForm,
                      missing_accessories: e.target.value,
                    })
                  }
                  placeholder="None"
                  className="mt-1 w-full rounded border border-[#E8D9CD] bg-white px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium">Inspection Notes</label>
                <input
                  type="text"
                  value={returnForm.inspection_notes}
                  onChange={(e) =>
                    setReturnForm({ ...returnForm, inspection_notes: e.target.value })
                  }
                  placeholder="Sensor clean, battery charged..."
                  className="mt-1 w-full rounded border border-[#E8D9CD] bg-white px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-4">
                <button
                  type="submit"
                  className="rounded-lg bg-[#302C2A] px-4 py-2 text-xs font-medium text-white"
                >
                  Complete Return Inspection
                </button>
              </div>
            </form>
          )}
        </div>
      ))}
    </div>
  );
}