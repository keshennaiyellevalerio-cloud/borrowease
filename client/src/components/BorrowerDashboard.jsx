import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';

const API_BORROW = 'http://localhost:5000/api/borrow';

export default function BorrowerDashboard({ user, items, loadingItems, onLogout, onRefreshItems }) {
  const [activeTab, setActiveTab] = useState('browse'); // 'browse' | 'requests' | 'rules'
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedLocation, setSelectedLocation] = useState('All');
  const [availableOnly, setAvailableOnly] = useState(false);

  const [myRequests, setMyRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  // Modals
  const [detailItem, setDetailItem] = useState(null);
  const [requestItem, setRequestItem] = useState(null);
  const [requestQty, setRequestQty] = useState(1);
  const [requestDueDate, setRequestDueDate] = useState('');
  const [requestPurpose, setRequestPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState({ type: '', text: '' });

  const fetchMyRequests = async () => {
    if (!user?.id) return;
    setLoadingRequests(true);
    try {
      const res = await axios.get(`${API_BORROW}/my/${user.id}`);
      setMyRequests(Array.isArray(res.data) ? res.data : []);
    } catch {
      setMyRequests([]);
    } finally {
      setLoadingRequests(false);
    }
  };

  useEffect(() => {
    fetchMyRequests();
  }, [user?.id]);

  // Dynamic filter dropdown options
  const categories = useMemo(() => {
    const set = new Set(items.map((i) => i.category).filter(Boolean));
    return ['All', ...Array.from(set)];
  }, [items]);

  const locations = useMemo(() => {
    const set = new Set(
      items.map((i) => i.location ?? i.lab_location).filter(Boolean)
    );
    return ['All', ...Array.from(set)];
  }, [items]);

  // Summary metrics for the hero banner
  const activeBorrowed = myRequests.filter((r) => r.status === 'approved');
  const pendingRequests = myRequests.filter((r) => r.status === 'pending');
  const availableItemsCount = items.reduce((sum, item) => {
    if (item.status !== 'available') return sum;
    return sum + Number(item.available_quantity ?? item.total_quantity ?? 1);
  }, 0);
  const uniqueLocationsCount = Math.max(locations.length - 1, 1);

  const filteredItems = items.filter((item) => {
    const loc = item.location ?? item.lab_location ?? '';
    const avail = Number(item.available_quantity ?? item.total_quantity ?? 1);
    const isAvail = item.status === 'available' && avail > 0;

    if (availableOnly && !isAvail) return false;
    if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
    if (selectedLocation !== 'All' && loc !== selectedLocation) return false;

    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (item.equipment_name || '').toLowerCase().includes(q) ||
      (item.asset_code || '').toLowerCase().includes(q) ||
      (item.category || '').toLowerCase().includes(q) ||
      loc.toLowerCase().includes(q)
    );
  });

  const openRequestModal = (item) => {
    setRequestItem(item);
    setRequestQty(1);
    setRequestDueDate('');
    setRequestPurpose('');
    setToast({ type: '', text: '' });
  };

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    if (!requestItem) return;
    setSubmitting(true);
    setToast({ type: '', text: '' });

    try {
      await axios.post(API_BORROW, {
        user_id: user.id,
        equipment_id: requestItem.id,
        quantity: requestQty,
        due_date: requestDueDate || null,
        purpose: requestPurpose,
      });
      setRequestItem(null);
      setToast({
        type: 'success',
        text: `Request for "${requestItem.equipment_name}" sent for approval!`,
      });
      fetchMyRequests();
      if (onRefreshItems) onRefreshItems();
    } catch (err) {
      setToast({
        type: 'error',
        text: err.response?.data?.message || 'Could not submit borrow request.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const activeCount = activeBorrowed.length + pendingRequests.length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand + Nav Links */}
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-base shadow-xs">
                B
              </div>
              <div className="leading-tight">
                <div className="text-base font-bold tracking-tight text-slate-900">
                  BorrowEase
                </div>
                <div className="text-[11px] text-slate-500">
                  School Equipment Portal
                </div>
              </div>
            </div>

            <nav className="hidden md:flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('browse')}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'browse'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                Browse Equipment
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                  activeTab === 'requests'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>My Requests</span>
                <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-blue-100 text-blue-700">
                  {activeCount} active
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('rules')}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'rules'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                Borrowing Rules &amp; FAQ
              </button>
            </nav>
          </div>

          {/* Right User Info & Sign Out */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:block relative">
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (activeTab !== 'browse') setActiveTab('browse');
                }}
                placeholder="Quick search..."
                className="w-44 lg:w-56 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-semibold text-xs flex items-center justify-center">
                {(user.full_name || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:block leading-tight">
                <div className="text-sm font-semibold text-slate-900">{user.full_name}</div>
                <div className="text-[11px] text-slate-500">Student / Borrower</div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                className="ml-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Tab Bar */}
        <div className="flex md:hidden border-t border-slate-100 px-4 py-2 gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('browse')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              activeTab === 'browse' ? 'bg-blue-50 text-blue-700' : 'text-slate-600'
            }`}
          >
            Browse Equipment
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              activeTab === 'requests' ? 'bg-blue-50 text-blue-700' : 'text-slate-600'
            }`}
          >
            My Requests ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              activeTab === 'rules' ? 'bg-blue-50 text-blue-700' : 'text-slate-600'
            }`}
          >
            Rules &amp; FAQ
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Toast Banner */}
        {toast.text && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between ${
              toast.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast({ type: '', text: '' })}
              className="text-xs font-semibold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Hero Summary Banner */}
        <section className="rounded-2xl bg-gradient-to-r from-blue-50/90 via-indigo-50/60 to-sky-50/90 border border-blue-100 p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="max-w-xl">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Browse &amp; Request School Equipment
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Search available campus equipment, check locations, and request items for classes, labs, sports, or school events.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
              <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3.5 min-w-[155px] shadow-2xs">
                <div className="text-xs font-medium text-slate-500">Current Borrowed</div>
                <div className="mt-1 text-xl font-bold text-slate-900">
                  {activeBorrowed.length} {activeBorrowed.length === 1 ? 'item' : 'items'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {activeBorrowed.length > 0 ? 'Approved & released' : 'No active loans'}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3.5 min-w-[155px] shadow-2xs">
                <div className="text-xs font-medium text-slate-500">Pending Requests</div>
                <div className="mt-1 text-xl font-bold text-slate-900">
                  {pendingRequests.length} {pendingRequests.length === 1 ? 'request' : 'requests'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">Awaiting approval</div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3.5 min-w-[155px] shadow-2xs">
                <div className="text-xs font-medium text-slate-500">Equipment Available</div>
                <div className="mt-1 text-xl font-bold text-slate-900">
                  {availableItemsCount} {availableItemsCount === 1 ? 'item' : 'items'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  Across {uniqueLocationsCount} {uniqueLocationsCount === 1 ? 'location' : 'locations'}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* TAB 1: BROWSE EQUIPMENT */}
        {activeTab === 'browse' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 8 Cols: Equipment Catalog */}
            <div className="lg:col-span-8 space-y-4">
              <h2 className="text-lg font-bold text-slate-900">Equipment Catalog</h2>

              {/* Filter Bar */}
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, code, or category..."
                  className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />

                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'All' ? 'All Categories' : cat}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedLocation}
                  onChange={(e) => setSelectedLocation(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  {locations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc === 'All' ? 'All Locations' : loc}
                    </option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={availableOnly}
                    onChange={(e) => setAvailableOnly(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>Show available only</span>
                </label>
              </div>

              {/* Cards Grid */}
              {loadingItems ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  Loading school equipment...
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  No equipment matches your current filters.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredItems.map((item) => {
                    const loc = item.location ?? item.lab_location ?? 'Campus Storage';
                    const avail = Number(item.available_quantity ?? item.total_quantity ?? 1);
                    const isAvailable = item.status === 'available' && avail > 0;

                    return (
                      <div
                        key={item.id}
                        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-base font-bold text-slate-900">
                                {item.equipment_name || 'Unnamed Equipment'}
                              </h3>
                              <div className="text-xs font-mono text-slate-500 mt-0.5">
                                {item.asset_code || `ITEM-${item.id}`}
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${
                                isAvailable
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isAvailable ? 'bg-emerald-500' : 'bg-amber-500'
                                }`}
                              />
                              {isAvailable ? 'Available' : 'Currently Out'}
                            </span>
                          </div>

                          <div className="mt-4 space-y-1 text-xs text-slate-600">
                            <div>
                              <span className="text-slate-500">Category:</span>{' '}
                              <span className="font-medium text-slate-800">
                                {item.category || 'General'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500">Location:</span>{' '}
                              <span className="font-medium text-slate-800">{loc}</span>
                            </div>
                            <div>
                              <span className="text-slate-500">Stock:</span>{' '}
                              <span className="font-medium text-slate-800">
                                {isAvailable ? `${avail} available` : '0 available'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() => setDetailItem(item)}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            View Details
                          </button>
                          <button
                            type="button"
                            disabled={!isAvailable}
                            onClick={() => openRequestModal(item)}
                            className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                              isAvailable
                                ? 'bg-blue-600 text-white hover:bg-blue-700 cursor-pointer'
                                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            {isAvailable ? 'Request to Borrow' : 'Unavailable'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right 4 Cols: My Active Borrowings & Requests */}
            <aside className="lg:col-span-4 space-y-4">
              <h2 className="text-lg font-bold text-slate-900">
                My Active Borrowings &amp; Requests
              </h2>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">My Requests &amp; Activity</h3>
                  {myRequests.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('requests')}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      View all
                    </button>
                  )}
                </div>

                {loadingRequests ? (
                  <p className="text-xs text-slate-500">Loading your requests...</p>
                ) : myRequests.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">
                    You have no active borrow requests yet. Click &ldquo;Request to Borrow&rdquo; on any available item to get started.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {myRequests.slice(0, 4).map((req) => (
                      <div key={req.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            {req.equipment_name}{' '}
                            <span className="font-normal text-slate-500">
                              ({req.asset_code})
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {req.due_date
                              ? `Due: ${new Date(req.due_date).toLocaleDateString()}`
                              : `Qty: ${req.quantity}`}
                          </div>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize shrink-0 ${
                            req.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700'
                              : req.status === 'pending'
                              ? 'bg-blue-50 text-blue-700'
                              : req.status === 'rejected'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {req.status === 'approved'
                            ? 'Approved / Released'
                            : req.status === 'pending'
                            ? 'Pending Approval'
                            : req.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 text-xs text-slate-600 flex items-start gap-2">
                  <span className="text-blue-600 font-bold">i</span>
                  <span>
                    Items must be returned to the designated campus room or admin desk before 5:00 PM on the due date.
                  </span>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* TAB 2: MY REQUESTS FULL LIST */}
        {activeTab === 'requests' && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">My Borrow Requests</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Track approval status, pickup locations, and return due dates.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('browse')}
                className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                + New Request
              </button>
            </div>

            {myRequests.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No borrow requests found yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4 font-semibold">Equipment</th>
                      <th className="py-3 px-4 font-semibold">Location</th>
                      <th className="py-3 px-4 font-semibold">Qty</th>
                      <th className="py-3 px-4 font-semibold">Purpose</th>
                      <th className="py-3 px-4 font-semibold">Due Date</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myRequests.map((req) => (
                      <tr key={req.id}>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {req.equipment_name}{' '}
                          <span className="text-xs font-mono text-slate-500">
                            ({req.asset_code})
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{req.location || '-'}</td>
                        <td className="py-3 px-4 text-slate-700">{req.quantity}</td>
                        <td className="py-3 px-4 text-slate-600">{req.purpose || '-'}</td>
                        <td className="py-3 px-4 text-slate-600">
                          {req.due_date ? new Date(req.due_date).toLocaleDateString() : 'Not set'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                              req.status === 'approved'
                                ? 'bg-emerald-50 text-emerald-700'
                                : req.status === 'pending'
                                ? 'bg-blue-50 text-blue-700'
                                : req.status === 'rejected'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {req.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: BORROWING RULES & FAQ */}
        {activeTab === 'rules' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <h2 className="text-lg font-bold text-slate-900">School Borrowing Rules &amp; FAQ</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-600">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <h3 className="font-semibold text-slate-900">1. Pickup &amp; Identification</h3>
                <p className="mt-1">
                  Present your school ID at the item&rsquo;s listed campus location once your request status changes to Approved.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <h3 className="font-semibold text-slate-900">2. Same-Day &amp; Scheduled Returns</h3>
                <p className="mt-1">
                  All borrowed school equipment must be returned before 5:00 PM on your selected due date.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <h3 className="font-semibold text-slate-900">3. Care &amp; Inspection</h3>
                <p className="mt-1">
                  Inspect items upon release and report any existing damage immediately so it is logged properly.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <h3 className="font-semibold text-slate-900">4. Extensions</h3>
                <p className="mt-1">
                  Need an item longer for a class project or school event? Notify the admin before your due date.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* VIEW DETAILS MODAL */}
      {detailItem && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-lg space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-mono text-blue-600 font-semibold">
                  {detailItem.asset_code}
                </span>
                <h3 className="text-lg font-bold text-slate-900">
                  {detailItem.equipment_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 text-sm text-slate-600 border-t border-b border-slate-100 py-3">
              <div>
                <span className="font-medium text-slate-800">Category:</span>{' '}
                {detailItem.category || 'General'}
              </div>
              <div>
                <span className="font-medium text-slate-800">Campus Location:</span>{' '}
                {detailItem.location ?? detailItem.lab_location ?? 'Main Storage'}
              </div>
              <div>
                <span className="font-medium text-slate-800">Condition:</span>{' '}
                <span className="capitalize">{detailItem.condition || 'good'}</span>
              </div>
              <div>
                <span className="font-medium text-slate-800">Availability:</span>{' '}
                {detailItem.available_quantity ?? detailItem.total_quantity ?? 1} of{' '}
                {detailItem.total_quantity ?? 1} available
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              {detailItem.status === 'available' && (
                <button
                  type="button"
                  onClick={() => {
                    const chosen = detailItem;
                    setDetailItem(null);
                    openRequestModal(chosen);
                  }}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                >
                  Request to Borrow
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REQUEST TO BORROW MODAL */}
      {requestItem && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-lg">
            <h3 className="text-lg font-bold text-slate-900">
              Request {requestItem.equipment_name}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Asset Code: {requestItem.asset_code} • Location:{' '}
              {requestItem.location ?? requestItem.lab_location}
            </p>

            <form onSubmit={handleSubmitRequest} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantity
                </label>
                <input
                  type="number"
                  min="1"
                  max={requestItem.available_quantity ?? requestItem.total_quantity ?? 1}
                  required
                  value={requestQty}
                  onChange={(e) => setRequestQty(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Return Due Date
                </label>
                <input
                  type="date"
                  required
                  value={requestDueDate}
                  onChange={(e) => setRequestDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Purpose (Class, Lab, Sports, or Event)
                </label>
                <input
                  type="text"
                  required
                  value={requestPurpose}
                  onChange={(e) => setRequestPurpose(e.target.value)}
                  placeholder="e.g., Grade 11 Physics Lab / Intramurals"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRequestItem(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}