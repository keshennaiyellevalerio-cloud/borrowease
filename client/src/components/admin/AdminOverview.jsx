import { useMemo } from 'react';
import { resolveMediaUrl } from '../../services/api';

const CAMERA_CATEGORIES_SET = new Set([
  'Mirrorless Cameras',
  'DSLR Cameras',
  'Film Cameras',
  'Action Cameras',
]);

function formatShortDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getBookingBadgeStyle(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'pending') return 'bg-[#F8EFE4] text-[#9A6324]';
  if (s === 'approved' || s === 'preparing' || s === 'ready_for_pickup') {
    return 'bg-[#ECE6DF] text-[#4A3B32]';
  }
  if (s === 'active' || s === 'out_for_delivery') {
    return 'bg-[#E4EFE7] text-[#2B6239]';
  }
  if (s === 'completed') return 'bg-[#EAE6E1] text-[#302C2A]';
  return 'bg-[#F5E6E2] text-[#8E3B2E]';
}

export default function AdminOverview({
  stats,
  equipment = [],
  categoryBreakdown = [],
  lowAvailabilityGear = [],
  bookings = [],
  popularGear = [],
  onNavigate,
  onViewBooking,
}) {
  const cameraEquipment = useMemo(
    () =>
      equipment.filter((item) =>
        CAMERA_CATEGORIES_SET.has(String(item.category || '').trim())
      ),
    [equipment]
  );

  const visibleCategoryBreakdown = useMemo(() => {
    const filtered = categoryBreakdown.filter((cat) =>
      CAMERA_CATEGORIES_SET.has(String(cat.category || '').trim())
    );
    if (filtered.length > 0) return filtered;

    const grouped = new Map();
    for (const cat of CAMERA_CATEGORIES_SET) {
      grouped.set(cat, { category: cat, total_units: 0, available_units: 0 });
    }
    for (const item of cameraEquipment) {
      const key = String(item.category || '').trim();
      const current = grouped.get(key) || {
        category: key,
        total_units: 0,
        available_units: 0,
      };
      current.total_units += Number(item.total_quantity || 0);
      current.available_units += Number(item.available_quantity || 0);
      grouped.set(key, current);
    }
    return Array.from(grouped.values()).filter((c) => c.total_units > 0);
  }, [categoryBreakdown, cameraEquipment]);

  const equipmentThumbMap = useMemo(() => {
    const map = new Map();
    for (const eq of cameraEquipment) {
      map.set(String(eq.id), resolveMediaUrl(eq.image_url));
      if (eq.name) {
        map.set(String(eq.name).toLowerCase(), resolveMediaUrl(eq.image_url));
      }
    }
    return map;
  }, [cameraEquipment]);

  const bookingCounts = useMemo(() => {
    const derived = {
      total: bookings.length,
      pending: 0,
      approved: 0,
      active: 0,
      completed: 0,
      cancelled: 0,
    };

    for (const b of bookings) {
      const s = String(b.status || '').toLowerCase();
      if (s === 'pending') derived.pending += 1;
      else if (['approved', 'preparing', 'ready_for_pickup'].includes(s)) derived.approved += 1;
      else if (['active', 'overdue', 'out_for_delivery'].includes(s)) derived.active += 1;
      else if (s === 'completed') derived.completed += 1;
      else if (['cancelled', 'rejected'].includes(s)) derived.cancelled += 1;
    }

    const total = Number(stats?.total_bookings ?? derived.total) || derived.total;
    const pending = Number(stats?.pending_bookings || 0) || derived.pending;
    const approved = Number(stats?.approved_bookings || 0) || derived.approved;
    const active = Number(stats?.active_rentals || 0) || derived.active;
    const completed = Number(stats?.completed_rentals || 0) || derived.completed;
    const cancelled =
      Number(stats?.cancelled_bookings || 0) ||
      derived.cancelled ||
      Math.max(0, total - (pending + approved + active + completed));

    return {
      total: Math.max(total, pending + approved + active + completed + cancelled),
      pending,
      approved,
      active,
      completed,
      cancelled,
    };
  }, [stats, bookings]);

  const totalEquipmentItems = cameraEquipment.length;
  const totalEquipmentUnits = cameraEquipment.reduce(
    (sum, item) => sum + Number(item.total_quantity || 0),
    0
  );
  const totalRevenue =
    Number(
      stats?.total_revenue ??
        bookings.reduce((sum, b) => sum + Number(b.amount_paid || 0), 0)
    ) || 0;

  const statusSegments = [
    { label: 'Pending', count: bookingCounts.pending, dotClass: 'bg-[#C88A4B]' },
    { label: 'Approved', count: bookingCounts.approved, dotClass: 'bg-[#7A6254]' },
    { label: 'Active', count: bookingCounts.active, dotClass: 'bg-[#4E7C59]' },
    { label: 'Completed', count: bookingCounts.completed, dotClass: 'bg-[#302C2A]' },
    { label: 'Cancelled', count: bookingCounts.cancelled, dotClass: 'bg-[#B46555]' },
  ];

  const donutGradient = useMemo(() => {
    const sum = statusSegments.reduce((acc, seg) => acc + seg.count, 0);
    if (!sum) return 'conic-gradient(#E8D9CD 0% 100%)';

    const colors = ['#C88A4B', '#7A6254', '#4E7C59', '#302C2A', '#B46555'];
    let current = 0;
    const stops = [];

    statusSegments.forEach((seg, idx) => {
      if (seg.count <= 0) return;
      const start = (current / sum) * 100;
      current += seg.count;
      const end = (current / sum) * 100;
      stops.push(`${colors[idx]} ${start.toFixed(1)}% ${end.toFixed(1)}%`);
    });

    return `conic-gradient(${stops.join(', ')})`;
  }, [bookingCounts]);

  const lowStockList = useMemo(() => {
    const byId = new Map(cameraEquipment.map((item) => [String(item.id), item]));
    const byName = new Map(
      cameraEquipment
        .filter((item) => item.name)
        .map((item) => [String(item.name).trim().toLowerCase(), item])
    );

    const enrichItem = (item) => {
      const matched =
        byId.get(String(item.id)) ||
        byName.get(String(item.name || '').trim().toLowerCase());
      return {
        ...matched,
        ...item,
        image_url: item.image_url || matched?.image_url || '',
      };
    };

    const filteredApiLow = lowAvailabilityGear.filter((item) =>
      CAMERA_CATEGORIES_SET.has(String(item.category || '').trim())
    );
    if (filteredApiLow.length > 0) {
      return filteredApiLow.slice(0, 3).map(enrichItem);
    }

    return cameraEquipment
      .filter((item) => Number(item.available_quantity || 0) <= 2)
      .slice(0, 3);
  }, [lowAvailabilityGear, cameraEquipment]);

  const visiblePopularGear = useMemo(() => {
    const filteredApiPop = popularGear.filter((g) =>
      CAMERA_CATEGORIES_SET.has(String(g.category || '').trim())
    );
    if (filteredApiPop.length > 0) return filteredApiPop.slice(0, 4);
    return cameraEquipment.slice(0, 4).map((g) => ({
      ...g,
      rental_count: Number(g.rental_count || 0),
    }));
  }, [popularGear, cameraEquipment]);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-2xl border border-[#E8D9CD] bg-gradient-to-r from-[#FBF8F4] via-[#F3EAE0] to-[#E8D9CD]/80 p-6 sm:p-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
          LENSORA Studio Operations
        </p>
        <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A] sm:text-4xl">
          Good evening, Admin!
        </h1>
        <p className="mt-1 text-xs text-[#51443C] sm:text-sm">
          Here&apos;s what&apos;s happening with your camera rental business today.
        </p>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('equipment')}
          className="group rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 text-left transition hover:border-[#8B7468] hover:bg-white"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#8B7468]">Total Cameras</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F1E9E0] text-[#51443C]">
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M4 8h3l2-3h6l2 3h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
            </span>
          </div>
          <p className="mt-2 text-3xl font-semibold text-[#302C2A]">{totalEquipmentItems}</p>
          <p className="mt-1 text-[11px] text-[#51443C]">{totalEquipmentUnits} total units</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('rentals')}
          className="group rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 text-left transition hover:border-[#8B7468] hover:bg-white"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#8B7468]">Total Bookings</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F1E9E0] text-[#51443C]">
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <rect x="3" y="5" width="18" height="16" rx="2" />
                <path d="M16 3v4M8 3v4M3 10h18" />
              </svg>
            </span>
          </div>
          <p className="mt-2 text-3xl font-semibold text-[#302C2A]">{bookingCounts.total}</p>
          <p className="mt-1 text-[11px] text-[#51443C]">
            {bookingCounts.pending} pending review
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="group rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 text-left transition hover:border-[#8B7468] hover:bg-white"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#8B7468]">Total Revenue</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F1E9E0] text-[#51443C]">
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <rect x="2" y="6" width="20" height="12" rx="2" />
                <circle cx="12" cy="12" r="2.5" />
              </svg>
            </span>
          </div>
          <p className="mt-2 text-3xl font-semibold text-[#302C2A]">
            ₱{totalRevenue.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-[#51443C]">Collected payments</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('rentals')}
          className="group rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 text-left transition hover:border-[#8B7468] hover:bg-white"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#8B7468]">Active Rentals</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F1E9E0] text-[#51443C]">
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
                <circle cx="7" cy="7" r="1.5" />
              </svg>
            </span>
          </div>
          <p className="mt-2 text-3xl font-semibold text-[#302C2A]">{bookingCounts.active}</p>
          <p className="mt-1 text-[11px] text-[#51443C]">
            {Number(stats?.rented_units || 0)} units currently out
          </p>
        </button>
      </div>

      {/* Middle Row: Category Breakdown, Booking Status Donut, Low Stock Alert */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg
                className="h-4 w-4 text-[#8B7468]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M3 3v18h18" />
                <path d="M7 14l4-4 3 3 5-6" />
              </svg>
              <h3 className="font-editorial text-xl font-semibold text-[#302C2A]">
                Inventory by Category
              </h3>
            </div>
            <span className="text-[11px] uppercase tracking-wider text-[#8B7468]">Units</span>
          </div>

          <div className="mt-4 space-y-3">
            {visibleCategoryBreakdown.map((cat) => {
              const maxUnits = Math.max(
                1,
                ...visibleCategoryBreakdown.map((c) => Number(c.total_units || 0))
              );
              const pct = Math.round((Number(cat.total_units || 0) / maxUnits) * 100);
              return (
                <div key={cat.category} className="text-xs">
                  <div className="flex justify-between text-[#51443C]">
                    <span className="font-medium text-[#302C2A]">{cat.category}</span>
                    <span>
                      {cat.available_units}/{cat.total_units} avail
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#ECE2D7]">
                    <div
                      className="h-full rounded-full bg-[#302C2A]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 lg:col-span-4">
          <div className="flex items-center gap-2">
            <svg
              className="h-4 w-4 text-[#8B7468]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <rect x="4" y="4" width="16" height="16" rx="2" />
              <path d="M8 9h8M8 13h6" />
            </svg>
            <h3 className="font-editorial text-xl font-semibold text-[#302C2A]">
              Booking Status
            </h3>
          </div>

          <div className="mt-5 flex items-center gap-5">
            <div
              className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full"
              style={{ background: donutGradient }}
            >
              <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full bg-[#FBF8F4]">
                <span className="text-lg font-semibold leading-tight text-[#302C2A]">
                  {bookingCounts.total}
                </span>
                <span className="text-[10px] text-[#8B7468]">Total</span>
              </div>
            </div>

            <div className="flex-1 space-y-1.5 text-xs">
              {statusSegments.map((seg) => (
                <div key={seg.label} className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-[#51443C]">
                    <span className={`h-2 w-2 rounded-full ${seg.dotClass}`} />
                    {seg.label}
                  </span>
                  <strong className="font-semibold text-[#302C2A]">{seg.count}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <svg
                className="h-4 w-4 text-[#B46555]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M12 9v4m0 4h.01" />
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
              </svg>
              <h3 className="font-editorial text-lg font-semibold text-[#302C2A]">
                Low Stock Alert
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-[11px] font-medium text-[#8B7468] hover:text-[#302C2A]"
            >
              View All →
            </button>
          </div>

          <div className="mt-4 space-y-2.5">
            {lowStockList.length === 0 ? (
              <p className="text-xs text-[#8B7468]">All camera stock levels healthy.</p>
            ) : (
              lowStockList.map((item) => {
                const thumb = resolveMediaUrl(item.image_url);
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-2.5 rounded-xl border border-[#E8D9CD] bg-white p-2 text-xs"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={item.name}
                        className="h-9 w-9 shrink-0 rounded-lg border border-[#E8D9CD] object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F1E9E0] text-[10px] font-semibold text-[#51443C]">
                        CAM
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-[#302C2A]">{item.name}</p>
                      <p className="text-[11px] text-[#B46555]">
                        Only {item.available_quantity}/{item.total_quantity} left
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Minimal Recent Bookings & Popular Cameras */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg
                className="h-4 w-4 text-[#8B7468]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <rect x="4" y="4" width="16" height="16" rx="2" />
                <path d="M8 9h8M8 13h8" />
              </svg>
              <h3 className="font-editorial text-xl font-semibold text-[#302C2A]">
                Recent Bookings
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('rentals')}
              className="text-[11px] font-medium text-[#8B7468] hover:text-[#302C2A]"
            >
              View All →
            </button>
          </div>

          <div className="mt-4 divide-y divide-[#E8D9CD] text-xs">
            {bookings.slice(0, 4).map((b) => {
              const cameraName = b.equipment_name || 'Camera';
              const thumb =
                resolveMediaUrl(b.equipment_image) ||
                equipmentThumbMap.get(String(b.equipment_id)) ||
                equipmentThumbMap.get(String(cameraName).toLowerCase());

              return (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="shrink-0 font-medium text-[#8B7468]">
                      {b.booking_ref || `#BK-${b.id}`}
                    </span>
                    {thumb && (
                      <img
                        src={thumb}
                        alt={cameraName}
                        className="h-7 w-7 shrink-0 rounded-md border border-[#E8D9CD] object-cover"
                      />
                    )}
                    <span className="truncate font-medium text-[#302C2A]">{cameraName}</span>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${getBookingBadgeStyle(
                        b.status
                      )}`}
                    >
                      {String(b.status || '').replaceAll('_', ' ')}
                    </span>
                    <span className="hidden text-[11px] text-[#8B7468] sm:inline">
                      {formatShortDate(b.start_date || b.created_at)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onViewBooking ? onViewBooking(b) : onNavigate('rentals')
                      }
                      className="rounded-lg border border-[#E8D9CD] bg-white px-2.5 py-1 text-[11px] font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
                    >
                      View
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg
                className="h-4 w-4 text-[#8B7468]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
              <h3 className="font-editorial text-xl font-semibold text-[#302C2A]">
                Popular Cameras
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('equipment')}
              className="text-[11px] font-medium text-[#8B7468] hover:text-[#302C2A]"
            >
              View All →
            </button>
          </div>

          <div className="mt-4 space-y-2.5 text-xs">
            {visiblePopularGear.map((g, idx) => {
              const cameraLabel = `${g.brand ? `${g.brand} ` : ''}${g.name}`;
              const thumb =
                resolveMediaUrl(g.image_url) ||
                equipmentThumbMap.get(String(g.id)) ||
                equipmentThumbMap.get(String(g.name || '').toLowerCase());

              return (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#E8D9CD] bg-white px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F1E9E0] text-[10px] font-semibold text-[#51443C]">
                      {idx + 1}
                    </span>
                    {thumb && (
                      <img
                        src={thumb}
                        alt={cameraLabel}
                        className="h-7 w-7 shrink-0 rounded-md border border-[#E8D9CD] object-cover"
                      />
                    )}
                    <span className="truncate font-semibold text-[#302C2A]">{cameraLabel}</span>
                  </div>
                  <span className="shrink-0 text-[#51443C]">{g.rental_count} rentals</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}