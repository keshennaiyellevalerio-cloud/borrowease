import { resolveMediaUrl } from '../../services/api';

export default function AdminEquipmentTab({
  section,
  categories,
  conditions,
  statuses,
  equipment,
  paginatedEquipment,
  filteredCount,
  safePage,
  totalPages,
  searchQuery,
  setSearchQuery,
  categoryFilter,
  setCategoryFilter,
  statusFilter,
  setStatusFilter,
  sortBy,
  setSortBy,
  setCurrentPage,
  gearForm,
  setGearForm,
  editingId,
  selectedFile,
  localPreviewUrl,
  uploadError,
  uploadingImage,
  shotForm,
  setShotForm,
  onResetEditor,
  onBeginEdit,
  onFileInputChange,
  onRemoveImage,
  onGearSave,
  onShotAdd,
  onOpenDetails,
  onRequestDelete,
}) {
  const activeFormPreview = localPreviewUrl || resolveMediaUrl(gearForm.image_url);

  return (
    <div className="mt-6">
      <div className="mb-6">
        <h2 className="font-editorial text-3xl font-semibold">
          {section === 'inventory' ? 'Inventory Management' : 'Equipment Management'}
        </h2>
        <p className="text-xs text-[#8B7468]">
          Admin Studio · {section === 'inventory' ? 'Inventory' : 'Equipment'}
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <form
          onSubmit={onGearSave}
          className="space-y-4 rounded-2xl border border-[#E8D9CD] bg-white p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
              {editingId ? 'Edit Equipment' : 'Add Equipment'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={onResetEditor}
                className="text-xs text-[#8B7468] underline"
              >
                New Item
              </button>
            )}
          </div>

          <div className="border-t border-[#E8D9CD] pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
              Basic Information
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium">Item Code (auto if blank)</label>
                <input
                  type="text"
                  placeholder="e.g. SNY-A7IV-101"
                  value={gearForm.item_code}
                  onChange={(e) => setGearForm({ ...gearForm, item_code: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Equipment Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Sony A7 IV"
                  value={gearForm.name}
                  onChange={(e) => setGearForm({ ...gearForm, name: e.target.value })}
                  required
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium">Brand *</label>
                <input
                  type="text"
                  placeholder="Sony, Canon, Fujifilm..."
                  value={gearForm.brand}
                  onChange={(e) => setGearForm({ ...gearForm, brand: e.target.value })}
                  required
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Category *</label>
                <select
                  value={gearForm.category}
                  onChange={(e) => setGearForm({ ...gearForm, category: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-medium">Description</label>
              <textarea
                rows={2}
                placeholder="Editorial overview, mount, key highlights..."
                value={gearForm.description}
                onChange={(e) => setGearForm({ ...gearForm, description: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="border-t border-[#E8D9CD] pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
              Pricing
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium">Daily Rental Rate (₱) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 2200"
                  value={gearForm.daily_rate}
                  onChange={(e) => setGearForm({ ...gearForm, daily_rate: e.target.value })}
                  required
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Security Deposit (₱) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 2000"
                  value={gearForm.security_deposit}
                  onChange={(e) =>
                    setGearForm({ ...gearForm, security_deposit: e.target.value })
                  }
                  required
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-medium">
                Late Return Fee Policy / Rate Note
              </label>
              <input
                type="text"
                placeholder="e.g. ₱500/hr grace period after 2 hrs"
                value={gearForm.late_fee_note}
                onChange={(e) => setGearForm({ ...gearForm, late_fee_note: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="border-t border-[#E8D9CD] pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
              Inventory &amp; Availability
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium">Total Stock Quantity *</label>
                <input
                  type="number"
                  min="1"
                  value={gearForm.total_quantity}
                  onChange={(e) =>
                    setGearForm({ ...gearForm, total_quantity: e.target.value })
                  }
                  required
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Available Quantity *</label>
                <input
                  type="number"
                  min="0"
                  value={gearForm.available_quantity}
                  onChange={(e) =>
                    setGearForm({ ...gearForm, available_quantity: e.target.value })
                  }
                  required
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium">Condition</label>
                <select
                  value={gearForm.equipment_condition}
                  onChange={(e) =>
                    setGearForm({ ...gearForm, equipment_condition: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                >
                  {conditions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">Status</label>
                <select
                  value={gearForm.status}
                  onChange={(e) => setGearForm({ ...gearForm, status: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
                >
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="border-t border-[#E8D9CD] pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
              Technical Specifications
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium">Sensor Type / Format</label>
                <input
                  type="text"
                  placeholder="Full-Frame Exmor R CMOS"
                  value={gearForm.sensor_info}
                  onChange={(e) => setGearForm({ ...gearForm, sensor_info: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Resolution / Megapixels</label>
                <input
                  type="text"
                  placeholder="33MP / 4K 60p"
                  value={gearForm.resolution}
                  onChange={(e) => setGearForm({ ...gearForm, resolution: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-medium">Lens Mount / Compatibility</label>
              <input
                type="text"
                placeholder="Sony E-mount lenses"
                value={gearForm.lens_compatibility}
                onChange={(e) =>
                  setGearForm({ ...gearForm, lens_compatibility: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
              />
            </div>
            <div className="mt-3">
              <label className="block text-xs font-medium">
                Included Accessories (comma separated)
              </label>
              <input
                type="text"
                placeholder="2x NP-FZ100 Batteries, Dual Charger, Strap, 64GB SD Card"
                value={gearForm.included_accessories}
                onChange={(e) =>
                  setGearForm({ ...gearForm, included_accessories: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="border-t border-[#E8D9CD] pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
              Equipment Image
            </p>
            <div className="mt-2 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer rounded-lg border border-[#E8D9CD] bg-[#F7F3EE] px-3 py-2 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]">
                  {selectedFile ? 'Change Image File' : 'Upload Local Image'}
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                    onChange={onFileInputChange}
                    className="hidden"
                  />
                </label>
                {(selectedFile || gearForm.image_url) && (
                  <button
                    type="button"
                    onClick={onRemoveImage}
                    className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs text-[#51443C] hover:bg-[#F7F3EE]"
                  >
                    Remove Image
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#8B7468]">
                Accepted formats: PNG, JPG, JPEG · Max size: 5 MB. Or paste a direct image URL
                below:
              </p>
              <input
                type="text"
                placeholder="https://... or /uploads/equipment/..."
                value={gearForm.image_url}
                onChange={(e) => setGearForm({ ...gearForm, image_url: e.target.value })}
                className="w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
              />

              {uploadError && (
                <p className="rounded-lg bg-[#D7B8AE]/60 px-3 py-2 text-xs font-medium text-[#302C2A]">
                  {uploadError}
                </p>
              )}

              {selectedFile && (
                <p className="text-[11px] text-[#51443C]">
                  Selected file: <strong>{selectedFile.name}</strong> (
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                </p>
              )}

              {activeFormPreview && (
                <div className="overflow-hidden rounded-lg border border-[#E8D9CD] bg-[#F7F3EE] p-2">
                  <img
                    src={activeFormPreview}
                    alt="Equipment preview"
                    className="h-36 w-full rounded object-cover"
                  />
                </div>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={uploadingImage}
            className="w-full rounded-lg bg-[#302C2A] py-2.5 text-xs font-semibold text-white hover:bg-[#51443C] disabled:opacity-60"
          >
            {uploadingImage
              ? 'Uploading Image...'
              : editingId
              ? 'Save Equipment Changes'
              : 'Add Equipment to Catalog'}
          </button>

          <div className="mt-6 border-t border-[#E8D9CD] pt-5">
            <h4 className="font-editorial text-lg font-semibold">Add Sample Shot</h4>
            <div className="mt-3 space-y-2.5">
              <select
                value={shotForm.equipment_id}
                onChange={(e) => setShotForm({ ...shotForm, equipment_id: e.target.value })}
                className="w-full rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
              >
                {equipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Sample shot image URL"
                value={shotForm.image_url}
                onChange={(e) => setShotForm({ ...shotForm, image_url: e.target.value })}
                className="w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Caption (e.g. Shot on Sony A7IV, 50mm f/1.4)"
                value={shotForm.caption}
                onChange={(e) => setShotForm({ ...shotForm, caption: e.target.value })}
                className="w-full rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={onShotAdd}
                className="w-full rounded-lg bg-[#51443C] py-2 text-xs font-semibold text-white hover:bg-[#302C2A]"
              >
                Add Sample Shot
              </button>
            </div>
          </div>
        </form>

        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-[#E8D9CD] bg-white p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, brand, or item code..."
                className="rounded-lg border border-[#E8D9CD] px-3 py-2 text-xs"
              />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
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
                className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
              >
                <option value="All">All Availability Statuses</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-2 text-xs"
              >
                <option value="name_asc">Sort: Name (A–Z)</option>
                <option value="price_asc">Sort: Price (Low to High)</option>
                <option value="price_desc">Sort: Price (High to Low)</option>
                <option value="avail_desc">Sort: Availability (High to Low)</option>
                <option value="avail_asc">Sort: Availability (Low to High)</option>
              </select>
            </div>
          </div>

          {paginatedEquipment.length === 0 ? (
            <div className="rounded-2xl border border-[#E8D9CD] bg-white p-8 text-center text-xs text-[#8B7468]">
              No equipment matches your current search or filter criteria.
            </div>
          ) : (
            paginatedEquipment.map((item) => {
              const total = Number(item.total_quantity || 0);
              const avail = Number(item.available_quantity || 0);
              const rented = Math.max(0, total - avail);
              const thumbSrc = resolveMediaUrl(item.image_url);
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E8D9CD] bg-white p-4"
                >
                  <div className="flex items-center gap-3.5">
                    {thumbSrc && (
                      <img
                        src={thumbSrc}
                        alt={item.name}
                        className="h-16 w-20 rounded-lg border border-[#E8D9CD] object-cover"
                      />
                    )}
                    <div>
                      <span className="text-[11px] font-semibold uppercase text-[#8B7468]">
                        {item.item_code ? `${item.item_code} · ` : ''}
                        {item.brand ? `${item.brand} · ` : ''}
                        {item.category}
                      </span>
                      <h4 className="font-editorial text-xl font-semibold">{item.name}</h4>
                      <p className="text-xs text-[#51443C]">
                        ₱{Number(item.daily_rate).toLocaleString()}/day · Deposit: ₱
                        {Number(item.security_deposit || 0).toLocaleString()}
                      </p>
                      <p className="mt-1 text-[11px] text-[#51443C]">
                        Total: <strong>{total}</strong> · Rented: <strong>{rented}</strong> ·
                        Available: <strong>{avail}</strong>
                      </p>
                      <span className="mt-1 inline-block rounded bg-[#F7F3EE] px-2 py-0.5 text-[11px]">
                        {item.equipment_condition} · {item.status}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenDetails(item)}
                      className="rounded-lg border border-[#E8D9CD] bg-[#F7F3EE] px-3 py-1.5 font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onBeginEdit(item)}
                      className="rounded-lg border border-[#E8D9CD] px-3 py-1.5 hover:bg-[#F7F3EE]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDelete(item)}
                      className="rounded-lg border border-[#D7B8AE] px-3 py-1.5 text-[#51443C] hover:bg-[#D7B8AE]/30"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })
          )}

          <div className="flex items-center justify-between rounded-2xl border border-[#E8D9CD] bg-white px-4 py-3 text-xs">
            <span className="text-[#51443C]">
              Showing {filteredCount} item{filteredCount === 1 ? '' : 's'} · Page {safePage} of{' '}
              {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[#E8D9CD] px-3 py-1.5 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-[#E8D9CD] px-3 py-1.5 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}