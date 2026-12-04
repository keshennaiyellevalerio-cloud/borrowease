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

export function AdminPaymentsTab({ bookings, onMarkPaid }) {
  return (
    <div className="mt-6 rounded-2xl border border-[#E8D9CD] bg-white p-6">
      <h2 className="font-editorial text-3xl font-semibold">Payments &amp; Deposits</h2>
      <p className="text-xs text-[#8B7468]">Admin Studio · Payments</p>
      <div className="mt-5 divide-y divide-[#E8D9CD] text-xs">
        {bookings.map((b) => (
          <div
            key={b.id}
            className="flex flex-wrap items-center justify-between gap-4 py-3.5"
          >
            <div>
              <strong className="text-[#302C2A]">{b.booking_ref}</strong> ·{' '}
              <span>{b.customer_name}</span>
              <div className="mt-0.5 text-[#51443C]">
                Due: ₱{Number(b.total_amount_due || 0).toLocaleString()} · Paid: ₱
                {Number(b.amount_paid || 0).toLocaleString()} ({b.payment_status || 'unpaid'}) ·
                Deposit: ₱{Number(b.deposit_amount || 0).toLocaleString()} (
                {b.refund_status || 'held'})
              </div>
            </div>
            {b.payment_status !== 'paid' && !['cancelled', 'rejected'].includes(b.status) && (
              <button
                type="button"
                onClick={() => onMarkPaid(b)}
                className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#51443C]"
              >
                Mark Paid
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminCustomersTab({ customers }) {
  return (
    <div className="mt-6 rounded-2xl border border-[#E8D9CD] bg-white p-6">
      <h2 className="font-editorial text-3xl font-semibold">Customer Management</h2>
      <p className="text-xs text-[#8B7468]">Admin Studio · Customers</p>
      {customers.length === 0 ? (
        <p className="mt-4 text-xs text-[#8B7468]">No customer records found.</p>
      ) : (
        <div className="mt-4 divide-y divide-[#E8D9CD] text-xs">
          {customers.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <strong className="text-[#302C2A]">{c.full_name}</strong> · <span>{c.email}</span>
                {c.phone_number && (
                  <div className="text-[11px] text-[#8B7468]">{c.phone_number}</div>
                )}
              </div>
              <span className="rounded-full bg-[#F7F3EE] px-3 py-1 text-[11px]">
                {c.total_bookings || 0} bookings
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminLogsTab({ logs }) {
  return (
    <div className="mt-6 rounded-2xl border border-[#E8D9CD] bg-white p-6">
      <h2 className="font-editorial text-3xl font-semibold">Activity Logs</h2>
      <p className="text-xs text-[#8B7468]">Admin Studio · Recent Activity</p>
      {logs.length === 0 ? (
        <p className="mt-4 text-xs text-[#8B7468]">No activity logs recorded yet.</p>
      ) : (
        <div className="mt-4 divide-y divide-[#E8D9CD]">
          {logs.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-baseline justify-between gap-2 py-3 text-xs"
            >
              <div>
                <span className="font-semibold text-[#302C2A]">{entry.action}</span>
                {entry.description && (
                  <span className="text-[#51443C]"> — {entry.description}</span>
                )}
              </div>
              <span className="text-[11px] text-[#8B7468]">
                {entry.admin_name ? `${entry.admin_name} · ` : ''}
                {formatDateTime(entry.created_at)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}