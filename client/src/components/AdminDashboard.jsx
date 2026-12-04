import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';

const EMPTY_GEAR = {
  item_code: '',
  name: '',
  brand: '',
  category: 'Mirrorless Cameras',
  description: '',
  sensor_info: '',
  resolution: '',
  lens_compatibility: '',
  included_accessories: '',
  daily_rate: '',
  security_deposit: '',
  total_quantity: 1,
  available_quantity: 1,
  equipment_condition: 'Excellent',
  status: 'Available',
  image_url: '',
};

function generateItemCode(brand, name) {
  const b =
    String(brand || 'LNS')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'LNS';
  const n =
    String(name || 'GEAR')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 4)
      .toUpperCase() || 'GEAR';
  const suffix = Math.floor(100 + Math.random() * 900);
  return `${b}-${n}-${suffix}`;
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

export default function AdminDashboard({ onCatalogChanged }) {
  const [tab, setTab] = useState('bookings'); // 'bookings' | 'equipment' | 'logs'
  const [stats, setStats] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // New / Edit Equipment form
  const [gearForm, setGearForm] = useState(EMPTY_GEAR);
  const [editingId, setEditingId] = useState(null);

  // Sample shot form
  const [shotForm, setShotForm] = useState({
    equipment_id: '',
    image_url: '',
    caption: '',
    photo_type: 'Sample Shot',
  });

  // Return inspection state
  const [inspectingId, setInspectingId] = useState(null);
  const [returnForm, setReturnForm] = useState({
    return_condition: 'good',
    missing_accessories: '',
    late_fee: 0,
    additional_charges: 0,
    deposit_refund_amount: 0,
    deposit_refund_status: 'refunded',
    inspection_notes: '',
  });

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [overviewData, bookingsData, eqData, logsData] = await Promise.all([
        apiRequest('/admin/overview'),
        apiRequest('/admin/bookings'),
        apiRequest('/admin/equipment'),
        apiRequest('/admin/activity-logs'),
      ]);
      setStats(overviewData?.stats || null);
      setBookings(Array.isArray(bookingsData) ? bookingsData : []);
      setEquipment(Array.isArray(eqData) ? eqData : []);
      setLogs(Array.isArray(logsData) ? logsData : []);
      if (Array.isArray(eqData) && eqData.length > 0 && !shotForm.equipment_id) {
        setShotForm((prev) => ({ ...prev, equipment_id: String(eqData[0].id) }));
      }
    } catch (err) {
      setError(err.message || 'Failed to load admin studio');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  function notify(msg) {
    setMessage(msg);
    setTimeout(() => setMessage(''), 3500);
  }

  async function handleStatusChange(id, nextStatus, nextDeliveryStatus = null) {
    setError('');
    try {
      await apiRequest(`/admin/bookings/${id}/status`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          ...(nextDeliveryStatus ? { delivery_status: nextDeliveryStatus } : {}),
        },
      });
      notify(`Booking #${id} updated to ${nextStatus.replaceAll('_', ' ')}`);
      await loadAll();
      if (onCatalogChanged) onCatalogChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleMarkPaid(booking) {
    setError('');
    try {
      const due = Number(booking.total_amount_due || 0);
      await apiRequest(`/admin/bookings/${booking.id}/payment`, {
        method: 'POST',
        body: {
          amount_paid: due,
          payment_method: booking.payment_method || 'gcash',
          payment_status: 'paid',
          notes: 'Settled in full via Admin Dashboard',
        },
      });
      notify(`Payment marked as paid (₱${due.toLocaleString()}) for ${booking.booking_ref}`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function openReturnInspector(booking) {
    if (inspectingId === booking.id) {
      setInspectingId(null);
      return;
    }
    setInspectingId(booking.id);
    setReturnForm({
      return_condition: 'good',
      missing_accessories: '',
      late_fee: 0,
      additional_charges: 0,
      deposit_refund_amount: Number(booking.deposit_amount || 0),
      deposit_refund_status: 'refunded',
      inspection_notes: '',
    });
  }

  async function handleReturnSubmit(e, bookingId) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/admin/bookings/${bookingId}/return`, {
        method: 'POST',
        body: {
          ...returnForm,
          late_fee: Number(returnForm.late_fee) || 0,
          additional_charges: Number(returnForm.additional_charges) || 0,
          deposit_refund_amount: Number(returnForm.deposit_refund_amount) || 0,
        },
      });
      setInspectingId(null);
      notify(`Return inspected for booking #${bookingId}`);
      await loadAll();
      if (onCatalogChanged) onCatalogChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleGearSave(e) {
    e.preventDefault();
    setError('');
    try {
      const cleanCode =
        gearForm.item_code?.trim() || generateItemCode(gearForm.brand, gearForm.name);
      const payload = {
        ...gearForm,
        item_code: cleanCode,
        daily_rate: Number(gearForm.daily_rate),
        security_deposit: Number(gearForm.security_deposit || 0),
        total_quantity: Number(gearForm.total_quantity),
        available_quantity: Number(gearForm.available_quantity),
      };
      if (editingId) {
        await apiRequest(`/admin/equipment/${editingId}`, { method: 'PUT', body: payload });
        notify('Equipment updated');
      } else {
        await apiRequest('/admin/equipment', { method: 'POST', body: payload });
        notify('New equipment added to LENSORA catalog');
      }
      setGearForm(EMPTY_GEAR);
      setEditingId(null);
      await loadAll();
      if (onCatalogChanged) onCatalogChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleGearDelete(id) {
    setError('');
    try {
      await apiRequest(`/admin/equipment/${id}`, { method: 'DELETE' });
      notify('Equipment removed');
      await loadAll();
      if (onCatalogChanged) onCatalogChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleShotAdd(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/admin/equipment/${shotForm.equipment_id}/sample-shots`, {
        method: 'POST',
        body: {
          image_url: shotForm.image_url,
          caption: shotForm.caption,
          photo_type: shotForm.photo_type,
        },
      });
      setShotForm((prev) => ({ ...prev, image_url: '', caption: '' }));
      notify('Sample shot added to camera gallery');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-6 py-10 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8D9CD] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
            LENSORA Studio Operations
          </p>
          <h2 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A] sm:text-4xl">
            Admin Dashboard
          </h2>
        </div>

        <div className="flex flex-wrap gap-2 text-xs font-medium">
          {[
            ['bookings', 'Bookings & Returns'],
            ['equipment', 'Inventory & Sample Shots'],
            ['logs', 'Activity Logs'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-4 py-2 ${
                tab === key
                  ? 'bg-[#302C2A] text-white'
                  : 'border border-[#E8D9CD] bg-white text-[#51443C]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Summary */}
      {stats && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
            <p className="text-xs text-[#8B7468]">Total Equipment Units</p>
            <p className="mt-1 text-2xl font-semibold text-[#302C2A]">{stats.total_units}</p>
          </div>
          <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
            <p className="text-xs text-[#8B7468]">Pending Bookings</p>
            <p className="mt-1 text-2xl font-semibold text-[#302C2A]">{stats.pending_bookings}</p>
          </div>
          <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
            <p className="text-xs text-[#8B7468]">Active Rentals</p>
            <p className="mt-1 text-2xl font-semibold text-[#302C2A]">{stats.active_rentals}</p>
          </div>
          <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
            <p className="text-xs text-[#8B7468]">Rental Revenue</p>
            <p className="mt-1 text-2xl font-semibold text-[#302C2A]">
              ₱{Number(stats.total_revenue || 0).toLocaleString()}
            </p>
          </div>
        </div>
      )}

      {message && (
        <div className="mt-4 rounded-lg bg-[#F1E9E0] px-4 py-2.5 text-xs font-medium text-[#302C2A]">
          {message}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-lg bg-[#D7B8AE]/60 px-4 py-2.5 text-xs font-medium text-[#302C2A]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 rounded-xl border border-[#E8D9CD] bg-white p-8 text-center text-sm text-[#8B7468]">
          Loading studio records...
        </div>
      ) : (
        <>
          {tab === 'bookings' && (
            <div className="mt-8 space-y-4">
              {bookings.length === 0 ? (
                <div className="rounded-xl border border-[#E8D9CD] bg-white p-8 text-center text-sm text-[#8B7468]">
                  No reservations found yet.
                </div>
              ) : (
                bookings.map((b) => (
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
                          {Number(b.amount_paid || 0).toLocaleString()} (
                          {b.payment_status || 'unpaid'}
                          {b.payment_method ? ` via ${String(b.payment_method).toUpperCase()}` : ''}
                          {b.payment_reference ? ` · Ref: ${b.payment_reference}` : ''}) · Deposit: ₱
                          {Number(b.deposit_amount || 0).toLocaleString()} (
                          {b.refund_status || 'held'})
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
                            onClick={() => handleStatusChange(b.id, 'approved')}
                            className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(b.id, 'rejected')}
                            className="rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-1.5 text-xs font-medium text-[#51443C]"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {b.status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(b.id, 'preparing')}
                          className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white"
                        >
                          Start Preparing Gear
                        </button>
                      )}
                      {b.status === 'preparing' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStatusChange(
                              b.id,
                              b.fulfillment_type === 'delivery'
                                ? 'out_for_delivery'
                                : 'ready_for_pickup',
                              b.fulfillment_type === 'delivery' ? 'dispatched' : 'ready'
                            )
                          }
                          className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white"
                        >
                          {b.fulfillment_type === 'delivery'
                            ? 'Dispatch for Delivery'
                            : 'Mark Ready for Pickup'}
                        </button>
                      )}
                      {['ready_for_pickup', 'out_for_delivery'].includes(b.status) && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(b.id, 'active', 'delivered')}
                          className="rounded-lg bg-[#302C2A] px-3.5 py-1.5 text-xs font-medium text-white"
                        >
                          Release / Start Rental
                        </button>
                      )}
                      {['active', 'overdue'].includes(b.status) && (
                        <button
                          type="button"
                          onClick={() => openReturnInspector(b)}
                          className="rounded-lg bg-[#51443C] px-3.5 py-1.5 text-xs font-medium text-white"
                        >
                          Inspect Return &amp; Deposit
                        </button>
                      )}
                      {b.payment_status !== 'paid' &&
                        !['cancelled', 'rejected'].includes(b.status) && (
                          <button
                            type="button"
                            onClick={() => handleMarkPaid(b)}
                            className="rounded-lg border border-[#E8D9CD] bg-[#F7F3EE] px-3.5 py-1.5 text-xs font-medium text-[#302C2A]"
                          >
                            Record Full Payment (₱
                            {Number(b.total_amount_due || 0).toLocaleString()})
                          </button>
                        )}
                    </div>

                    {inspectingId === b.id && (
                      <form
                        onSubmit={(e) => handleReturnSubmit(e, b.id)}
                        className="mt-4 grid gap-3 rounded-lg bg-[#F7F3EE] p-4 text-xs sm:grid-cols-4"
                      >
                        <div>
                          <label className="block font-medium">Condition</label>
                          <select
                            value={returnForm.return_condition}
                            onChange={(e) =>
                              setReturnForm({ ...returnForm, return_condition: e.target.value })
                            }
                            className="mt-1 w-full rounded border border-[#E8D9CD] bg-white p-1.5"
                          >
                            <option value="good">Good</option>
                            <option value="minor_wear">Minor Wear</option>
                            <option value="damaged">Damaged</option>
                            <option value="missing_parts">Missing Parts</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium">Late Fee (₱)</label>
                          <input
                            type="number"
                            min={0}
                            value={returnForm.late_fee}
                            onChange={(e) =>
                              setReturnForm({ ...returnForm, late_fee: e.target.value })
                            }
                            className="mt-1 w-full rounded border border-[#E8D9CD] bg-white p-1.5"
                          />
                        </div>
                        <div>
                          <label className="block font-medium">Damage / Extra Charges (₱)</label>
                          <input
                            type="number"
                            min={0}
                            value={returnForm.additional_charges}
                            onChange={(e) =>
                              setReturnForm({
                                ...returnForm,
                                additional_charges: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#E8D9CD] bg-white p-1.5"
                          />
                        </div>
                        <div>
                          <label className="block font-medium">Deposit Refund (₱)</label>
                          <input
                            type="number"
                            min={0}
                            value={returnForm.deposit_refund_amount}
                            onChange={(e) =>
                              setReturnForm({
                                ...returnForm,
                                deposit_refund_amount: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#E8D9CD] bg-white p-1.5"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-medium">Missing Accessories / Notes</label>
                          <input
                            type="text"
                            placeholder="e.g. All batteries & charger returned"
                            value={returnForm.inspection_notes}
                            onChange={(e) =>
                              setReturnForm({
                                ...returnForm,
                                inspection_notes: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#E8D9CD] bg-white p-1.5"
                          />
                        </div>
                        <div className="flex items-end sm:col-span-2">
                          <button
                            type="submit"
                            className="rounded-lg bg-[#302C2A] px-4 py-2 font-medium text-white"
                          >
                            Complete Return Inspection
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'equipment' && (
            <div className="mt-8 grid gap-8 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-5">
                <form
                  onSubmit={handleGearSave}
                  className="space-y-3 rounded-xl border border-[#E8D9CD] bg-white p-5 text-xs"
                >
                  <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
                    {editingId ? 'Edit Equipment' : 'Add Equipment'}
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Item Code (auto if blank)"
                      value={gearForm.item_code}
                      onChange={(e) => setGearForm({ ...gearForm, item_code: e.target.value })}
                      className="rounded-lg border border-[#E8D9CD] px-3 py-2"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Equipment Name (e.g. Sony A7 IV)"
                      value={gearForm.name}
                      onChange={(e) => setGearForm({ ...gearForm, name: e.target.value })}
                      className="rounded-lg border border-[#E8D9CD] px-3 py-2"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Brand (Sony, Canon...)"
                      value={gearForm.brand}
                      onChange={(e) => setGearForm({ ...gearForm, brand: e.target.value })}
                      className="rounded-lg border border-[#E8D9CD] px-3 py-2"
                    />
                    <select
                      value={gearForm.category}
                      onChange={(e) => setGearForm({ ...gearForm, category: e.target.value })}
                      className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-2"
                    >
                      <option>Mirrorless Cameras</option>
                      <option>DSLR Cameras</option>
                      <option>Film Cameras</option>
                      <option>Camera Lenses</option>
                      <option>Action Cameras</option>
                      <option>Lighting Equipment</option>
                      <option>Tripods</option>
                      <option>Camera Accessories</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      required
                      placeholder="Daily Rate (₱)"
                      value={gearForm.daily_rate}
                      onChange={(e) => setGearForm({ ...gearForm, daily_rate: e.target.value })}
                      className="rounded-lg border border-[#E8D9CD] px-3 py-2"
                    />
                    <input
                      type="number"
                      required
                      placeholder="Security Deposit (₱)"
                      value={gearForm.security_deposit}
                      onChange={(e) =>
                        setGearForm({ ...gearForm, security_deposit: e.target.value })
                      }
                      className="rounded-lg border border-[#E8D9CD] px-3 py-2"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      required
                      placeholder="Total Qty"
                      value={gearForm.total_quantity}
                      onChange={(e) =>
                        setGearForm({ ...gearForm, total_quantity: e.target.value })
                      }
                      className="rounded-lg border border-[#E8D9CD] px-3 py-2"
                    />
                    <input
                      type="number"
                      min={0}
                      required
                      placeholder="Available Qty"
                      value={gearForm.available_quantity}
                      onChange={(e) =>
                        setGearForm({ ...gearForm, available_quantity: e.target.value })
                      }
                      className="rounded-lg border border-[#E8D9CD] px-3 py-2"
                    />
                  </div>
                  <input
                    type="url"
                    placeholder="Image URL (https://...)"
                    value={gearForm.image_url}
                    onChange={(e) => setGearForm({ ...gearForm, image_url: e.target.value })}
                    className="w-full rounded-lg border border-[#E8D9CD] px-3 py-2"
                  />
                  <textarea
                    rows={2}
                    placeholder="Description..."
                    value={gearForm.description}
                    onChange={(e) => setGearForm({ ...gearForm, description: e.target.value })}
                    className="w-full rounded-lg border border-[#E8D9CD] px-3 py-2"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="rounded-lg bg-[#302C2A] px-4 py-2 font-medium text-white"
                    >
                      {editingId ? 'Save Changes' : 'Create Gear'}
                    </button>
                    {editingId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setGearForm(EMPTY_GEAR);
                        }}
                        className="rounded-lg border border-[#E8D9CD] px-3 py-2"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>

                <form
                  onSubmit={handleShotAdd}
                  className="space-y-3 rounded-xl border border-[#E8D9CD] bg-white p-5 text-xs"
                >
                  <h4 className="font-editorial text-xl font-semibold text-[#302C2A]">
                    Add &ldquo;Shot on This Camera&rdquo; Sample
                  </h4>
                  <select
                    value={shotForm.equipment_id}
                    onChange={(e) => setShotForm({ ...shotForm, equipment_id: e.target.value })}
                    className="w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2"
                  >
                    {equipment.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="url"
                    required
                    placeholder="Sample Photo URL"
                    value={shotForm.image_url}
                    onChange={(e) => setShotForm({ ...shotForm, image_url: e.target.value })}
                    className="w-full rounded-lg border border-[#E8D9CD] px-3 py-2"
                  />
                  <input
                    type="text"
                    placeholder="Caption (e.g. Golden hour portrait at 85mm f/1.4)"
                    value={shotForm.caption}
                    onChange={(e) => setShotForm({ ...shotForm, caption: e.target.value })}
                    className="w-full rounded-lg border border-[#E8D9CD] px-3 py-2"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#51443C] px-4 py-2 font-medium text-white"
                  >
                    Add Sample Shot
                  </button>
                </form>
              </div>

              <div className="space-y-3 lg:col-span-7">
                {equipment.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E8D9CD] bg-white p-4"
                  >
                    <div>
                      <p className="text-xs text-[#8B7468]">
                        {item.item_code ? `${item.item_code} · ` : ''}
                        {item.brand} · {item.category} · {item.status}
                      </p>
                      <h4 className="font-editorial text-xl font-semibold text-[#302C2A]">
                        {item.name}
                      </h4>
                      <p className="text-xs text-[#51443C]">
                        ₱{Number(item.daily_rate).toLocaleString()}/day · {item.available_quantity}/
                        {item.total_quantity} available
                      </p>
                    </div>
                    <div className="flex gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setGearForm({
                            item_code: item.item_code || '',
                            name: item.name || '',
                            brand: item.brand || '',
                            category: item.category || 'Mirrorless Cameras',
                            description: item.description || '',
                            sensor_info: item.sensor_info || '',
                            resolution: item.resolution || '',
                            lens_compatibility: item.lens_compatibility || '',
                            included_accessories: item.included_accessories || '',
                            daily_rate: item.daily_rate ?? '',
                            security_deposit: item.security_deposit ?? '',
                            total_quantity: item.total_quantity ?? 1,
                            available_quantity: item.available_quantity ?? 1,
                            equipment_condition: item.equipment_condition || 'Excellent',
                            status: item.status || 'Available',
                            image_url: item.image_url || '',
                          });
                        }}
                        className="rounded-lg border border-[#E8D9CD] px-3 py-1.5 font-medium text-[#51443C]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGearDelete(item.id)}
                        className="rounded-lg bg-[#D7B8AE]/60 px-3 py-1.5 font-medium text-[#302C2A]"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'logs' && (
            <div className="mt-8 space-y-2">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E8D9CD] bg-white px-4 py-3 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#302C2A]">{log.action}</span>
                    <span className="ml-2 text-[#51443C]">{log.description}</span>
                  </div>
                  <span className="text-[#8B7468]">
                    {log.admin_name || 'System'} · {formatDateTime(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}