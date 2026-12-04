import { useMemo, useState } from 'react';

const RETURN_TABS = [
  { key: 'pending', label: 'Pending Returns' },
  { key: 'completed', label: 'Completed Returns' },
  { key: 'all', label: 'All Returns' },
];

const PESO_FORMATTER = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatPeso(amount) {
  const num = Number(amount);
  return `₱${PESO_FORMATTER.format(Number.isFinite(num) ? num : 0)}`;
}

function formatReturnDate(dateValue) {
  if (!dateValue) return '—';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function normalizeReturnRecord(booking, index) {
  const statusLower = String(booking.status || '').trim().toLowerCase();
  const isCompleted = statusLower === 'completed';
  const returnNum = String(index + 1).padStart(3, '0');
  const rawBookingRef = booking.booking_ref || `BK-${booking.id}`;
  const formattedBookingRef = String(rawBookingRef).startsWith('#')
    ? String(rawBookingRef)
    : `#${rawBookingRef}`;

  return {
    id: booking.id,
    returnId: booking.return_code || `#RT-${returnNum}`,
    bookingId: formattedBookingRef,
    customerName: booking.customer_name || 'Customer',
    equipmentLabel: booking.equipment_name
      ? `${booking.equipment_brand ? `${booking.equipment_brand} ` : ''}${booking.equipment_name}`
      : 'Camera Rental',
    returnDate: formatReturnDate(booking.actual_return_date || booking.end_date),
    isCompleted,
    statusLabel: isCompleted ? 'Completed' : 'Pending',
    totalDue: Number(booking.total_amount_due || 0),
    depositAmount: Number(booking.deposit_amount || 0),
    raw: booking,
  };
}

export default function AdminReturnsTab({
  bookings = [],
  inspectingId,
  returnForm,
  setReturnForm,
  onOpenReturnInspector,
  onReturnSubmit,
}) {
  const [activeTab, setActiveTab] = useState('pending');

  const returnRecords = useMemo(() => {
    const list = Array.isArray(bookings) ? bookings : [];
    const candidateBookings = list.filter((b) => {
      const st = String(b.status || '').trim().toLowerCase();
      return ['active', 'overdue', 'completed', 'ready_for_pickup', 'out_for_delivery'].includes(st);
    });

    return candidateBookings.map((item, idx) => normalizeReturnRecord(item, idx));
  }, [bookings]);

  const filteredRecords = useMemo(() => {
    if (activeTab === 'all') return returnRecords;
    if (activeTab === 'completed') {
      return returnRecords.filter((rec) => rec.isCompleted);
    }
    return returnRecords.filter((rec) => !rec.isCompleted);
  }, [returnRecords, activeTab]);

  const activeInspectRecord = useMemo(
    () => filteredRecords.find((rec) => rec.id === inspectingId) || null,
    [filteredRecords, inspectingId]
  );

  return (
    <section aria-label="Returns Management" className="space-y-5 pb-10">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
          CHECK-IN &amp; DEPOSITS
        </p>
        <h2 className="font-editorial mt-1 text-3xl font-semibold tracking-tight text-[#302C2A] sm:text-4xl">
          Returns Management
        </h2>
        <p className="mt-1 text-xs text-[#51443C] sm:text-sm">
          Inspect returned cameras, log fees, and process deposit refunds.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="Filter returns by status"
        className="flex flex-wrap items-center gap-1.5"
      >
        {RETURN_TABS.map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-xl px-4 py-2 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A] ${
                isSelected
                  ? 'bg-[#302C2A] text-white'
                  : 'bg-transparent text-[#51443C] hover:bg-[#ECE6DF]/70 hover:text-[#302C2A]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#E8D9CD] bg-white">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#EFE6DC] text-[11px] font-medium text-[#8B7468]">
              <th scope="col" className="px-5 py-3.5">Return ID</th>
              <th scope="col" className="px-5 py-3.5">Booking ID</th>
              <th scope="col" className="px-5 py-3.5">Customer</th>
              <th scope="col" className="px-5 py-3.5">Return Date</th>
              <th scope="col" className="px-5 py-3.5">Status</th>
              <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F4ECE3]">
            {filteredRecords.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-xs text-[#8B7468]">
                  No returns found in this tab.
                </td>
              </tr>
            ) : (
              filteredRecords.map((rec) => {
                const isInspecting = inspectingId === rec.id;

                return (
                  <tr key={rec.id} className="transition hover:bg-[#FBF8F4]/70">
                    <td className="px-5 py-4 font-medium text-[#51443C]">{rec.returnId}</td>
                    <td className="px-5 py-4 font-medium text-[#51443C]">{rec.bookingId}</td>
                    <td className="px-5 py-4 font-medium text-[#302C2A]">{rec.customerName}</td>
                    <td className="px-5 py-4 text-[#51443C]">{rec.returnDate}</td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold ${
                          rec.isCompleted
                            ? 'bg-[#E4F0E7] text-[#2B6239]'
                            : 'bg-[#F9ECDC] text-[#B86A1B]'
                        }`}
                      >
                        {rec.statusLabel}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      {rec.isCompleted ? (
                        <span aria-label="Completed return" className="text-[#8B7468]">
                          —
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenReturnInspector?.(rec.raw)}
                          className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#51443C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A]"
                        >
                          {isInspecting ? 'Close' : 'Inspect'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {activeInspectRecord && returnForm && setReturnForm && (
        <form
          onSubmit={(e) => onReturnSubmit?.(e, activeInspectRecord.id)}
          className="space-y-4 rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8D9CD] pb-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B7468]">
                {activeInspectRecord.returnId} · {activeInspectRecord.bookingId} ·{' '}
                {activeInspectRecord.customerName}
              </p>
              <h3 className="font-editorial mt-0.5 text-xl font-semibold text-[#302C2A]">
                {activeInspectRecord.equipmentLabel}
              </h3>
            </div>
            <div className="text-right text-[11px] text-[#51443C]">
              <span>
                Security Deposit:{' '}
                <strong className="text-[#302C2A]">
                  {formatPeso(activeInspectRecord.depositAmount)}
                </strong>
              </span>
              <span className="mx-2 text-[#CBB8A6]">|</span>
              <span>
                Total:{' '}
                <strong className="text-[#302C2A]">
                  {formatPeso(activeInspectRecord.totalDue)}
                </strong>
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor={`return-condition-${activeInspectRecord.id}`}
                className="block text-[11px] font-medium text-[#51443C]"
              >
                Equipment Condition
              </label>
              <select
                id={`return-condition-${activeInspectRecord.id}`}
                value={returnForm.return_condition}
                onChange={(e) =>
                  setReturnForm({ ...returnForm, return_condition: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
              >
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="damaged">Damaged</option>
              </select>
            </div>

            <div>
              <label
                htmlFor={`return-late-fee-${activeInspectRecord.id}`}
                className="block text-[11px] font-medium text-[#51443C]"
              >
                Late Fee (₱)
              </label>
              <input
                id={`return-late-fee-${activeInspectRecord.id}`}
                type="number"
                min="0"
                step="0.01"
                value={returnForm.late_fee}
                onChange={(e) =>
                  setReturnForm({ ...returnForm, late_fee: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`return-deposit-refund-${activeInspectRecord.id}`}
                className="block text-[11px] font-medium text-[#51443C]"
              >
                Deposit Refund (₱)
              </label>
              <input
                id={`return-deposit-refund-${activeInspectRecord.id}`}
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
                className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`return-inspection-notes-${activeInspectRecord.id}`}
              className="block text-[11px] font-medium text-[#51443C]"
            >
              Inspection Notes
            </label>
            <input
              id={`return-inspection-notes-${activeInspectRecord.id}`}
              type="text"
              value={returnForm.inspection_notes}
              onChange={(e) =>
                setReturnForm({ ...returnForm, inspection_notes: e.target.value })
              }
              placeholder="Check lens mount, sensor, battery, and accessories..."
              className="mt-1 w-full rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => onOpenReturnInspector?.(activeInspectRecord.raw)}
              className="rounded-xl border border-[#E8D9CD] bg-white px-4 py-2 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
            >
              Complete Return
            </button>
          </div>
        </form>
      )}
    </section>
  );
}