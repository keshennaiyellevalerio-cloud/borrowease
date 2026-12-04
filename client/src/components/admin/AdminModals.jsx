import { useEffect } from 'react';
import { resolveMediaUrl } from '../../services/api';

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

export function EquipmentDetailModal({
  isOpen,
  loading,
  data,
  onClose,
}) {
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !data?.equipment) return null;

  const eq = data.equipment;
  const imgSrc = resolveMediaUrl(eq.image_url);
  const rentedCount = Math.max(
    0,
    Number(eq.total_quantity || 0) - Number(eq.available_quantity || 0)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="equipment-detail-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#302C2A]/60 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-6 text-[#302C2A] shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#E8D9CD] pb-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
              {eq.item_code || `GEAR-${eq.id}`} · {eq.category}
            </p>
            <h3
              id="equipment-detail-modal-title"
              className="font-editorial text-2xl font-semibold"
            >
              {eq.brand ? `${eq.brand} ` : ''}
              {eq.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#302C2A] transition hover:bg-[#F1E9E0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A]"
          >
            Close
          </button>
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-[#8B7468]">
            Loading equipment details...
          </p>
        ) : (
          <div className="mt-5 space-y-6 text-xs">
            <div className="grid gap-4 rounded-xl border border-[#E8D9CD] bg-white p-4 sm:grid-cols-2">
              {imgSrc && (
                <img
                  src={imgSrc}
                  alt={eq.name}
                  className="h-44 w-full rounded-lg object-cover"
                />
              )}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                  Pricing, Stock &amp; Specifications
                </p>
                <p>
                  <strong>Daily Rate:</strong> ₱{Number(eq.daily_rate || 0).toLocaleString()} ·{' '}
                  <strong>Security Deposit:</strong> ₱
                  {Number(eq.security_deposit || 0).toLocaleString()}
                </p>
                <p>
                  <strong>Quantities:</strong> Total {eq.total_quantity} · Available{' '}
                  {eq.available_quantity} · Rented {rentedCount}
                </p>
                <p>
                  <strong>Condition &amp; Status:</strong> {eq.equipment_condition} · {eq.status}
                </p>
                {eq.sensor_info && (
                  <p>
                    <strong>Sensor:</strong> {eq.sensor_info}
                  </p>
                )}
                {eq.resolution && (
                  <p>
                    <strong>Resolution:</strong> {eq.resolution}
                  </p>
                )}
                {eq.lens_compatibility && (
                  <p>
                    <strong>Mount / Lens Compatibility:</strong> {eq.lens_compatibility}
                  </p>
                )}
                {eq.included_accessories && (
                  <p>
                    <strong>Included Accessories:</strong> {eq.included_accessories}
                  </p>
                )}
                {eq.description && <p className="pt-1 text-[#51443C]">{eq.description}</p>}
              </div>
            </div>

            <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
              <h4 className="font-editorial text-lg font-semibold">Customer Booking History</h4>
              {(data.booking_history || []).length === 0 ? (
                <p className="mt-2 text-[#8B7468]">No bookings recorded for this item.</p>
              ) : (
                <div className="mt-2 divide-y divide-[#E8D9CD]">
                  {data.booking_history.map((bh) => (
                    <div key={bh.id} className="flex flex-wrap justify-between gap-2 py-2">
                      <div>
                        <strong>{bh.booking_ref}</strong> · {bh.customer_name} (×{bh.quantity})
                        <div className="text-[11px] text-[#8B7468]">
                          {formatDateTime(bh.start_date)} → {formatDateTime(bh.end_date)}
                        </div>
                      </div>
                      <span className="rounded bg-[#F7F3EE] px-2.5 py-1 text-[11px] capitalize">
                        {String(bh.status || '').replaceAll('_', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
              <h4 className="font-editorial text-lg font-semibold">
                Maintenance &amp; Return History
              </h4>
              {(data.maintenance_history || []).length === 0 ? (
                <p className="mt-2 text-[#8B7468]">No return or maintenance records yet.</p>
              ) : (
                <div className="mt-2 divide-y divide-[#E8D9CD]">
                  {data.maintenance_history.map((mh) => (
                    <div key={mh.id} className="py-2">
                      <div className="flex justify-between">
                        <strong>
                          Condition: {mh.return_condition}
                          {mh.booking_ref ? ` (${mh.booking_ref})` : ''}
                        </strong>
                        <span className="text-[11px] text-[#8B7468]">
                          {formatDateTime(mh.created_at)}
                        </span>
                      </div>
                      {mh.inspection_notes && (
                        <p className="text-[#51443C]">{mh.inspection_notes}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#E8D9CD] bg-white p-4">
              <h4 className="font-editorial text-lg font-semibold">
                Customer Ratings &amp; Reviews
              </h4>
              {(data.reviews || []).length === 0 ? (
                <p className="mt-2 text-[#8B7468]">No reviews submitted yet.</p>
              ) : (
                <div className="mt-2 divide-y divide-[#E8D9CD]">
                  {data.reviews.map((rev) => (
                    <div key={rev.id} className="py-2">
                      <div className="flex justify-between">
                        <strong>
                          {rev.reviewer_name || 'Customer'} · ★ {rev.rating}/5
                        </strong>
                        <span className="text-[11px] text-[#8B7468]">
                          {formatDateTime(rev.created_at)}
                        </span>
                      </div>
                      {rev.comment && <p className="mt-0.5 text-[#51443C]">{rev.comment}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDeleteModal({ target, onCancel, onConfirm }) {
  useEffect(() => {
    if (!target) return;
    function handleKeyDown(e) {
      if (e.key === 'Escape') onCancel?.();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [target, onCancel]);

  if (!target) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel?.();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#302C2A]/60 p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E8D9CD] bg-white p-6 text-[#302C2A] shadow-xl">
        <h3 id="confirm-delete-modal-title" className="font-editorial text-2xl font-semibold">
          Delete Equipment?
        </h3>
        <p className="mt-2 text-xs text-[#51443C]">
          Are you sure you want to permanently remove <strong>{target.name}</strong> (
          {target.item_code || `#${target.id}`}) from the inventory?
        </p>
        <div className="mt-5 flex justify-end gap-2 text-xs">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#E8D9CD] px-4 py-2 font-medium text-[#302C2A] transition hover:bg-[#FBF8F4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-[#302C2A] px-4 py-2 font-semibold text-white transition hover:bg-[#51443C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A]"
          >
            Confirm Delete
          </button>
        </div>
      </div>
    </div>
  );
}