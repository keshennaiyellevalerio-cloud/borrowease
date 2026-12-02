import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';

const API_ADMIN = 'http://localhost:5000/api/admin';

const emptyEquipmentForm = {
  item_code: '',
  name: '',
  category: '',
  location: '',
  total_quantity: 1,
  available_quantity: 1,
  item_condition: 'good',
  status: 'available',
};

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

function isOverdueRequest(req) {
  if (req.status !== 'approved' || !req.due_date) return false;
  return new Date(req.due_date).getTime() < Date.now();
}

export default function AdminDashboard({ user, items, loadingItems, onLogout, onRefreshItems }) {
  const [activeTab, setActiveTab] = useState('requests'); // 'requests' | 'inventory' | 'users' | 'logs'
  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestFilter, setRequestFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'overdue' | 'returned' | 'rejected'

  const [usersList, setUsersList] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [logsList, setLogsList] = useState([]);

  // Inventory form & search
  const [eqForm, setEqForm] = useState(emptyEquipmentForm);
  const [editingEqId, setEditingEqId] = useState(null);
  const [eqSearch, setEqSearch] = useState('');
  const [savingEq, setSavingEq] = useState(false);

  // Return modal & delete confirmation modal
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnCondition, setReturnCondition] = useState('good');
  const [deleteEqTarget, setDeleteEqTarget] = useState(null);
  const [actionBusyId, setActionBusyId] = useState(null);

  const [toast, setToast] = useState({ type: '', text: '' });

  const fetchAdminRequests = async () => {
    setLoadingRequests(true);
    try {
      const res = await axios.get(`${API_ADMIN}/requests`);
      setRequests(Array.isArray(res.data) ? res.data : []);
    } catch {
      setRequests([]);
    } finally {
      setLoadingRequests(false);
    }
  };

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await axios.get(`${API_ADMIN}/users`);
      setUsersList(Array.isArray(res.data) ? res.data : []);
    } catch {
      setUsersList([]);
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchLogs = async () => {
    try {
      const res = await axios.get(`${API_ADMIN}/logs`);
      setLogsList(Array.isArray(res.data) ? res.data : []);
    } catch {
      setLogsList([]);
    }
  };

  useEffect(() => {
    fetchAdminRequests();
    fetchUsers();
    fetchLogs();
  }, []);

  const refreshAll = async () => {
    await Promise.all([fetchAdminRequests(), fetchLogs()]);
    if (onRefreshItems) onRefreshItems();
  };

  // KPI metrics
  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const approvedCount = requests.filter((r) => r.status === 'approved').length;
  const overdueCount = requests.filter(isOverdueRequest).length;
  const availableStockCount = useMemo(
    () =>
      items.reduce((sum, item) => {
        if (item.status === 'maintenance') return sum;
        return sum + Number(item.available_quantity ?? item.total_quantity ?? 0);
      }, 0),
    [items]
  );

  // Filtered requests
  const filteredRequests = requests.filter((req) => {
    if (requestFilter === 'pending') return req.status === 'pending';
    if (requestFilter === 'approved') return req.status === 'approved';
    if (requestFilter === 'overdue') return isOverdueRequest(req);
    if (requestFilter === 'returned') return req.status === 'returned';
    if (requestFilter === 'rejected') return req.status === 'rejected';
    return true;
  });

  // Filtered equipment
  const filteredEquipment = items.filter((item) => {
    const q = eqSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (item.item_code || '').toLowerCase().includes(q) ||
      (item.name || '').toLowerCase().includes(q) ||
      (item.category || '').toLowerCase().includes(q) ||
      (item.location || '').toLowerCase().includes(q)
    );
  });

  const handleApprove = async (reqRow) => {
    setActionBusyId(reqRow.id);
    setToast({ type: '', text: '' });
    try {
      await axios.patch(`${API_ADMIN}/requests/${reqRow.id}/approve`, {
        admin_id: user.id,
      });
      setToast({
        type: 'success',
        text: `Approved ${reqRow.equipment_name} for ${reqRow.borrower_name}.`,
      });
      await refreshAll();
    } catch (err) {
      setToast({
        type: 'error',
        text: err.response?.data?.message || 'Could not approve request.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReject = async (reqRow) => {
    setActionBusyId(reqRow.id);
    setToast({ type: '', text: '' });
    try {
      await axios.patch(`${API_ADMIN}/requests/${reqRow.id}/reject`, {
        admin_id: user.id,
      });
      setToast({
        type: 'success',
        text: `Rejected request for ${reqRow.equipment_name}.`,
      });
      await refreshAll();
    } catch (err) {
      setToast({
        type: 'error',
        text: err.response?.data?.message || 'Could not reject request.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmReturn = async () => {
    if (!returnTarget) return;
    setActionBusyId(returnTarget.id);
    setToast({ type: '', text: '' });
    try {
      await axios.patch(`${API_ADMIN}/requests/${returnTarget.id}/return`, {
        admin_id: user.id,
        return_condition: returnCondition,
      });
      const label = returnTarget.equipment_name;
      setReturnTarget(null);
      setReturnCondition('good');
      setToast({
        type: 'success',
        text: `Marked "${label}" as returned (${returnCondition} condition).`,
      });
      await refreshAll();
    } catch (err) {
      setToast({
        type: 'error',
        text: err.response?.data?.message || 'Could not record return.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleEqChange = (e) => {
    const { name, value } = e.target;
    setEqForm((prev) => {
      const updated = {
        ...prev,
        [name]:
          name === 'total_quantity' || name === 'available_quantity'
            ? Number(value)
            : value,
      };
      if (name === 'total_quantity' && !editingEqId) {
        updated.available_quantity = Number(value);
      }
      return updated;
    });
  };

  const handleEqSubmit = async (e) => {
    e.preventDefault();
    setSavingEq(true);
    setToast({ type: '', text: '' });

    try {
      if (editingEqId) {
        await axios.put(`${API_ADMIN}/equipment/${editingEqId}`, {
          ...eqForm,
          admin_id: user.id,
        });
        setToast({ type: 'success', text: `Updated "${eqForm.name}".` });
      } else {
        await axios.post(`${API_ADMIN}/equipment`, {
          ...eqForm,
          admin_id: user.id,
        });
        setToast({ type: 'success', text: `Added "${eqForm.name}" to school inventory.` });
      }
      setEqForm(emptyEquipmentForm);
      setEditingEqId(null);
      await refreshAll();
    } catch (err) {
      setToast({
        type: 'error',
        text: err.response?.data?.message || 'Could not save equipment.',
      });
    } finally {
      setSavingEq(false);
    }
  };

  const startEditEquipment = (item) => {
    setEditingEqId(item.id);
    setEqForm({
      item_code: item.item_code || '',
      name: item.name || '',
      category: item.category || '',
      location: item.location || '',
      total_quantity: item.total_quantity ?? 1,
      available_quantity: item.available_quantity ?? item.total_quantity ?? 1,
      item_condition: item.item_condition || 'good',
      status: item.status || 'available',
    });
    setActiveTab('inventory');
  };

  const confirmDeleteEquipment = async () => {
    if (!deleteEqTarget) return;
    setActionBusyId(deleteEqTarget.id);
    setToast({ type: '', text: '' });
    try {
      await axios.delete(
        `${API_ADMIN}/equipment/${deleteEqTarget.id}?admin_id=${user.id}`
      );
      const itemName = deleteEqTarget.name;
      setDeleteEqTarget(null);
      setToast({ type: 'success', text: `Removed "${itemName}" from inventory.` });
      await refreshAll();
    } catch (err) {
      setDeleteEqTarget(null);
      setToast({
        type: 'error',
        text: err.response?.data?.message || 'Could not delete equipment.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRoleChange = async (targetUser, nextRole) => {
    if (targetUser.id === user.id && nextRole !== 'admin') {
      setToast({
        type: 'error',
        text: 'You cannot remove your own active Admin role.',
      });
      return;
    }

    try {
      await axios.patch(`${API_ADMIN}/users/${targetUser.id}/role`, {
        role: nextRole,
        admin_id: user.id,
      });
      setToast({
        type: 'success',
        text: `Updated ${targetUser.full_name} to ${nextRole.toUpperCase()}.`,
      });
      await Promise.all([fetchUsers(), fetchLogs()]);
    } catch (err) {
      setToast({
        type: 'error',
        text: err.response?.data?.message || 'Failed to update user role.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-base">
                B
              </div>
              <div className="leading-tight">
                <div className="text-base font-bold tracking-tight text-slate-900">
                  BorrowEase
                </div>
                <div className="text-[11px] text-slate-500">
                  Campus Resource Admin
                </div>
              </div>
            </div>

            <nav className="hidden md:flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                  activeTab === 'requests'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>Borrow Requests</span>
                {pendingCount > 0 && (
                  <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-amber-100 text-amber-800">
                    {pendingCount} pending
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('inventory')}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'inventory'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                Equipment Inventory ({items.length})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'users'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                Users ({usersList.length})
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('logs');
                  fetchLogs();
                }}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'logs'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                Activity Logs
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right leading-tight">
              <div className="text-sm font-semibold text-slate-900">{user.full_name}</div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
                Admin
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>

        {/* Mobile Nav */}
        <div className="flex md:hidden border-t border-slate-100 px-4 py-2 gap-2 overflow-x-auto">
          {[
            { id: 'requests', label: `Requests (${pendingCount})` },
            { id: 'inventory', label: `Inventory (${items.length})` },
            { id: 'users', label: `Users (${usersList.length})` },
            { id: 'logs', label: 'Activity Logs' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                activeTab === tab.id ? 'bg-blue-50 text-blue-700' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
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

        {/* KPI Summary Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pending Approvals
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-600">{pendingCount}</div>
            <div className="mt-1 text-xs text-slate-500">Awaiting admin review</div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Borrowed
            </div>
            <div className="mt-2 text-2xl font-bold text-blue-600">{approvedCount}</div>
            <div className="mt-1 text-xs text-slate-500">Currently out on campus</div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Overdue Returns
            </div>
            <div
              className={`mt-2 text-2xl font-bold ${
                overdueCount > 0 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {overdueCount}
            </div>
            <div className="mt-1 text-xs text-slate-500">Past scheduled return time</div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Available Units
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-600">
              {availableStockCount}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Across {items.length} catalog {items.length === 1 ? 'item' : 'items'}
            </div>
          </div>
        </section>

        {/* TAB 1: BORROW REQUESTS QUEUE */}
        {activeTab === 'requests' && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Borrow Requests Queue</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Review student/faculty requests, release approved equipment, and record returns.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'approved', label: 'Approved' },
                  { id: 'overdue', label: 'Overdue' },
                  { id: 'returned', label: 'Returned' },
                  { id: 'rejected', label: 'Rejected' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRequestFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      requestFilter === f.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 font-semibold">Borrower</th>
                    <th className="py-3 px-4 font-semibold">Equipment</th>
                    <th className="py-3 px-4 font-semibold">Qty</th>
                    <th className="py-3 px-4 font-semibold">Borrow Window</th>
                    <th className="py-3 px-4 font-semibold">Return Due</th>
                    <th className="py-3 px-4 font-semibold">Purpose</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingRequests ? (
                    <tr>
                      <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                        Loading borrow requests...
                      </td>
                    </tr>
                  ) : filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                        No borrow requests match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRequests.map((req) => {
                      const overdue = isOverdueRequest(req);
                      const busy = actionBusyId === req.id;

                      return (
                        <tr
                          key={req.id}
                          className={overdue ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}
                        >
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">
                              {req.borrower_name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {req.student_id ? `ID: ${req.student_id} • ` : ''}
                              {req.borrower_email}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">
                              {req.equipment_name}
                            </div>
                            <div className="text-xs font-mono text-slate-500">
                              {req.item_code} • {req.location}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-700">
                            {req.quantity}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {formatDateTime(req.borrow_date)}
                          </td>
                          <td className="py-3 px-4 text-xs whitespace-nowrap">
                            <span
                              className={
                                overdue ? 'font-semibold text-rose-600' : 'text-slate-600'
                              }
                            >
                              {formatDateTime(req.due_date)}
                            </span>
                            {overdue && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold uppercase">
                                Overdue
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 max-w-[190px]">
                            {req.purpose || '-'}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                                req.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : req.status === 'pending'
                                  ? 'bg-amber-50 text-amber-800'
                                  : req.status === 'rejected'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {req.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {req.status === 'pending' && (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleApprove(req)}
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleReject(req)}
                                  className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            )}

                            {req.status === 'approved' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setReturnTarget(req);
                                  setReturnCondition('good');
                                }}
                                className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                              >
                                Mark Returned
                              </button>
                            )}

                            {(req.status === 'returned' || req.status === 'rejected') && (
                              <span className="text-xs text-slate-400">
                                {req.return_condition
                                  ? `Returned (${req.return_condition})`
                                  : 'Completed'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: SCHOOL-WIDE EQUIPMENT INVENTORY */}
        {activeTab === 'inventory' && (
          <div className="space-y-6">
            <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
              <h2 className="text-base font-bold text-slate-900 mb-4">
                {editingEqId ? 'Edit School Equipment' : 'Add School Equipment'}
              </h2>

              <form
                onSubmit={handleEqSubmit}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              >
                <input
                  type="text"
                  name="item_code"
                  required
                  value={eqForm.item_code}
                  onChange={handleEqChange}
                  placeholder="Item Code (e.g., AV-101)"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="text"
                  name="name"
                  required
                  value={eqForm.name}
                  onChange={handleEqChange}
                  placeholder="Equipment Name (e.g., LCD Projector)"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="text"
                  name="category"
                  required
                  value={eqForm.category}
                  onChange={handleEqChange}
                  placeholder="Category (AV, IT, Sports, Events, Lab)"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="text"
                  name="location"
                  required
                  value={eqForm.location}
                  onChange={handleEqChange}
                  placeholder="Campus Location (e.g., Media Room)"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Total Quantity
                  </label>
                  <input
                    type="number"
                    name="total_quantity"
                    min="1"
                    required
                    value={eqForm.total_quantity}
                    onChange={handleEqChange}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Condition
                  </label>
                  <select
                    name="item_condition"
                    value={eqForm.item_condition}
                    onChange={handleEqChange}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:border-blue-600 focus:outline-none"
                  >
                    <option value="good">good</option>
                    <option value="fair">fair</option>
                    <option value="damaged">damaged</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Status
                  </label>
                  <select
                    name="status"
                    value={eqForm.status}
                    onChange={handleEqChange}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:border-blue-600 focus:outline-none"
                  >
                    <option value="available">available</option>
                    <option value="maintenance">maintenance</option>
                    <option value="retired">retired</option>
                  </select>
                </div>

                <div className="flex items-end gap-2">
                  <button
                    type="submit"
                    disabled={savingEq}
                    className="flex-1 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400 cursor-pointer"
                  >
                    {savingEq
                      ? 'Saving...'
                      : editingEqId
                      ? 'Save Changes'
                      : 'Add Equipment'}
                  </button>
                  {editingEqId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEqId(null);
                        setEqForm(emptyEquipmentForm);
                      }}
                      className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <h2 className="text-base font-bold text-slate-900">
                  School Equipment List ({filteredEquipment.length})
                </h2>
                <input
                  type="text"
                  value={eqSearch}
                  onChange={(e) => setEqSearch(e.target.value)}
                  placeholder="Search code, name, category, or location..."
                  className="w-full sm:w-72 rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4 font-semibold">Code</th>
                      <th className="py-3 px-4 font-semibold">Name</th>
                      <th className="py-3 px-4 font-semibold">Category</th>
                      <th className="py-3 px-4 font-semibold">Location</th>
                      <th className="py-3 px-4 font-semibold">Available / Total</th>
                      <th className="py-3 px-4 font-semibold">Condition</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingItems ? (
                      <tr>
                        <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                          Loading inventory...
                        </td>
                      </tr>
                    ) : filteredEquipment.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                          No equipment found.
                        </td>
                      </tr>
                    ) : (
                      filteredEquipment.map((item) => {
                        const avail = item.available_quantity ?? item.total_quantity ?? 1;
                        const total = item.total_quantity ?? 1;
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-mono text-xs text-slate-700">
                              {item.item_code}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-900">{item.name}</td>
                            <td className="py-3 px-4 text-slate-600">{item.category}</td>
                            <td className="py-3 px-4 text-slate-600">{item.location}</td>
                            <td className="py-3 px-4 text-slate-700">
                              {avail} / {total}
                            </td>
                            <td className="py-3 px-4 capitalize text-slate-700">
                              {item.item_condition}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                                  item.status === 'available'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : item.status === 'maintenance'
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {item.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => startEditEquipment(item)}
                                className="text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteEqTarget(item)}
                                className="text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: USER ROLE MANAGEMENT */}
        {activeTab === 'users' && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">Campus Users &amp; Roles</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                View registered borrowers and admins or promote accounts without opening MySQL.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 font-semibold">Full Name</th>
                    <th className="py-3 px-4 font-semibold">ID Number</th>
                    <th className="py-3 px-4 font-semibold">Email</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold text-right">Role Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingUsers ? (
                    <tr>
                      <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                        Loading users...
                      </td>
                    </tr>
                  ) : (
                    usersList.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">{u.full_name}</td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">
                          {u.student_id || '-'}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{u.email}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${
                              u.role === 'admin'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {u.role === 'borrower' ? (
                            <button
                              type="button"
                              onClick={() => handleRoleChange(u, 'admin')}
                              className="rounded-lg border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 cursor-pointer"
                            >
                              Make Admin
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={u.id === user.id}
                              onClick={() => handleRoleChange(u, 'borrower')}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                            >
                              Set Borrower
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 4: ACTIVITY LOGS */}
        {activeTab === 'logs' && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-3">
            <h2 className="text-lg font-bold text-slate-900">Recent Admin Activity</h2>
            {logsList.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                Actions you take on requests, equipment, and user roles will appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {logsList.map((log) => (
                  <div key={log.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 mr-2">
                        {log.action}
                      </span>
                      <span className="text-slate-800">{log.details}</span>
                    </div>
                    <span className="text-xs text-slate-500 whitespace-nowrap">
                      {log.actor_name || 'Admin'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* MARK RETURNED MODAL */}
      {returnTarget && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 shadow-lg space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Record Equipment Return</h3>
              <p className="mt-1 text-xs text-slate-600">
                Returning <strong>{returnTarget.equipment_name}</strong> ({returnTarget.quantity}{' '}
                unit{returnTarget.quantity > 1 ? 's' : ''}) from{' '}
                <strong>{returnTarget.borrower_name}</strong>.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Return Condition
              </label>
              <select
                value={returnCondition}
                onChange={(e) => setReturnCondition(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:border-blue-600 focus:outline-none"
              >
                <option value="good">Good — ready for next borrower</option>
                <option value="fair">Fair — minor wear, usable</option>
                <option value="damaged">Damaged — needs inspection/repair</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusyId === returnTarget.id}
                onClick={handleConfirmReturn}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                Confirm Return
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE EQUIPMENT CONFIRMATION MODAL */}
      {deleteEqTarget && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 shadow-lg space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Delete Equipment?</h3>
              <p className="mt-1.5 text-sm text-slate-600">
                Remove <strong className="text-slate-900">{deleteEqTarget.name}</strong> (
                {deleteEqTarget.item_code}) from the school catalog?
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteEqTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusyId === deleteEqTarget.id}
                onClick={confirmDeleteEquipment}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}