import { useMemo } from 'react';

function getStatusPill(item) {
  const total = Number(item.total_quantity || 0);
  const avail = Number(item.available_quantity || 0);
  const isInactive = item.status === 'Inactive' || Number(item.is_active) === 0;
  const isMaintenance =
    item.status === 'Maintenance' ||
    item.status === 'Under Maintenance' ||
    item.equipment_condition === 'Under Maintenance';
  const isRented =
    !isInactive &&
    !isMaintenance &&
    (item.status === 'Rented' ||
      item.status === 'Reserved' ||
      item.status === 'Fully Rented' ||
      (total > 0 && avail <= 0));

  if (isInactive) {
    return { label: 'Inactive', cls: 'bg-[#ECE6DF] text-[#51443C]' };
  }
  if (isMaintenance) {
    return { label: 'Maintenance', cls: 'bg-[#F9ECDC] text-[#9A6324]' };
  }
  if (isRented) {
    return { label: 'Rented', cls: 'bg-[#F9ECDC] text-[#B86A1B]' };
  }
  return { label: 'Available', cls: 'bg-[#E4F0E7] text-[#2B6239]' };
}

export default function AdminInventoryTab({
  categories = [],
  equipment = [],
  searchQuery = '',
  setSearchQuery,
  categoryFilter = 'All',
  setCategoryFilter,
  statusFilter = 'All',
  setStatusFilter,
  onManageInventory,
  onSelectEquipment,
}) {
  const safeEquipment = useMemo(
    () => (Array.isArray(equipment) ? equipment : []),
    [equipment]
  );

  const filteredRows = useMemo(() => {
    const q = String(searchQuery || '').trim().toLowerCase();

    return safeEquipment.filter((item) => {
      const matchesQuery =
        !q ||
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.brand || '').toLowerCase().includes(q) ||
        String(item.item_code || '').toLowerCase().includes(q);

      const matchesCat = categoryFilter === 'All' || item.category === categoryFilter;

      const total = Number(item.total_quantity || 0);
      const avail = Number(item.available_quantity || 0);
      const isInactive = item.status === 'Inactive' || Number(item.is_active) === 0;
      const isMaintenance =
        item.status === 'Maintenance' ||
        item.status === 'Under Maintenance' ||
        item.equipment_condition === 'Under Maintenance';
      const isRented =
        !isInactive &&
        !isMaintenance &&
        (item.status === 'Rented' ||
          item.status === 'Reserved' ||
          item.status === 'Fully Rented' ||
          (total > 0 && avail <= 0));

      let matchesStatus = true;
      if (statusFilter === 'Available') {
        matchesStatus = !isInactive && !isMaintenance && !isRented && avail > 0;
      } else if (statusFilter === 'Fully Rented') {
        matchesStatus = isRented;
      } else if (statusFilter === 'Maintenance') {
        matchesStatus = isMaintenance;
      } else if (statusFilter === 'Inactive') {
        matchesStatus = isInactive;
      }

      return matchesQuery && matchesCat && matchesStatus;
    });
  }, [safeEquipment, searchQuery, categoryFilter, statusFilter]);

  function handleNavigateToUpdate(item) {
    if (typeof onSelectEquipment === 'function') {
      onSelectEquipment(item);
    }
  }

  return (
    <section aria-label="Inventory Management" className="space-y-5 pb-10">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-editorial text-3xl font-semibold tracking-tight text-[#302C2A] sm:text-4xl">
            Inventory Management
          </h2>
          <p className="mt-1 text-xs text-[#8B7468]">
            Admin Studio &gt; <span className="font-medium text-[#51443C]">Inventory</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => onManageInventory?.()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#302C2A] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#51443C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#302C2A] focus-visible:ring-offset-2"
        >
          <svg
            aria-hidden="true"
            className="h-3.5 w-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
            <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
          </svg>
          <span>Manage Inventory</span>
        </button>
      </header>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <label htmlFor="inventory-search" className="sr-only">
            Search by model or item code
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
            id="inventory-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery?.(e.target.value)}
            placeholder="Search by model or code..."
            className="w-full rounded-xl border border-[#E8D9CD] bg-white py-2 pl-9 pr-3.5 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="inventory-category-filter" className="sr-only">
            Filter by category
          </label>
          <select
            id="inventory-category-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter?.(e.target.value)}
            className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
          >
            <option value="All">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="inventory-status-filter" className="sr-only">
            Filter by status
          </label>
          <select
            id="inventory-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter?.(e.target.value)}
            className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
          >
            <option value="All">All Status</option>
            <option value="Available">Available</option>
            <option value="Fully Rented">Rented</option>
            <option value="Maintenance">Maintenance</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <p className="ml-auto text-[11px] text-[#8B7468]">
          Tap any row to open update
        </p>
      </div>

      {/* Inventory Table (No Serial No. Column) */}
      <div className="overflow-x-auto rounded-2xl border border-[#E8D9CD] bg-white">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#EFE6DC] text-[11px] font-medium text-[#8B7468]">
              <th scope="col" className="px-5 py-3.5">Item Code</th>
              <th scope="col" className="px-5 py-3.5">Equipment</th>
              <th scope="col" className="px-5 py-3.5 text-center">Total Qty</th>
              <th scope="col" className="px-5 py-3.5 text-center">Available</th>
              <th scope="col" className="px-5 py-3.5 text-center">Rented</th>
              <th scope="col" className="px-5 py-3.5">Condition</th>
              <th scope="col" className="px-5 py-3.5">Status</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F4ECE3]">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-xs text-[#8B7468]">
                  No cameras match your current filter.
                </td>
              </tr>
            ) : (
              filteredRows.map((item) => {
                const total = Math.max(0, Number(item.total_quantity || 0));
                const avail = Math.max(0, Number(item.available_quantity || 0));
                const rented = Math.max(0, total - avail);
                const statusPill = getStatusPill(item);
                const code = item.item_code ? `#${item.item_code}` : `#EQ-${item.id}`;
                const modelLabel = item.brand
                  ? `${item.brand} ${item.name || ''}`.trim()
                  : item.name || 'Camera';

                return (
                  <tr
                    key={item.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`Update ${modelLabel} (${code})`}
                    onClick={() => handleNavigateToUpdate(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleNavigateToUpdate(item);
                      }
                    }}
                    className="cursor-pointer transition hover:bg-[#FBF8F4] focus:bg-[#FBF8F4] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#302C2A]"
                  >
                    <td className="px-5 py-4 font-medium text-[#51443C]">{code}</td>
                    <td className="px-5 py-4 font-medium text-[#302C2A]">{modelLabel}</td>
                    <td className="px-5 py-4 text-center text-[#51443C]">{total}</td>
                    <td className="px-5 py-4 text-center">
                      <span className="inline-flex min-w-7 items-center justify-center rounded-md border border-[#E8D9CD] bg-[#FBF8F4] px-2 py-0.5 font-semibold text-[#302C2A]">
                        {avail}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-center text-[#51443C]">{rented}</td>
                    <td className="px-5 py-4 text-[#51443C]">
                      {item.equipment_condition || 'Excellent'}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold ${statusPill.cls}`}
                      >
                        {statusPill.label}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}