import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';

const API_BORROW = 'http://localhost:5000/api/borrow';

const getItemName = (item) =>
  item?.name ?? item?.equipment_name ?? item?.title ?? 'Equipment';

const getItemCode = (item) =>
  item?.item_code ?? item?.asset_code ?? `ITEM-${item?.id ?? ''}`;

const getItemCondition = (item) =>
  item?.item_condition ?? item?.condition ?? 'good';

// Format ISO/MySQL datetime into "Dec 3, 2026, 2:30 PM"
function formatDateTime(val) {
  if (!val) return 'Not set';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// Convert ISO/MySQL datetime into "YYYY-MM-DDTHH:mm" for <input type="datetime-local" />
function toDateTimeLocalValue(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) {
    return String(val).replace(' ', 'T').slice(0, 16);
  }
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

// Default borrow time (next rounded hour) and return time (+3 hours)
function getDefaultBorrowWindow() {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
  return {
    borrow: toDateTimeLocalValue(start),
    due: toDateTimeLocalValue(end),
  };
}

export default function BorrowerDashboard({ user, items, loadingItems, onLogout, onRefreshItems }) {
  const [activeTab, setActiveTab] = useState('browse'); // 'browse' | 'requests' | 'rules'
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedLocation, setSelectedLocation] = useState('All');
  const [availableOnly, setAvailableOnly] = useState(false);

  const [myRequests, setMyRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  // Modals: View Details, New Borrow Request, Edit Pending Request, Cancel Confirmation
  const [detailItem, setDetailItem] = useState(null);
  const [requestItem, setRequestItem] = useState(null);
  const [editingRequest, setEditingRequest] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  // Shared form fields for New / Edit request modal
  const [requestQty, setRequestQty] = useState(1);
  const [requestBorrowDate, setRequestBorrowDate] = useState('');
  const [requestDueDate, setRequestDueDate] = useState('');
  const [requestPurpose, setRequestPurpose] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);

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
      getItemName(item).toLowerCase().includes(q) ||
      getItemCode(item).toLowerCase().includes(q) ||
      (item.category || '').toLowerCase().includes(q) ||
      loc.toLowerCase().includes(q)
    );
  });

  // Open modal for a NEW borrow request
  const openRequestModal = (item) => {
    const defaults = getDefaultBorrowWindow();
    setEditingRequest(null);
    setRequestItem(item);
    setRequestQty(1);
    setRequestBorrowDate(defaults.borrow);
    setRequestDueDate(defaults.due);
    setRequestPurpose('');
    setFormError('');
  };

  // Open modal to EDIT an existing pending request
  const openEditRequestModal = (req) => {
    setRequestItem(null);
    setEditingRequest(req);
    setRequestQty(req.quantity || 1);
    setRequestBorrowDate(toDateTimeLocalValue(req.borrow_date));
    setRequestDueDate(toDateTimeLocalValue(req.due_date));
    setRequestPurpose(req.purpose || '');
    setFormError('');
  };

  const closeRequestModal = () => {
    setRequestItem(null);
    setEditingRequest(null);
    setFormError('');
  };

  // Submit either NEW request (POST) or EDITED pending request (PUT)
  const handleSaveRequest = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!requestBorrowDate || !requestDueDate) {
      setFormError('Please select both borrow date/time and return date/time.');
      return;
    }

    if (new Date(requestDueDate) <= new Date(requestBorrowDate)) {
      setFormError('Return date & time must be after the borrow date & time.');
      return;
    }

    setSubmitting(true);

    try {
      if (editingRequest) {
        await axios.put(`${API_BORROW}/${editingRequest.id}`, {
          user_id: user.id,
          quantity: requestQty,
          borrow_date: requestBorrowDate,
          due_date: requestDueDate,
          purpose: requestPurpose,
        });
        const name = editingRequest.equipment_name || 'Equipment';
        closeRequestModal();
        setToast({
          type: 'success',
          text: `Updated your pending request for "${name}".`,
        });
      } else if (requestItem) {
        const chosenName = getItemName(requestItem);
        await axios.post(API_BORROW, {
          user_id: user.id,
          equipment_id: requestItem.id,
          quantity: requestQty,
          borrow_date: requestBorrowDate,
          due_date: requestDueDate,
          purpose: requestPurpose,
        });
        closeRequestModal();
        setToast({
          type: 'success',
          text: `Request for "${chosenName}" sent for approval!`,
        });
      }

      await fetchMyRequests();
      if (onRefreshItems) onRefreshItems();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Could not save borrow request.');
    } finally {
      setSubmitting(false);
    }
  };

  // Confirm and DELETE a pending request
  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await axios.delete(`${API_BORROW}/${cancelTarget.id}?user_id=${user.id}`);
      const cancelledName = cancelTarget.equipment_name || 'Equipment';
      setCancelTarget(null);
      setToast({
        type: 'success',
        text: `Cancelled your pending request for "${cancelledName}".`,
      });
      await fetchMyRequests();
      if (onRefreshItems) onRefreshItems();
    } catch (err) {
      setCancelTarget(null);
      setToast({
        type: 'error',
        text: err.response?.data?.message || 'Could not cancel request.',
      });
    } finally {
      setCancelling(false);
    }
  };

  const activeCount = activeBorrowed.length + pendingRequests.length;
  const isModalOpen = Boolean(requestItem || editingRequest);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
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
                Search available campus equipment, schedule exact borrow and return times, and manage your pending requests before admin review.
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
                <div className="mt-0.5 text-xs text-slate-500">Editable until reviewed</div>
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
            <div className="lg:col-span-8 space-y-4">
              <h2 className="text-lg font-bold text-slate-900">Equipment Catalog</h2>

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
                    const itemName = getItemName(item);
                    const itemCode = getItemCode(item);

                    return (
                      <div
                        key={item.id}
                        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-base font-bold text-slate-900">
                                {itemName}
                              </h3>
                              <div className="text-xs font-mono text-slate-500 mt-0.5">
                                {itemCode}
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

            {/* Right Sidebar: My Active Borrowings & Requests with Edit / Cancel */}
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
                      View all ({myRequests.length})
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
                      <div key={req.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {req.equipment_name}{' '}
                              <span className="font-normal text-slate-500">
                                ({req.item_code || req.asset_code})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1 space-y-0.5">
                              <div>
                                <span className="font-medium text-slate-600">Borrow:</span>{' '}
                                {formatDateTime(req.borrow_date)}
                              </div>
                              <div>
                                <span className="font-medium text-slate-600">Return:</span>{' '}
                                {formatDateTime(req.due_date)}
                              </div>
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

                        {req.status === 'pending' && (
                          <div className="flex items-center gap-3 pt-0.5">
                            <button
                              type="button"
                              onClick={() => openEditRequestModal(req)}
                              className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                            >
                              Edit details
                            </button>
                            <span className="text-slate-300">•</span>
                            <button
                              type="button"
                              onClick={() => setCancelTarget(req)}
                              className="text-xs font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
                            >
                              Cancel request
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 text-xs text-slate-600 flex items-start gap-2">
                  <span className="text-blue-600 font-bold">i</span>
                  <span>
                    You can edit or cancel any request while it is still <strong>Pending Approval</strong>. Once approved, coordinate directly with the campus admin desk.
                  </span>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* TAB 2: MY REQUESTS FULL LIST */}
        {activeTab === 'requests' && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">My Borrow Requests</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Edit or cancel pending requests before admin review, or track approved pickup and return schedules.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('browse')}
                className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer self-start sm:self-auto"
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
                      <th className="py-3 px-4 font-semibold">Borrow Date &amp; Time</th>
                      <th className="py-3 px-4 font-semibold">Return Date &amp; Time</th>
                      <th className="py-3 px-4 font-semibold">Purpose</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {req.equipment_name}{' '}
                          <span className="text-xs font-mono text-slate-500">
                            ({req.item_code || req.asset_code})
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{req.location || '-'}</td>
                        <td className="py-3 px-4 text-slate-700">{req.quantity}</td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {formatDateTime(req.borrow_date)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {formatDateTime(req.due_date)}
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-[200px] truncate">
                          {req.purpose || '-'}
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
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {req.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditRequestModal(req)}
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setCancelTarget(req)}
                                className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Locked</span>
                          )}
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
                  Present your school ID at the item&rsquo;s listed campus location at your scheduled borrow date and time once approved.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <h3 className="font-semibold text-slate-900">2. On-Time Returns</h3>
                <p className="mt-1">
                  Return borrowed equipment on or before your scheduled return date and time so other classes and orgs can use it.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <h3 className="font-semibold text-slate-900">3. Editing or Cancelling Requests</h3>
                <p className="mt-1">
                  You may modify your schedule or cancel accidental requests anytime while the status is still <strong>Pending Approval</strong>.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <h3 className="font-semibold text-slate-900">4. Care &amp; Inspection</h3>
                <p className="mt-1">
                  Inspect items upon pickup and report any existing wear or damage to the admin right away.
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
                  {getItemCode(detailItem)}
                </span>
                <h3 className="text-lg font-bold text-slate-900">
                  {getItemName(detailItem)}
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
                <span className="capitalize">{getItemCondition(detailItem)}</span>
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

      {/* NEW REQUEST OR EDIT PENDING REQUEST MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-lg">
            <h3 className="text-lg font-bold text-slate-900">
              {editingRequest
                ? `Edit Request: ${editingRequest.equipment_name}`
                : `Request ${getItemName(requestItem)}`}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {editingRequest
                ? `Item Code: ${editingRequest.item_code || editingRequest.asset_code} • Location: ${
                    editingRequest.location || 'Campus Storage'
                  }`
                : `Item Code: ${getItemCode(requestItem)} • Location: ${
                    requestItem.location ?? requestItem.lab_location ?? 'Campus Storage'
                  }`}
            </p>

            {formError && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveRequest} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantity
                </label>
                <input
                  type="number"
                  min="1"
                  max={
                    requestItem
                      ? requestItem.available_quantity ?? requestItem.total_quantity ?? 1
                      : 50
                  }
                  required
                  value={requestQty}
                  onChange={(e) => setRequestQty(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Borrow Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={requestBorrowDate}
                    onChange={(e) => setRequestBorrowDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Return Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={requestDueDate}
                    onChange={(e) => setRequestDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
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
                  placeholder="e.g., Grade 11 Physics Lab / Student Council Assembly"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeRequestModal}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400 cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : editingRequest
                    ? 'Save Changes'
                    : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CANCEL REQUEST CONFIRMATION MODAL */}
      {cancelTarget && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 shadow-lg space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Cancel Borrow Request?</h3>
              <p className="mt-1.5 text-sm text-slate-600">
                Are you sure you want to cancel your pending request for{' '}
                <span className="font-semibold text-slate-900">
                  {cancelTarget.equipment_name}
                </span>{' '}
                ({cancelTarget.item_code || cancelTarget.asset_code})? This cannot be undone.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs text-slate-600 space-y-1">
              <div>
                <span className="font-semibold text-slate-700">Scheduled Borrow:</span>{' '}
                {formatDateTime(cancelTarget.borrow_date)}
              </div>
              <div>
                <span className="font-semibold text-slate-700">Scheduled Return:</span>{' '}
                {formatDateTime(cancelTarget.due_date)}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Keep Request
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleConfirmCancel}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:bg-rose-400 cursor-pointer"
              >
                {cancelling ? 'Cancelling...' : 'Yes, Cancel Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}