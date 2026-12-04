export default function AdminInventoryTab({
  categories,
  statuses,
  equipment,
  searchQuery,
  setSearchQuery,
  categoryFilter,
  setCategoryFilter,
  statusFilter,
  setStatusFilter,
  onManageInventory,
  onSelectEquipment,
}) {
  const filtered = equipment.filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      String(item.name || '').toLowerCase().includes(q) ||
      String(item.brand || '').toLowerCase().includes(q) ||
      String(item.item_code || '').toLowerCase().includes(q) ||
      String(item.serial_number || item.serial_no || '').toLowerCase().includes(q);

    const matchesCategory = categoryFilter === 'All' || item.category === categoryFilter;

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
    } else if (statusFilter === 'Rented' || statusFilter === 'Fully Rented') {
      matchesStatus = isRented;
    } else if (statusFilter === 'Maintenance') {
      matchesStatus = isMaintenance;
    } else if (statusFilter === 'Inactive') {
      matchesStatus = isInactive;
    }

    return matchesQuery && matchesCategory && matchesStatus;
  });

  function getStatusMeta(item) {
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
      return { label: 'Inactive', className: 'bg-[#F1E9E0] text-[#51443C]' };
    }
    if (isMaintenance) {
      return { label: 'Maintenance', className: 'bg-[#F7E6D5] text-[#8B5A2B]' };
    }
    if (isRented) {
      return { label: 'Rented', className: 'bg-[#F9E6D2] text-[#A85A1B]' };
    }
    return { label: 'Available', className: 'bg-[#E3F1E6] text-[#2F6B3E]' };
  }

  return (
    <div className="mt-6">
      {/* Header + Manage Inventory button */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-editorial text-3xl font-semibold text-[#302C2A]">
            Inventory Management
          </h2>
          <p className="mt-0.5 text-xs text-[#8B7468]">Admin Studio &gt; Inventory</p>
        </div>

        <button
          type="button"
          onClick={onManageInventory}
          className="rounded-xl bg-[#302C2A] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-[#51443C]"
        >
          Manage Inventory
        </button>
      </div>

      {/* Filter Bar */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[230px] flex-1 max-w-xs">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by model, code, or serial..."
            className="w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#8B7468] focus:border-[#302C2A] focus:outline-none"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
        >
          <option value="All">All Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
        >
          <option value="All">All Status</option>
          <option value="Available">Available</option>
          <option value="Rented">Rented</option>
          <option value="Maintenance">Maintenance</option>
          {statuses
            .filter((s) => !['Available', 'Fully Rented', 'Maintenance'].includes(s))
            .map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
        </select>
      </div>

      {/* Inventory Table */}
      <div className="mt-5 overflow-x-auto rounded-2xl border border-[#E8D9CD] bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E8D9CD] bg-[#FBF8F4] text-[11px] font-semibold text-[#8B7468]">
              <th className="px-4 py-3.5">Item Code</th>
              <th className="px-4 py-3.5">Equipment</th>
              <th className="px-4 py-3.5">Serial No.</th>
              <th className="px-4 py-3.5 text-center">Total Qty</th>
              <th className="px-4 py-3.5 text-center">Available</th>
              <th className="px-4 py-3.5 text-center">Rented</th>
              <th className="px-4 py-3.5">Condition</th>
              <th className="px-4 py-3.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8D9CD]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[#8B7468]">
                  No inventory records match your current filter.
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const total = Number(item.total_quantity || 0);
                const avail = Number(item.available_quantity || 0);
                const rented = Math.max(0, total - avail);
                const badge = getStatusMeta(item);
                const code = item.item_code
                  ? item.item_code.startsWith('#')
                    ? item.item_code
                    : `#${item.item_code}`
                  : `#EQ-${String(item.id).padStart(3, '0')}`;
                const serial = item.serial_number || item.serial_no || '—';

                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectEquipment(item)}
                    className="cursor-pointer transition hover:bg-[#FBF8F4]"
                  >
                    <td className="px-4 py-4 font-medium text-[#51443C]">{code}</td>
                    <td className="px-4 py-4 font-semibold text-[#302C2A]">
                      {item.brand ? `${item.brand} ` : ''}
                      {item.name}
                    </td>
                    <td className="px-4 py-4 text-[#51443C]">{serial}</td>
                    <td className="px-4 py-4 text-center font-medium text-[#302C2A]">{total}</td>
                    <td className="px-4 py-4 text-center">
                      <span className="inline-block min-w-[28px] rounded-md border border-[#E8D9CD] bg-[#FBF8F4] px-2 py-0.5 font-semibold text-[#302C2A]">
                        {avail}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-center">
                      <span
                        className={`inline-block min-w-[28px] rounded-md px-2 py-0.5 font-medium ${
                          rented > 0
                            ? 'border border-[#E8D9CD] bg-[#FBF8F4] font-semibold text-[#302C2A]'
                            : 'text-[#8B7468]'
                        }`}
                      >
                        {rented}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-[#51443C]">
                      {item.equipment_condition || 'Excellent'}
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-block rounded-full px-3 py-1 text-[11px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}