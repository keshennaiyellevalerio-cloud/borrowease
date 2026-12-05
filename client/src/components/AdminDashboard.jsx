import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../services/api';
import AdminOverview from './admin/AdminOverview';
import AdminEquipmentTab from './admin/AdminEquipmentTab';
import AdminBookingsTab from './admin/AdminBookingsTab';
import AdminInventoryTab from './admin/AdminInventoryTab';
import AdminReturnsTab from './admin/AdminReturnsTab';
import {
  AdminPaymentsTab,
  AdminCustomersTab,
  AdminLogsTab,
} from './admin/AdminSecondaryTab';
import {
  EquipmentDetailModal,
  ConfirmDeleteModal,
} from './admin/AdminModals';

const CATEGORIES = [
  'Mirrorless Cameras',
  'DSLR Cameras',
  'Film Cameras',
  'Action & Pocket Cams',
  'Lenses & Accessories',
];

const CONDITIONS = ['Excellent', 'Good', 'Fair', 'Damaged'];
const STATUSES = ['Available', 'Rented', 'Maintenance', 'Inactive'];
const PAGE_SIZE = 8;

const NAV_ITEMS = [
  { key: 'overview', label: 'Dashboard' },
  { key: 'equipment', label: 'Equipment' },
  { key: 'bookings', label: 'Rentals' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'returns', label: 'Returns' },
  { key: 'payments', label: 'Payments' },
  { key: 'messages', label: 'Messages' },
  { key: 'customers', label: 'Customers' },
  { key: 'logs', label: 'Activity Logs' },
];

const EMPTY_GEAR_FORM = {
  item_code: '',
  brand: '',
  name: '',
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

const EMPTY_RETURN_FORM = {
  return_condition: 'good',
  missing_accessories: '',
  late_fee: 0,
  additional_charges: 0,
  inspection_notes: '',
  deposit_refund_amount: 0,
  deposit_refund_status: 'refunded',
};

function generateItemCode(brand, name) {
  const b = (brand || 'CAM')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3)
    .padEnd(3, 'X');
  const n = (name || 'GEAR')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3)
    .padEnd(3, 'X');
  const num = Math.floor(100 + Math.random() * 900);
  return `${b}-${n}-${num}`;
}

function mapBackendStatusToUi(status, isActive) {
  if (Number(isActive) === 0 || status === 'Unavailable') return 'Inactive';
  if (status === 'Under Maintenance' || status === 'Damaged') return 'Maintenance';
  if (status === 'Rented' || status === 'Reserved') return 'Rented';
  return 'Available';
}

function formatMessageTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function AdminMessagesTab({ onUnreadChanged }) {
  const [threads, setThreads] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [replyText, setReplyText] = useState('');
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const loadThreads = useCallback(async () => {
    try {
      const res = await apiRequest('/admin/chat/threads');
      const list = Array.isArray(res?.threads) ? res.threads : [];
      setThreads(list);
      const totalUnread = list.reduce((sum, t) => sum + Number(t.unread_count || 0), 0);
      if (onUnreadChanged) onUnreadChanged(totalUnread);
      setSelectedCustomerId((prev) => {
        if (prev && list.some((t) => Number(t.customer_id) === Number(prev))) {
          return prev;
        }
        return list[0]?.customer_id ?? null;
      });
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load chat threads');
    } finally {
      setLoadingThreads(false);
    }
  }, [onUnreadChanged]);

  const loadThreadMessages = useCallback(
    async (customerId) => {
      if (!customerId) {
        setMessages([]);
        return;
      }
      setLoadingThread(true);
      try {
        const res = await apiRequest(`/admin/chat/threads/${customerId}`);
        setMessages(Array.isArray(res?.messages) ? res.messages : []);
        setThreads((prev) => {
          const updated = prev.map((t) =>
            Number(t.customer_id) === Number(customerId) ? { ...t, unread_count: 0 } : t
          );
          if (onUnreadChanged) {
            const totalUnread = updated.reduce(
              (sum, t) => sum + Number(t.unread_count || 0),
              0
            );
            onUnreadChanged(totalUnread);
          }
          return updated;
        });
        setError('');
      } catch (err) {
        setError(err.message || 'Failed to load conversation');
      } finally {
        setLoadingThread(false);
      }
    },
    [onUnreadChanged]
  );

  useEffect(() => {
    loadThreads();
    const interval = setInterval(loadThreads, 8000);
    return () => clearInterval(interval);
  }, [loadThreads]);

  useEffect(() => {
    if (selectedCustomerId) {
      loadThreadMessages(selectedCustomerId);
    } else {
      setMessages([]);
    }
  }, [selectedCustomerId, loadThreadMessages]);

  async function handleSendReply(e) {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean || !selectedCustomerId || sending) return;
    setSending(true);
    setError('');
    try {
      const created = await apiRequest(`/admin/chat/threads/${selectedCustomerId}`, {
        method: 'POST',
        body: { message: clean },
      });
      setReplyText('');
      setMessages((prev) => [...prev, created]);
      await loadThreads();
    } catch (err) {
      setError(err.message || 'Failed to send reply');
    } finally {
      setSending(false);
    }
  }

  const activeThread = threads.find(
    (t) => Number(t.customer_id) === Number(selectedCustomerId)
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-[#302C2A]">
            Studio Messages Inbox
          </h2>
          <p className="text-xs text-[#8B7468]">
            Respond to customer rental questions and camera inquiries.
          </p>
        </div>
        <button
          type="button"
          onClick={loadThreads}
          className="rounded-xl border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F7F3EE]"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E5B8AF] bg-[#F9E4E1] px-4 py-2.5 text-xs font-medium text-[#8E3528]">
          {error}
        </div>
      )}

      <div className="grid min-h-[460px] grid-cols-1 overflow-hidden rounded-2xl border border-[#E8D9CD] bg-white md:grid-cols-12">
        {/* Thread List */}
        <div className="border-b border-[#E8D9CD] bg-[#FBF8F4] md:col-span-4 md:border-b-0 md:border-r">
          {loadingThreads ? (
            <div className="p-6 text-xs text-[#8B7468]">Loading conversations...</div>
          ) : threads.length === 0 ? (
            <div className="p-6 text-xs text-[#8B7468]">No customer messages yet.</div>
          ) : (
            <div className="divide-y divide-[#E8D9CD]">
              {threads.map((thread) => {
                const isSelected = Number(thread.customer_id) === Number(selectedCustomerId);
                const unread = Number(thread.unread_count || 0);
                return (
                  <button
                    key={thread.customer_id}
                    type="button"
                    onClick={() => setSelectedCustomerId(thread.customer_id)}
                    className={`block w-full p-3.5 text-left transition ${
                      isSelected ? 'bg-[#302C2A] text-white' : 'hover:bg-[#F1E9E0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold">
                        {thread.customer_name || thread.customer_email || `Customer #${thread.customer_id}`}
                      </span>
                      {unread > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isSelected
                              ? 'bg-white text-[#302C2A]'
                              : 'bg-[#302C2A] text-white'
                          }`}
                        >
                          {unread}
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-1 truncate text-[11px] ${
                        isSelected ? 'text-[#E8D9CD]' : 'text-[#8B7468]'
                      }`}
                    >
                      {thread.last_message || 'No messages'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Conversation Pane */}
        <div className="flex flex-col md:col-span-8">
          {!selectedCustomerId ? (
            <div className="flex flex-1 items-center justify-center p-6 text-xs text-[#8B7468]">
              Select a customer thread to view messages.
            </div>
          ) : (
            <>
              <div className="border-b border-[#E8D9CD] bg-[#FBF8F4] px-4 py-3">
                <p className="text-xs font-semibold text-[#302C2A]">
                  {activeThread?.customer_name || `Customer #${selectedCustomerId}`}
                </p>
                {activeThread?.customer_email && (
                  <p className="text-[11px] text-[#8B7468]">{activeThread.customer_email}</p>
                )}
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-4" style={{ maxHeight: '320px' }}>
                {loadingThread ? (
                  <p className="text-xs text-[#8B7468]">Loading messages...</p>
                ) : messages.length === 0 ? (
                  <p className="text-xs text-[#8B7468]">No messages in this thread yet.</p>
                ) : (
                  messages.map((msg) => {
                    const isAdmin = msg.sender_role === 'admin';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isAdmin ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs ${
                            isAdmin
                              ? 'bg-[#302C2A] text-white'
                              : 'border border-[#E8D9CD] bg-[#F7F3EE] text-[#302C2A]'
                          }`}
                        >
                          {msg.equipment_name && (
                            <p
                              className={`mb-1 text-[10px] font-semibold uppercase tracking-wider ${
                                isAdmin ? 'text-[#E8D9CD]' : 'text-[#8B7468]'
                              }`}
                            >
                              Gear: {msg.equipment_name}
                            </p>
                          )}
                          <p className="whitespace-pre-wrap">{msg.message}</p>
                        </div>
                        <span className="mt-1 text-[10px] text-[#8B7468]">
                          {msg.sender_name || (isAdmin ? 'LENSORA Studio' : 'Customer')} ·{' '}
                          {formatMessageTime(msg.created_at)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSendReply}
                className="flex items-center gap-2 border-t border-[#E8D9CD] bg-[#FBF8F4] p-3"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a reply from LENSORA Studio..."
                  className="flex-1 rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="rounded-xl bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#51443C] disabled:opacity-50"
                >
                  {sending ? 'Sending...' : 'Send'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminDashboard({ currentUser, onEquipmentMutated }) {
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [equipment, setEquipment] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState({ type: '', text: '' });

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('name_asc');
  const [currentPage, setCurrentPage] = useState(1);

  const [gearForm, setGearForm] = useState(EMPTY_GEAR_FORM);
  const [editingId, setEditingId] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  const [detailsModal, setDetailsModal] = useState({
    open: false,
    loading: false,
    data: null,
    error: '',
  });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [inspectingId, setInspectingId] = useState(null);
  const [returnForm, setReturnForm] = useState(EMPTY_RETURN_FORM);

  const clearLocalPreview = useCallback(() => {
    setLocalPreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return '';
    });
  }, []);

  useEffect(() => {
    return () => {
      clearLocalPreview();
    };
  }, [clearLocalPreview]);

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, eqRes, bkRes, cuRes, lgRes, chatRes] = await Promise.all([
        apiRequest('/admin/overview'),
        apiRequest('/admin/equipment'),
        apiRequest('/admin/bookings'),
        apiRequest('/admin/customers'),
        apiRequest('/admin/activity-logs'),
        apiRequest('/admin/chat/threads').catch(() => ({ threads: [] })),
      ]);
      setOverview(ovRes);
      setEquipment(Array.isArray(eqRes) ? eqRes : []);
      setBookings(Array.isArray(bkRes) ? bkRes : []);
      setCustomers(Array.isArray(cuRes) ? cuRes : []);
      setLogs(Array.isArray(lgRes) ? lgRes : []);
      const threads = Array.isArray(chatRes?.threads) ? chatRes.threads : [];
      setUnreadMessages(
        threads.reduce((sum, t) => sum + Number(t.unread_count || 0), 0)
      );
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to load admin data' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, categoryFilter, statusFilter, sortBy, activeTab]);

  const filteredEquipment = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = equipment.filter((item) => {
      const matchesSearch =
        !q ||
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.brand || '').toLowerCase().includes(q) ||
        String(item.item_code || '').toLowerCase().includes(q);

      const matchesCategory = categoryFilter === 'All' || item.category === categoryFilter;

      const uiStatus = mapBackendStatusToUi(item.status, item.is_active);
      let matchesStatus = true;
      if (statusFilter === 'Available') {
        matchesStatus = uiStatus === 'Available' && Number(item.available_quantity) > 0;
      } else if (statusFilter === 'Fully Rented') {
        matchesStatus =
          uiStatus === 'Rented' ||
          (uiStatus === 'Available' && Number(item.available_quantity) <= 0);
      } else if (statusFilter === 'Maintenance') {
        matchesStatus = uiStatus === 'Maintenance';
      } else if (statusFilter === 'Inactive') {
        matchesStatus = uiStatus === 'Inactive';
      }

      return matchesSearch && matchesCategory && matchesStatus;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'price_asc') return Number(a.daily_rate) - Number(b.daily_rate);
      if (sortBy === 'price_desc') return Number(b.daily_rate) - Number(a.daily_rate);
      if (sortBy === 'avail_desc') {
        return Number(b.available_quantity) - Number(a.available_quantity);
      }
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    return sorted;
  }, [equipment, searchQuery, categoryFilter, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredEquipment.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedEquipment = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredEquipment.slice(start, start + PAGE_SIZE);
  }, [filteredEquipment, safePage]);

  function resetEditor() {
    setEditingId(null);
    setGearForm({
      ...EMPTY_GEAR_FORM,
      item_code: generateItemCode('CAM', 'GEAR'),
    });
    setSelectedFile(null);
    clearLocalPreview();
    setUploadError('');
  }

  async function beginEdit(item) {
    setEditingId(item.id);
    setSelectedFile(null);
    clearLocalPreview();
    setUploadError('');

    let loadedShots = [];
    try {
      const detailRes = await apiRequest(`/admin/equipment/${item.id}/details`);
      if (Array.isArray(detailRes?.sample_shots)) {
        loadedShots = detailRes.sample_shots.slice(0, 6).map((shot, idx) => ({
          id: shot.id || `shot-${idx}`,
          name: shot.caption || shot.photo_type || `Sample ${idx + 1}`,
          previewUrl: shot.image_url,
          url: shot.image_url,
          aspect_ratio: String(shot.photo_type || '').toLowerCase().includes('landscape')
            ? '4:3'
            : '3:4',
          photo_type: shot.photo_type || 'Portrait',
          caption: shot.caption || '',
        }));
      }
    } catch {
      loadedShots = [];
    }

    setGearForm({
      item_code: item.item_code || '',
      brand: item.brand || '',
      name: item.name || '',
      category: CATEGORIES.includes(item.category) ? item.category : 'Mirrorless Cameras',
      description: item.description || '',
      sensor_info: item.sensor_info || '',
      resolution: item.resolution || '',
      lens_compatibility: item.lens_compatibility || '',
      included_accessories: item.included_accessories || '',
      daily_rate: item.daily_rate ?? '',
      security_deposit: item.security_deposit ?? '',
      late_fee_note: item.late_fee_note ?? '',
      total_quantity: item.total_quantity ?? 1,
      available_quantity: item.available_quantity ?? 1,
      equipment_condition: CONDITIONS.includes(item.equipment_condition)
        ? item.equipment_condition
        : 'Excellent',
      status: mapBackendStatusToUi(item.status, item.is_active),
      image_url: item.image_url || '',
      sample_shots: loadedShots,
    });
    setActiveTab('equipment');
  }

  function handleFileInputChange(e) {
    const file = e.target.files?.[0];
    setUploadError('');
    if (!file) return;

    const validTypes = ['image/jpeg', 'image/jpg', 'image/png'];
    const lowerName = file.name.toLowerCase();
    const validExt =
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.png');

    if (!validTypes.includes(file.type) || !validExt) {
      setSelectedFile(null);
      clearLocalPreview();
      setUploadError('Unsupported file format. Only PNG, JPG, and JPEG images are allowed.');
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setSelectedFile(null);
      clearLocalPreview();
      setUploadError('Image file size must be 5 MB or smaller.');
      e.target.value = '';
      return;
    }

    clearLocalPreview();
    setSelectedFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
  }

  function handleRemoveImage() {
    setSelectedFile(null);
    clearLocalPreview();
    setUploadError('');
    setGearForm((prev) => ({ ...prev, image_url: '' }));
  }

  async function handleGearSave(e) {
    e.preventDefault();
    setBanner({ type: '', text: '' });
    setUploadError('');

    let finalImageUrl = (gearForm.image_url || '').trim();

    if (selectedFile) {
      setUploadingImage(true);
      try {
        const fd = new FormData();
        fd.append('image', selectedFile);
        const uploadRes = await apiRequest('/admin/equipment/upload-image', {
          method: 'POST',
          body: fd,
          isFormData: true,
        });
        finalImageUrl = uploadRes.image_url;
      } catch (err) {
        setUploadError(err.message || 'Image upload failed');
        setBanner({ type: 'error', text: err.message || 'Image upload failed' });
        setUploadingImage(false);
        return;
      } finally {
        setUploadingImage(false);
      }
    }

    const uploadedSampleShots = [];
    const rawShots = Array.isArray(gearForm.sample_shots)
      ? gearForm.sample_shots.slice(0, 6)
      : [];

    for (const shot of rawShots) {
      const ratio = shot.aspect_ratio === '4:3' ? '4:3' : '3:4';
      const photoType = ratio === '4:3' ? 'Landscape' : 'Portrait';
      if (shot.file) {
        const sfd = new FormData();
        sfd.append('image', shot.file);
        const up = await apiRequest('/admin/equipment/upload-image', {
          method: 'POST',
          body: sfd,
          isFormData: true,
        });
        uploadedSampleShots.push({
          image_url: up.image_url,
          photo_type: photoType,
          caption: shot.caption || null,
        });
      } else {
        const existingUrl = String(shot.url || shot.image_url || '').trim();
        if (existingUrl && !existingUrl.startsWith('blob:')) {
          uploadedSampleShots.push({
            image_url: existingUrl,
            photo_type: photoType,
            caption: shot.caption || null,
          });
        }
      }
    }

    const finalItemCode =
      (gearForm.item_code || '').trim() || generateItemCode(gearForm.brand, gearForm.name);

    const payload = {
      ...gearForm,
      item_code: finalItemCode,
      image_url: finalImageUrl || null,
      daily_rate: Number(gearForm.daily_rate),
      security_deposit: Number(gearForm.security_deposit || 0),
      total_quantity: Number(gearForm.total_quantity || 1),
      available_quantity: Number(gearForm.available_quantity ?? gearForm.total_quantity ?? 1),
      is_active: gearForm.status === 'Inactive' ? 0 : 1,
      sample_shots: uploadedSampleShots,
    };

    try {
      if (editingId) {
        await apiRequest(`/admin/equipment/${editingId}`, {
          method: 'PUT',
          body: payload,
        });
        setBanner({ type: 'success', text: 'Camera updated in catalog.' });
      } else {
        await apiRequest('/admin/equipment', {
          method: 'POST',
          body: payload,
        });
        setBanner({ type: 'success', text: 'New camera added to catalog.' });
      }
      resetEditor();
      await loadAllAdminData();
      if (onEquipmentMutated) onEquipmentMutated();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to save camera' });
    }
  }

  async function openEquipmentDetails(item) {
    setDetailsModal({ open: true, loading: true, data: null, error: '' });
    try {
      const data = await apiRequest(`/admin/equipment/${item.id}/details`);
      setDetailsModal({ open: true, loading: false, data, error: '' });
    } catch (err) {
      setDetailsModal({
        open: true,
        loading: false,
        data: null,
        error: err.message || 'Failed to load camera details',
      });
    }
  }

  async function confirmDeleteEquipment() {
    if (!deleteTarget) return;
    setDeleting(true);
    setBanner({ type: '', text: '' });
    try {
      await apiRequest(`/admin/equipment/${deleteTarget.id}`, { method: 'DELETE' });
      setBanner({ type: 'success', text: `Deleted "${deleteTarget.name}".` });
      if (editingId === deleteTarget.id) {
        resetEditor();
      }
      setDeleteTarget(null);
      await loadAllAdminData();
      if (onEquipmentMutated) onEquipmentMutated();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to delete camera' });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleBookingStatus(bookingId, status, deliveryStatus = null) {
    setBanner({ type: '', text: '' });
    try {
      await apiRequest(`/admin/bookings/${bookingId}/status`, {
        method: 'PATCH',
        body: { status, delivery_status: deliveryStatus },
      });
      setBanner({ type: 'success', text: `Booking updated to ${status}.` });
      await loadAllAdminData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to update booking status' });
    }
  }

  async function handleMarkPaid(booking) {
    setBanner({ type: '', text: '' });
    try {
      await apiRequest(`/admin/bookings/${booking.id}/payment`, {
        method: 'POST',
        body: {
          amount_paid: Number(booking.total_amount_due || 0),
          payment_method: booking.payment_method || 'GCash',
          payment_status: 'paid',
          notes: 'Marked paid in Admin Studio',
        },
      });
      setBanner({
        type: 'success',
        text: `Payment recorded for ${booking.booking_ref || `#${booking.id}`}.`,
      });
      await loadAllAdminData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to record payment' });
    }
  }

  async function handleRefundDeposit(booking) {
    setBanner({ type: '', text: '' });
    const refundAmt = Number(booking.deposit_amount || 0);
    try {
      await apiRequest(`/admin/bookings/${booking.id}/refund`, {
        method: 'POST',
        body: {
          refund_amount: refundAmt,
          refund_status: 'refunded',
        },
      });
      setBanner({
        type: 'success',
        text: `Deposit refund of ₱${refundAmt.toLocaleString()} recorded for ${
          booking.booking_ref || `#${booking.id}`
        }.`,
      });
      await loadAllAdminData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to refund deposit' });
    }
  }

  function openReturnInspector(booking) {
    if (inspectingId === booking.id) {
      setInspectingId(null);
      return;
    }
    setInspectingId(booking.id);
    setReturnForm({
      ...EMPTY_RETURN_FORM,
      deposit_refund_amount: Number(booking.deposit_amount || 0),
    });
  }

  async function handleReturnSubmit(e, bookingId) {
    e.preventDefault();
    setBanner({ type: '', text: '' });
    try {
      await apiRequest(`/admin/bookings/${bookingId}/return`, {
        method: 'POST',
        body: {
          ...returnForm,
          late_fee: Number(returnForm.late_fee || 0),
          additional_charges: Number(returnForm.additional_charges || 0),
          deposit_refund_amount: Number(returnForm.deposit_refund_amount || 0),
        },
      });
      setBanner({ type: 'success', text: 'Return inspection & deposit refund recorded.' });
      setInspectingId(null);
      await loadAllAdminData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to complete return' });
    }
  }

  const adminName = currentUser?.full_name || 'LENSORA Studio Admin';
  const adminEmail = currentUser?.email || 'admin@lensora.com';

  return (
    <div className="min-h-screen bg-[#FBF8F4] text-[#302C2A]">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-8">
        <aside
          aria-label="Admin Studio Navigation"
          className="w-full shrink-0 space-y-4 rounded-2xl border border-[#E8D9CD] bg-[#F7F3EE] p-3.5 lg:sticky lg:top-6 lg:w-[240px]"
        >
          <div className="border-b border-[#E8D9CD] px-2 pb-3">
            <p className="font-editorial text-lg font-semibold tracking-tight text-[#302C2A]">
              LENSORA.
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
              CAMERA STUDIO
            </p>
          </div>

          <nav className="flex flex-row gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {NAV_ITEMS.map((item) => {
              const isSelected = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={isSelected ? 'page' : undefined}
                  onClick={() => setActiveTab(item.key)}
                  className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-left text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A] ${
                    isSelected
                      ? 'bg-[#302C2A] font-semibold text-white'
                      : 'text-[#51443C] hover:bg-[#ECE6DF] hover:text-[#302C2A]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.key === 'messages' && unreadMessages > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        isSelected
                          ? 'bg-white text-[#302C2A]'
                          : 'bg-[#302C2A] text-white'
                      }`}
                    >
                      {unreadMessages}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="hidden rounded-xl border border-[#E8D9CD] bg-white p-3 lg:block">
            <p className="truncate text-xs font-semibold text-[#302C2A]">{adminName}</p>
            <p className="truncate text-[11px] text-[#8B7468]">{adminEmail}</p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 space-y-5">
          {banner.text && (
            <div
              role="status"
              className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-xs font-medium ${
                banner.type === 'error'
                  ? 'border-[#E5B8AF] bg-[#F9E4E1] text-[#8E3528]'
                  : 'border-[#C9DFCF] bg-[#E4F0E7] text-[#2B6239]'
              }`}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                onClick={() => setBanner({ type: '', text: '' })}
                className="text-xs font-semibold underline-offset-2 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {detailsModal.error && (
            <div
              role="alert"
              className="rounded-xl border border-[#E5B8AF] bg-[#F9E4E1] px-4 py-3 text-xs font-medium text-[#8E3528]"
            >
              {detailsModal.error}
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl border border-[#E8D9CD] bg-white p-10 text-center text-xs text-[#8B7468]">
              Loading studio workspace...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <AdminOverview
                  stats={overview?.stats}
                  equipment={equipment}
                  categoryBreakdown={overview?.charts?.category_breakdown || []}
                  lowAvailabilityGear={overview?.charts?.low_availability_gear || []}
                  bookings={bookings}
                  popularGear={overview?.charts?.popular_gear || []}
                  onNavigate={(tab) => setActiveTab(tab === 'rentals' ? 'bookings' : tab)}
                />
              )}

              {activeTab === 'equipment' && (
                <AdminEquipmentTab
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
                  onResetEditor={resetEditor}
                  onBeginEdit={beginEdit}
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
                  onRequestDelete={(item) => setDeleteTarget(item)}
                />
              )}

              {activeTab === 'bookings' && (
                <AdminBookingsTab
                  bookings={bookings}
                  inspectingId={inspectingId}
                  returnForm={returnForm}
                  setReturnForm={setReturnForm}
                  onStatusChange={handleBookingStatus}
                  onMarkPaid={handleMarkPaid}
                  onOpenReturnInspector={openReturnInspector}
                  onReturnSubmit={handleReturnSubmit}
                />
              )}

              {activeTab === 'inventory' && (
                <AdminInventoryTab
                  categories={CATEGORIES}
                  equipment={equipment}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  categoryFilter={categoryFilter}
                  setCategoryFilter={setCategoryFilter}
                  statusFilter={statusFilter}
                  setStatusFilter={setStatusFilter}
                  onManageInventory={() => setActiveTab('equipment')}
                  onSelectEquipment={(item) => beginEdit(item)}
                />
              )}

              {activeTab === 'returns' && (
                <AdminReturnsTab
                  bookings={bookings}
                  inspectingId={inspectingId}
                  returnForm={returnForm}
                  setReturnForm={setReturnForm}
                  onOpenReturnInspector={openReturnInspector}
                  onReturnSubmit={handleReturnSubmit}
                />
              )}

              {activeTab === 'payments' && (
                <AdminPaymentsTab
                  bookings={bookings}
                  onMarkPaid={handleMarkPaid}
                  onRefundDeposit={handleRefundDeposit}
                />
              )}

              {activeTab === 'messages' && (
                <AdminMessagesTab onUnreadChanged={setUnreadMessages} />
              )}

              {activeTab === 'customers' && <AdminCustomersTab customers={customers} />}

              {activeTab === 'logs' && <AdminLogsTab logs={logs} />}
            </>
          )}
        </main>
      </div>

      <EquipmentDetailModal
        isOpen={detailsModal.open}
        loading={detailsModal.loading}
        data={detailsModal.data}
        onClose={() =>
          setDetailsModal({ open: false, loading: false, data: null, error: '' })
        }
      />

      <ConfirmDeleteModal
        target={deleteTarget}
        onCancel={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDeleteEquipment}
      />
    </div>
  );
}