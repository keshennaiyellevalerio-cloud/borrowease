import { useEffect, useMemo, useState } from 'react';

const PESO_FORMATTER = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const LOGS_PER_PAGE = 15;

function formatPeso(amount) {
  const num = Number(amount);
  return `₱${PESO_FORMATTER.format(Number.isFinite(num) ? num : 0)}`;
}

function parseValidDate(val) {
  if (!val) return null;
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateTime(val) {
  const d = parseValidDate(val);
  if (!d) return val ? String(val) : '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatShortDate(val) {
  const d = parseValidDate(val);
  if (!d) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getPaymentStatusMeta(booking) {
  const bookingStatus = String(booking?.status || '').trim().toLowerCase();
  const refundStatus = String(booking?.refund_status || '').trim().toLowerCase();
  const payStatus = String(booking?.payment_status || '').trim().toLowerCase();
  const totalDue = Number(booking?.total_amount_due || 0);
  const amountPaid = Number(booking?.amount_paid || 0);

  if (refundStatus === 'refunded' || payStatus === 'refunded') {
    return {
      key: 'refunded',
      label: 'Deposit Refunded',
      pillClass: 'bg-[#E6EEF9] text-[#2F5B9E]',
    };
  }
  if (payStatus === 'paid' || (totalDue > 0 && amountPaid >= totalDue)) {
    return {
      key: 'paid',
      label: 'Paid',
      pillClass: 'bg-[#E4F0E7] text-[#2B6239]',
    };
  }
  if (['cancelled', 'rejected'].includes(bookingStatus)) {
    return {
      key: 'closed',
      label: payStatus === 'partially_paid' ? 'Partially Paid (Closed)' : 'Unpaid (Closed)',
      pillClass: 'bg-[#ECE6DF] text-[#51443C]',
    };
  }
  return {
    key: 'pending',
    label: payStatus === 'partially_paid' ? 'Partially Paid' : 'Pending',
    pillClass: 'bg-[#F9ECDC] text-[#B86A1B]',
  };
}

const PAYMENT_TABS = [
  { key: 'all', label: 'All' },
  { key: 'paid', label: 'Paid' },
  { key: 'pending', label: 'Pending' },
  { key: 'refunded', label: 'Refunded' },
];

export function AdminPaymentsTab({ bookings = [], onMarkPaid, onRefundDeposit }) {
  const [activeTab, setActiveTab] = useState('all');

  const safeBookings = useMemo(
    () => (Array.isArray(bookings) ? bookings : []),
    [bookings]
  );

  const filteredRows = useMemo(() => {
    return safeBookings
      .map((b, idx) => {
        const bookingStatus = String(b.status || '').trim().toLowerCase();
        const refundStatus = String(b.refund_status || 'held').trim().toLowerCase();
        const depositAmount = Number(b.deposit_amount || 0);
        const statusMeta = getPaymentStatusMeta(b);

        const rawPaymentId = b.payment_id || b.id || idx + 1;
        const formattedPaymentId = String(rawPaymentId).startsWith('#')
          ? String(rawPaymentId)
          : `#PMT-${String(rawPaymentId).padStart(3, '0')}`;

        const rawBookingRef = b.booking_ref || `BK-${b.id}`;
        const formattedBookingRef = String(rawBookingRef).startsWith('#')
          ? String(rawBookingRef)
          : `#${rawBookingRef}`;

        const displayAmount =
          statusMeta.key === 'paid'
            ? Number(b.amount_paid || b.total_amount_due || 0)
            : Number(b.total_amount_due || b.amount_paid || 0);

        const rawMethod = String(b.payment_method || 'GCash').trim();
        const formattedMethod =
          rawMethod.toLowerCase() === 'bank_transfer'
            ? 'Bank Transfer'
            : rawMethod.toLowerCase() === 'gcash'
            ? 'GCash'
            : rawMethod.charAt(0).toUpperCase() + rawMethod.slice(1);

        const canMarkPaid =
          statusMeta.key !== 'paid' &&
          statusMeta.key !== 'refunded' &&
          statusMeta.key !== 'closed' &&
          !['cancelled', 'rejected'].includes(bookingStatus);

        const canRefundDeposit =
          !canMarkPaid &&
          depositAmount > 0 &&
          refundStatus === 'held' &&
          bookingStatus !== 'pending';

        return {
          booking: b,
          id: b.id ?? idx,
          paymentId: formattedPaymentId,
          bookingId: formattedBookingRef,
          customerName: b.customer_name || 'Customer',
          amount: displayAmount,
          method: formattedMethod,
          statusMeta,
          dateLabel: formatShortDate(b.payment_date || b.created_at),
          canMarkPaid,
          canRefundDeposit,
        };
      })
      .filter((row) => {
        if (activeTab === 'all') return true;
        if (activeTab === 'pending') return row.statusMeta.key === 'pending';
        return row.statusMeta.key === activeTab;
      });
  }, [safeBookings, activeTab]);

  return (
    <section aria-label="Payments and Financials" className="space-y-5 pb-10">
      <header>
        <h2 className="font-editorial text-3xl font-semibold tracking-tight text-[#302C2A] sm:text-4xl">
          Payments &amp; Financials
        </h2>
        <p className="mt-1 text-xs text-[#8B7468]">
          Admin Studio &gt; <span className="font-medium text-[#51443C]">Payments</span>
        </p>
      </header>

      <div
        role="tablist"
        aria-label="Filter payments by status"
        className="flex flex-wrap items-center gap-1.5"
      >
        {PAYMENT_TABS.map((tab) => {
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
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#EFE6DC] text-[11px] font-medium text-[#8B7468]">
              <th scope="col" className="px-5 py-3.5">Payment ID</th>
              <th scope="col" className="px-5 py-3.5">Booking ID</th>
              <th scope="col" className="px-5 py-3.5">Customer</th>
              <th scope="col" className="px-5 py-3.5">Amount</th>
              <th scope="col" className="px-5 py-3.5">Method</th>
              <th scope="col" className="px-5 py-3.5">Status</th>
              <th scope="col" className="px-5 py-3.5">Date</th>
              <th scope="col" className="px-5 py-3.5 text-right">Action</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F4ECE3]">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-5 py-10 text-center text-xs text-[#8B7468]">
                  No payment records match this filter.
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr key={row.id} className="transition hover:bg-[#FBF8F4]/70">
                  <td className="px-5 py-4 font-medium text-[#51443C]">{row.paymentId}</td>
                  <td className="px-5 py-4 font-medium text-[#51443C]">{row.bookingId}</td>
                  <td className="px-5 py-4 font-medium text-[#302C2A]">{row.customerName}</td>
                  <td className="px-5 py-4 font-semibold text-[#302C2A]">
                    {formatPeso(row.amount)}
                  </td>
                  <td className="px-5 py-4 text-[#51443C]">{row.method}</td>
                  <td className="px-5 py-4">
                    <span
                      className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold ${row.statusMeta.pillClass}`}
                    >
                      {row.statusMeta.label}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-[#51443C]">{row.dateLabel}</td>
                  <td className="px-5 py-4 text-right">
                    {row.canMarkPaid ? (
                      <button
                        type="button"
                        onClick={() => onMarkPaid?.(row.booking)}
                        className="rounded-lg bg-[#302C2A] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#51443C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A]"
                      >
                        Mark Paid
                      </button>
                    ) : row.canRefundDeposit ? (
                      <button
                        type="button"
                        onClick={() => onRefundDeposit?.(row.booking)}
                        className="rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-1.5 text-xs font-medium text-[#302C2A] transition hover:bg-[#F1E9E0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A]"
                      >
                        Refund Deposit
                      </button>
                    ) : (
                      <span className="text-[#8B7468]">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function AdminCustomersTab({ customers = [] }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  const safeCustomers = useMemo(
    () => (Array.isArray(customers) ? customers : []),
    [customers]
  );

  useEffect(() => {
    if (!selectedCustomer) return;
    function handleKeyDown(e) {
      if (e.key === 'Escape') setSelectedCustomer(null);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedCustomer]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return safeCustomers
      .map((c, idx) => {
        const rawStatus = String(c.account_status || c.status || 'Active').trim();
        const isInactive = ['inactive', 'suspended', 'disabled'].includes(
          rawStatus.toLowerCase()
        );
        const custCode = `#CUST-${String(c.id ?? idx + 1).padStart(3, '0')}`;

        return {
          raw: c,
          id: c.id ?? idx,
          custCode,
          fullName: c.full_name || 'Customer',
          email: c.email || '—',
          phone: c.phone_number || '—',
          totalBookings: Math.max(0, Number(c.total_bookings || 0)),
          statusLabel: isInactive ? 'Inactive' : 'Active',
          isInactive,
          joinedDate: formatShortDate(c.created_at),
        };
      })
      .filter((row) => {
        const matchesStatus =
          statusFilter === 'All' ||
          (statusFilter === 'Active' && !row.isInactive) ||
          (statusFilter === 'Inactive' && row.isInactive);

        const matchesSearch =
          !q ||
          row.fullName.toLowerCase().includes(q) ||
          row.email.toLowerCase().includes(q) ||
          row.custCode.toLowerCase().includes(q);

        return matchesStatus && matchesSearch;
      });
  }, [safeCustomers, searchQuery, statusFilter]);

  return (
    <section aria-label="Customer Management" className="space-y-5 pb-10">
      <header>
        <h2 className="font-editorial text-3xl font-semibold tracking-tight text-[#302C2A] sm:text-4xl">
          Customer Management
        </h2>
        <p className="mt-1 text-xs text-[#8B7468]">
          Admin Studio &gt; <span className="font-medium text-[#51443C]">Customers</span>
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80">
          <label htmlFor="admin-customer-search" className="sr-only">
            Search customers
          </label>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9A877B]"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.35-4.35" />
            </svg>
          </span>
          <input
            id="admin-customer-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customers..."
            className="w-full rounded-xl border border-[#E8D9CD] bg-white py-2 pl-9 pr-3.5 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="admin-customer-status" className="sr-only">
            Filter customers by status
          </label>
          <select
            id="admin-customer-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
          >
            <option value="All">All Status</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#E8D9CD] bg-white">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#EFE6DC] text-[11px] font-medium text-[#8B7468]">
              <th scope="col" className="px-5 py-3.5">Customer ID</th>
              <th scope="col" className="px-5 py-3.5">Name</th>
              <th scope="col" className="px-5 py-3.5">Email</th>
              <th scope="col" className="px-5 py-3.5 text-center">Total Bookings</th>
              <th scope="col" className="px-5 py-3.5">Status</th>
              <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F4ECE3]">
            {filteredCustomers.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-xs text-[#8B7468]">
                  No customer records found.
                </td>
              </tr>
            ) : (
              filteredCustomers.map((row) => (
                <tr key={row.id} className="transition hover:bg-[#FBF8F4]/70">
                  <td className="px-5 py-4 font-medium text-[#51443C]">{row.custCode}</td>
                  <td className="px-5 py-4 font-medium text-[#302C2A]">{row.fullName}</td>
                  <td className="px-5 py-4 text-[#51443C]">{row.email}</td>
                  <td className="px-5 py-4 text-center font-medium text-[#302C2A]">
                    {row.totalBookings}
                  </td>
                  <td className="px-5 py-4">
                    <span
                      className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold ${
                        row.isInactive
                          ? 'bg-[#ECE6DF] text-[#51443C]'
                          : 'bg-[#E4F0E7] text-[#2B6239]'
                      }`}
                    >
                      {row.statusLabel}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedCustomer(row)}
                      className="rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-1.5 text-xs font-medium text-[#302C2A] transition hover:bg-[#FBF8F4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A]"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedCustomer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedCustomer(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#302C2A]/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 text-xs text-[#302C2A] shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#E8D9CD] pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B7468]">
                  {selectedCustomer.custCode}
                </p>
                <h3
                  id="customer-modal-title"
                  className="font-editorial mt-0.5 text-2xl font-semibold text-[#302C2A]"
                >
                  {selectedCustomer.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="rounded-xl border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-[#E8D9CD] bg-white p-4 text-[#51443C]">
              <p>
                <strong className="font-medium text-[#302C2A]">Email:</strong>{' '}
                {selectedCustomer.email}
              </p>
              <p>
                <strong className="font-medium text-[#302C2A]">Phone:</strong>{' '}
                {selectedCustomer.phone}
              </p>
              <p>
                <strong className="font-medium text-[#302C2A]">Total Bookings:</strong>{' '}
                {selectedCustomer.totalBookings}
              </p>
              <p>
                <strong className="font-medium text-[#302C2A]">Status:</strong>{' '}
                {selectedCustomer.statusLabel}
              </p>
              <p>
                <strong className="font-medium text-[#302C2A]">Joined:</strong>{' '}
                {selectedCustomer.joinedDate}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function AdminLogsTab({ logs = [] }) {
  const [actionFilter, setActionFilter] = useState('All');
  const [rangeFilter, setRangeFilter] = useState('30d');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const safeLogs = useMemo(() => (Array.isArray(logs) ? logs : []), [logs]);

  const actionOptions = useMemo(() => {
    const set = new Set(
      safeLogs.map((entry) => String(entry.action || '').trim()).filter(Boolean)
    );
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [safeLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cutoffMs =
      rangeFilter === '30d' ? Date.now() - 30 * 24 * 60 * 60 * 1000 : null;

    return safeLogs
      .map((entry, idx) => {
        const rawId = entry.id ?? idx + 1;
        const formattedLogId = String(rawId).startsWith('#')
          ? String(rawId)
          : `#LOG-${String(rawId).padStart(3, '0')}`;
        const parsedDate = parseValidDate(entry.created_at);

        return {
          raw: entry,
          id: rawId,
          logId: formattedLogId,
          adminName: entry.admin_name || 'admin',
          action: entry.action || 'Activity',
          description: entry.description || '—',
          dateLabel: formatDateTime(entry.created_at),
          timestamp: parsedDate ? parsedDate.getTime() : null,
        };
      })
      .filter((row) => {
        const matchesAction = actionFilter === 'All' || row.action === actionFilter;
        const matchesRange =
          !cutoffMs || !row.timestamp || row.timestamp >= cutoffMs;
        const matchesQuery =
          !q ||
          row.logId.toLowerCase().includes(q) ||
          row.adminName.toLowerCase().includes(q) ||
          row.action.toLowerCase().includes(q) ||
          row.description.toLowerCase().includes(q);

        return matchesAction && matchesRange && matchesQuery;
      });
  }, [safeLogs, actionFilter, rangeFilter, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [actionFilter, rangeFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / LOGS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * LOGS_PER_PAGE;
  const paginatedLogs = useMemo(
    () => filteredLogs.slice(startIndex, startIndex + LOGS_PER_PAGE),
    [filteredLogs, startIndex]
  );

  return (
    <section aria-label="Activity Logs" className="space-y-5 pb-10">
      <header>
        <h2 className="font-editorial text-3xl font-semibold tracking-tight text-[#302C2A] sm:text-4xl">
          Activity Logs
        </h2>
        <p className="mt-1 text-xs text-[#8B7468]">
          Admin Studio &gt; <span className="font-medium text-[#51443C]">Activity Logs</span>
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div>
          <label htmlFor="logs-action-filter" className="sr-only">
            Filter logs by action
          </label>
          <select
            id="logs-action-filter"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
          >
            {actionOptions.map((act) => (
              <option key={act} value={act}>
                {act === 'All' ? 'All Activities' : act}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="logs-range-filter" className="sr-only">
            Filter logs by date range
          </label>
          <select
            id="logs-range-filter"
            value={rangeFilter}
            onChange={(e) => setRangeFilter(e.target.value)}
            className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
          >
            <option value="30d">Last 30 Days</option>
            <option value="all">All Time</option>
          </select>
        </div>

        <div className="relative w-full sm:w-64">
          <label htmlFor="logs-search-input" className="sr-only">
            Search logs
          </label>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9A877B]"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.35-4.35" />
            </svg>
          </span>
          <input
            id="logs-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search logs..."
            className="w-full rounded-xl border border-[#E8D9CD] bg-white py-2 pl-9 pr-3.5 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#E8D9CD] bg-white">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#EFE6DC] text-[11px] font-medium text-[#8B7468]">
              <th scope="col" className="px-5 py-3.5">Log ID</th>
              <th scope="col" className="px-5 py-3.5">Admin</th>
              <th scope="col" className="px-5 py-3.5">Action</th>
              <th scope="col" className="px-5 py-3.5">Description</th>
              <th scope="col" className="px-5 py-3.5">Date &amp; Time</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F4ECE3]">
            {paginatedLogs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-xs text-[#8B7468]">
                  No activity logs recorded yet.
                </td>
              </tr>
            ) : (
              paginatedLogs.map((row) => (
                <tr key={row.id} className="transition hover:bg-[#FBF8F4]/70">
                  <td className="px-5 py-4 font-medium text-[#51443C]">{row.logId}</td>
                  <td className="px-5 py-4 text-[#51443C]">{row.adminName}</td>
                  <td className="px-5 py-4 font-semibold text-[#302C2A]">{row.action}</td>
                  <td className="px-5 py-4 text-[#51443C]">{row.description}</td>
                  <td className="px-5 py-4 text-[#51443C]">{row.dateLabel}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {filteredLogs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8D9CD] bg-white px-5 py-3 text-xs text-[#51443C]">
          <span>
            Showing <strong className="font-semibold text-[#302C2A]">{startIndex + 1}</strong>–
            <strong className="font-semibold text-[#302C2A]">
              {Math.min(startIndex + LOGS_PER_PAGE, filteredLogs.length)}
            </strong>{' '}
            of <strong className="font-semibold text-[#302C2A]">{filteredLogs.length}</strong> logs
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-1.5 text-xs font-medium text-[#302C2A] transition hover:bg-[#F1E9E0] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <span className="px-2 font-medium text-[#302C2A]">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-1.5 text-xs font-medium text-[#302C2A] transition hover:bg-[#F1E9E0] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}