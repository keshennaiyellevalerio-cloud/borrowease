import { useEffect, useMemo, useState } from 'react';
import { apiRequest, getAuthToken } from '../services/api';
import AdminBookingsTab from './admin/AdminBookingsTab';
import AdminEquipmentTab from './admin/AdminEquipmentTab';
import AdminInventoryTab from './admin/AdminInventoryTab';
import { ConfirmDeleteModal, EquipmentDetailModal } from './admin/AdminModals';
import AdminOverview from './admin/AdminOverview';
import {
  AdminCustomersTab,
  AdminLogsTab,
  AdminPaymentsTab,
} from './admin/AdminSecondaryTab';

const CATEGORIES = [
  'Mirrorless Cameras',
  'DSLR Cameras',
  'Film Cameras',
  'Action Cameras',
];

const CAMERA_CATEGORIES_SET = new Set(CATEGORIES);

const CONDITIONS = ['Excellent', 'Good', 'Fair', 'Under Maintenance'];
const STATUSES = ['Available', 'Fully Rented', 'Maintenance', 'Inactive'];
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png'];
const ALLOWED_IMAGE_EXTS = ['.jpg', '.jpeg', '.png'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_SAMPLE_SHOTS = 6;
const ITEMS_PER_PAGE = 8;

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
  late_fee_note: '',
  total_quantity: 1,
  available_quantity: 1,
  equipment_condition: 'Excellent',
  status: 'Available',
  image_url: '',
  sample_shots: [],
};

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'equipment', label: 'Equipment' },
  { key: 'rentals', label: 'Rentals' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'returns', label: 'Returns' },
  { key: 'payments', label: 'Payments' },
  { key: 'customers', label: 'Customers' },
  { key: 'logs', label: 'Activity Logs' },
];

function generateItemCode(brand, name) {
  const b =
    String(brand || 'LNS')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'LNS';
  const n =
    String(name || 'CAM')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 4)
      .toUpperCase() || 'CAM';
  const suffix = Math.floor(100 + Math.random() * 900);
  return `${b}-${n}-${suffix}`;
}

function validateImageFile(file) {
  if (!file) return 'No file selected.';
  const lowerName = (file.name || '').toLowerCase();
  const hasValidExt = ALLOWED_IMAGE_EXTS.some((ext) => lowerName.endsWith(ext));
  const hasValidMime = ALLOWED_IMAGE_TYPES.includes((file.type || '').toLowerCase());
  if (!hasValidExt || !hasValidMime) {
    return 'Unsupported format. Please upload a PNG, JPG, or JPEG image.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'File is too large. Maximum allowed image size is 5 MB.';
  }
  return '';
}

export default function AdminDashboard({ onCatalogChanged }) {
  const [section, setSection] = useState('dashboard');
  const [overview, setOverview] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('name_asc');
  const [currentPage, setCurrentPage] = useState(1);

  const [gearForm, setGearForm] = useState(EMPTY_GEAR);
  const [editingId, setEditingId] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null);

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

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [overviewData, bookingsData, eqData, logsData, customersData] = await Promise.all([
        apiRequest('/admin/overview'),
        apiRequest('/admin/bookings'),
        apiRequest('/admin/equipment'),
        apiRequest('/admin/activity-logs'),
        apiRequest('/admin/customers').catch(() => []),
      ]);
      setOverview(overviewData || null);
      setBookings(Array.isArray(bookingsData) ? bookingsData : []);
      const list = Array.isArray(eqData)
        ? eqData.filter((item) =>
            CAMERA_CATEGORIES_SET.has(String(item.category || '').trim())
          )
        : [];
      setEquipment(list);
      setLogs(Array.isArray(logsData) ? logsData : []);
      setCustomers(Array.isArray(customersData) ? customersData : []);
    } catch (err) {
      setError(err.message || 'Failed to load admin studio');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, categoryFilter, statusFilter, sortBy, section]);

  function notify(msg) {
    setMessage(msg);
    setTimeout(() => setMessage(''), 3500);
  }

  function resetGearEditor() {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    if (Array.isArray(gearForm.sample_shots)) {
      for (const shot of gearForm.sample_shots) {
        if (shot?.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(shot.previewUrl);
        }
      }
    }
    setEditingId(null);
    setGearForm(EMPTY_GEAR);
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setUploadError('');
  }

  async function beginEditGear(item) {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setEditingId(item.id);
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setUploadError('');
    setGearForm({
      item_code: item.item_code || '',
      name: item.name || '',
      brand: item.brand || '',
      category: CAMERA_CATEGORIES_SET.has(String(item.category || '').trim())
        ? item.category
        : 'Mirrorless Cameras',
      description: item.description || '',
      sensor_info: item.sensor_info || '',
      resolution: item.resolution || '',
      lens_compatibility: item.lens_compatibility || '',
      included_accessories: item.included_accessories || '',
      daily_rate: item.daily_rate ?? '',
      security_deposit: item.security_deposit ?? '',
      late_fee_note: item.late_fee_note || '',
      total_quantity: item.total_quantity ?? 1,
      available_quantity: item.available_quantity ?? 1,
      equipment_condition: item.equipment_condition || 'Excellent',
      status: item.status || 'Available',
      image_url: item.image_url || '',
      sample_shots: [],
    });
    setSection('equipment');

    try {
      const detailRes = await apiRequest(`/admin/equipment/${item.id}/details`);
      const existingShots = Array.isArray(detailRes?.sample_shots)
        ? detailRes.sample_shots.slice(0, MAX_SAMPLE_SHOTS).map((shot) => ({
            id: `db-${shot.id}`,
            name: shot.caption || shot.photo_type || 'Sample shot',
            previewUrl: '',
            file: null,
            url: shot.image_url,
            photo_type: shot.photo_type || 'Sample Shot',
            caption: shot.caption || '',
          }))
        : [];
      setGearForm((prev) => ({ ...prev, sample_shots: existingShots }));
    } catch {
      // Keep editor usable even if details lookup fails
    }
  }

  function handleFileInputChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationMsg = validateImageFile(file);
    if (validationMsg) {
      setUploadError(validationMsg);
      return;
    }

    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    const preview = URL.createObjectURL(file);
    setUploadError('');
    setSelectedFile(file);
    setLocalPreviewUrl(preview);
  }

  function handleRemoveImage() {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setUploadError('');
    setGearForm((prev) => ({ ...prev, image_url: '' }));
  }

  async function uploadFileToServer(file) {
    const formData = new FormData();
    formData.append('image', file);

    const token = getAuthToken();
    const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/admin/equipment/upload-image`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Image upload failed (${res.status})`);
    }
    return data.image_url;
  }

  async function uploadSelectedFileIfNeeded() {
    if (!selectedFile) {
      return gearForm.image_url ? String(gearForm.image_url).trim() : '';
    }

    setUploadingImage(true);
    try {
      return await uploadFileToServer(selectedFile);
    } finally {
      setUploadingImage(false);
    }
  }

  async function resolveSampleShotsPayload(shots) {
    const list = Array.isArray(shots) ? shots.slice(0, MAX_SAMPLE_SHOTS) : [];
    const resolved = [];

    for (const shot of list) {
      if (shot?.file) {
        const uploadedUrl = await uploadFileToServer(shot.file);
        if (uploadedUrl) {
          resolved.push({
            image_url: uploadedUrl,
            photo_type: shot.photo_type || 'Sample Shot',
            caption: shot.caption || null,
          });
        }
      } else {
        const existingUrl = String(shot?.url || shot?.image_url || '').trim();
        if (existingUrl) {
          resolved.push({
            image_url: existingUrl,
            photo_type: shot.photo_type || 'Sample Shot',
            caption: shot.caption || null,
          });
        }
      }
    }

    return resolved.slice(0, MAX_SAMPLE_SHOTS);
  }

  async function handleGearSave(e) {
    e.preventDefault();
    setError('');
    setUploadError('');
    try {
      const finalImageUrl = await uploadSelectedFileIfNeeded();
      const finalSampleShots = await resolveSampleShotsPayload(gearForm.sample_shots);
      const cleanCode =
        gearForm.item_code?.trim() || generateItemCode(gearForm.brand, gearForm.name);
      const totalQty = Math.max(1, Number(gearForm.total_quantity) || 1);
      const availQty = Math.max(
        0,
        Math.min(totalQty, Number(gearForm.available_quantity) || 0)
      );

      const payload = {
        ...gearForm,
        item_code: cleanCode,
        daily_rate: Number(gearForm.daily_rate),
        security_deposit: Number(gearForm.security_deposit || 0),
        total_quantity: totalQty,
        available_quantity: availQty,
        image_url: finalImageUrl,
        sample_shots: finalSampleShots,
        is_active: gearForm.status === 'Inactive' ? 0 : 1,
      };

      if (editingId) {
        await apiRequest(`/admin/equipment/${editingId}`, { method: 'PUT', body: payload });
        notify('Camera updated');
      } else {
        await apiRequest('/admin/equipment', { method: 'POST', body: payload });
        notify('New camera added to LENSORA catalog');
      }

      resetGearEditor();
      await loadAll();
      if (onCatalogChanged) onCatalogChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  async function confirmGearDelete() {
    if (!deleteTarget) return;
    setError('');
    try {
      await apiRequest(`/admin/equipment/${deleteTarget.id}`, { method: 'DELETE' });
      notify(`Removed ${deleteTarget.name}`);
      setDeleteTarget(null);
      if (detailData?.equipment?.id === deleteTarget.id) {
        setDetailModalOpen(false);
        setDetailData(null);
      }
      await loadAll();
      if (onCatalogChanged) onCatalogChanged();
    } catch (err) {
      setError(err.message);
      setDeleteTarget(null);
    }
  }

  async function openEquipmentDetails(item) {
    setDetailModalOpen(true);
    setDetailLoading(true);
    setDetailData({ equipment: item });
    try {
      const res = await apiRequest(`/admin/equipment/${item.id}/details`);
      setDetailData(res);
    } catch (err) {
      setError(err.message || 'Failed to load camera details');
    } finally {
      setDetailLoading(false);
    }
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

  const filteredEquipment = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = equipment.filter((item) => {
      const matchesQuery =
        !q ||
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.brand || '').toLowerCase().includes(q) ||
        String(item.item_code || '').toLowerCase().includes(q);

      const matchesCategory = categoryFilter === 'All' || item.category === categoryFilter;

      const total = Number(item.total_quantity || 0);
      const avail = Number(item.available_quantity || 0);
      const isInactive = item.status === 'Inactive' || Number(item.is_active) === 0;
      const isMaintenance =
        item.status === 'Maintenance' ||
        item.status === 'Under Maintenance' ||
        item.equipment_condition === 'Under Maintenance';
      const isFullyRented =
        !isInactive &&
        !isMaintenance &&
        (item.status === 'Rented' ||
          item.status === 'Reserved' ||
          item.status === 'Fully Rented' ||
          (total > 0 && avail <= 0));

      let matchesStatus = true;
      if (statusFilter === 'Available') {
        matchesStatus = !isInactive && !isMaintenance && !isFullyRented && avail > 0;
      } else if (statusFilter === 'Fully Rented') {
        matchesStatus = isFullyRented;
      } else if (statusFilter === 'Maintenance') {
        matchesStatus = isMaintenance;
      } else if (statusFilter === 'Inactive') {
        matchesStatus = isInactive;
      }

      return matchesQuery && matchesCategory && matchesStatus;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return Number(a.daily_rate || 0) - Number(b.daily_rate || 0);
      if (sortBy === 'price_desc') return Number(b.daily_rate || 0) - Number(a.daily_rate || 0);
      if (sortBy === 'avail_desc')
        return Number(b.available_quantity || 0) - Number(a.available_quantity || 0);
      if (sortBy === 'avail_asc')
        return Number(a.available_quantity || 0) - Number(b.available_quantity || 0);
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }, [equipment, searchQuery, categoryFilter, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredEquipment.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedEquipment = filteredEquipment.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  const stats = overview?.stats || null;
  const popularGear = overview?.charts?.popular_gear || [];
  const lowAvailabilityGear = overview?.charts?.low_availability_gear || [];
  const categoryBreakdown = overview?.charts?.category_breakdown || [];
  const returnBookings = useMemo(
    () => bookings.filter((b) => ['active', 'overdue', 'completed'].includes(b.status)),
    [bookings]
  );

  return (
    <div className="min-h-screen bg-[#F7F3EE] text-[#302C2A]">
      <div className="mx-auto flex max-w-[1440px]">
        <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[#E8D9CD] bg-[#FBF8F4] p-5 md:flex">
          <div>
            <div className="border-b border-[#E8D9CD] pb-4">
              <p className="font-editorial text-2xl font-bold tracking-tight text-[#302C2A]">
                LENSORA.
              </p>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
                Camera Studio
              </p>
            </div>

            <nav className="mt-5 space-y-1 text-xs font-medium">
              {NAV_ITEMS.map((item) => {
                const active = section === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSection(item.key)}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition ${
                      active
                        ? 'bg-[#302C2A] text-white'
                        : 'text-[#51443C] hover:bg-[#F1E9E0] hover:text-[#302C2A]'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="rounded-xl border border-[#E8D9CD] bg-white p-3.5 text-xs">
            <p className="font-semibold text-[#302C2A]">LENSORA Studio Admin</p>
            <p className="text-xs text-[#8B7468]">admin@lensora.com</p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8">
          <div className="mb-4 flex flex-wrap gap-1.5 md:hidden">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                  section === item.key
                    ? 'bg-[#302C2A] text-white'
                    : 'border border-[#E8D9CD] bg-white text-[#51443C]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {message && (
            <div className="mb-4 rounded-xl border border-[#E8D9CD] bg-[#F1E9E0] px-4 py-2.5 text-xs font-medium text-[#302C2A]">
              {message}
            </div>
          )}
          {error && (
            <div className="mb-4 rounded-xl bg-[#D7B8AE]/60 px-4 py-2.5 text-xs font-medium text-[#302C2A]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl border border-[#E8D9CD] bg-white p-10 text-center text-sm text-[#8B7468]">
              Loading LENSORA studio workspace...
            </div>
          ) : (
            <>
              {section === 'dashboard' && (
                <AdminOverview
                  stats={stats}
                  equipment={equipment}
                  categoryBreakdown={categoryBreakdown}
                  lowAvailabilityGear={lowAvailabilityGear}
                  bookings={bookings}
                  popularGear={popularGear}
                  onNavigate={setSection}
                />
              )}

              {section === 'rentals' && (
                <div>
                  <div className="mb-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
                      BOOKING OPERATIONS
                    </p>
                    <h2 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A] sm:text-4xl">
                      Rentals Management
                    </h2>
                    <p className="mt-1 text-xs text-[#51443C] sm:text-sm">
                      Review camera reservations, approvals, and active rentals.
                    </p>
                  </div>
                  <AdminBookingsTab
                    bookings={bookings}
                    inspectingId={inspectingId}
                    returnForm={returnForm}
                    setReturnForm={setReturnForm}
                    onStatusChange={handleStatusChange}
                    onMarkPaid={handleMarkPaid}
                    onOpenReturnInspector={openReturnInspector}
                    onReturnSubmit={handleReturnSubmit}
                  />
                </div>
              )}

              {section === 'returns' && (
                <div>
                  <div className="mb-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
                      CHECK-IN &amp; DEPOSITS
                    </p>
                    <h2 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A] sm:text-4xl">
                      Returns Management
                    </h2>
                    <p className="mt-1 text-xs text-[#51443C] sm:text-sm">
                      Inspect returned cameras, log fees, and process deposit refunds.
                    </p>
                  </div>
                  <AdminBookingsTab
                    bookings={returnBookings}
                    inspectingId={inspectingId}
                    returnForm={returnForm}
                    setReturnForm={setReturnForm}
                    onStatusChange={handleStatusChange}
                    onMarkPaid={handleMarkPaid}
                    onOpenReturnInspector={openReturnInspector}
                    onReturnSubmit={handleReturnSubmit}
                  />
                </div>
              )}

              {section === 'payments' && (
                <AdminPaymentsTab bookings={bookings} onMarkPaid={handleMarkPaid} />
              )}

              {section === 'equipment' && (
                <AdminEquipmentTab
                  section={section}
                  categories={CATEGORIES}
                  conditions={CONDITIONS}
                  statuses={STATUSES}
                  equipment={equipment}
                  paginatedEquipment={paginatedEquipment}
                  filteredCount={filteredEquipment.length}
                  safePage={safePage}
                  totalPages={totalPages}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  categoryFilter={categoryFilter}
                  setCategoryFilter={setCategoryFilter}
                  statusFilter={statusFilter}
                  setStatusFilter={setStatusFilter}
                  sortBy={sortBy}
                  setSortBy={setSortBy}
                  setCurrentPage={setCurrentPage}
                  gearForm={gearForm}
                  setGearForm={setGearForm}
                  editingId={editingId}
                  selectedFile={selectedFile}
                  localPreviewUrl={localPreviewUrl}
                  uploadError={uploadError}
                  uploadingImage={uploadingImage}
                  onResetEditor={resetGearEditor}
                  onBeginEdit={beginEditGear}
                  onFileInputChange={handleFileInputChange}
                  onRemoveImage={handleRemoveImage}
                  onGearSave={handleGearSave}
                  onAutoGenerateCode={() =>
                    setGearForm((prev) => ({
                      ...prev,
                      item_code: generateItemCode(prev.brand, prev.name),
                    }))
                  }
                  onOpenDetails={openEquipmentDetails}
                  onRequestDelete={setDeleteTarget}
                />
              )}

              {section === 'inventory' && (
                <AdminInventoryTab
                  categories={CATEGORIES}
                  statuses={STATUSES}
                  equipment={equipment}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  categoryFilter={categoryFilter}
                  setCategoryFilter={setCategoryFilter}
                  statusFilter={statusFilter}
                  setStatusFilter={setStatusFilter}
                  onManageInventory={() => setSection('equipment')}
                  onSelectEquipment={(item) => beginEditGear(item)}
                />
              )}

              {section === 'customers' && <AdminCustomersTab customers={customers} />}

              {section === 'logs' && <AdminLogsTab logs={logs} />}
            </>
          )}
        </main>
      </div>

      <EquipmentDetailModal
        isOpen={detailModalOpen}
        loading={detailLoading}
        data={detailData}
        onClose={() => {
          setDetailModalOpen(false);
          setDetailData(null);
        }}
      />

      <ConfirmDeleteModal
        target={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmGearDelete}
      />
    </div>
  );
}