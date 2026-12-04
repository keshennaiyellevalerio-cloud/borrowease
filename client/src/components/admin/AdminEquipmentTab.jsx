import { useEffect, useMemo, useState } from 'react';
import { resolveMediaUrl } from '../../services/api';

const MAX_SAMPLE_SHOTS = 6;

const ACCESSORY_PRESETS = [
  'Camera Strap',
  'Battery',
  'Charger',
  'Camera Bag',
  'Lens Cap',
];

function detectAspectRatioFromDimensions(width, height) {
  if (!width || !height) return '3:4';
  return Number(width) > Number(height) ? '4:3' : '3:4';
}

function getAspectClass(ratio) {
  return ratio === '4:3' ? 'aspect-[4/3]' : 'aspect-[3/4]';
}

function getItemStatusMeta(item) {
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
    return {
      key: 'Inactive',
      label: 'Inactive',
      pillClass: 'bg-[#ECE6DF] text-[#51443C]',
    };
  }
  if (isMaintenance) {
    return {
      key: 'Maintenance',
      label: 'Maintenance',
      pillClass: 'bg-[#F9ECDC] text-[#9A6324]',
    };
  }
  if (isRented) {
    return {
      key: 'Rented',
      label: 'Rented',
      pillClass: 'bg-[#E6EEF9] text-[#2F5B9E]',
    };
  }
  return {
    key: 'Available',
    label: 'Available',
    pillClass: 'bg-[#E4F0E7] text-[#2B6239]',
  };
}

export default function AdminEquipmentTab({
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
  onResetEditor,
  onBeginEdit,
  onFileInputChange,
  onRemoveImage,
  onGearSave,
  onAutoGenerateCode,
  onOpenDetails,
  onRequestDelete,
}) {
  const [formMode, setFormMode] = useState(Boolean(editingId));
  const [brandFilter, setBrandFilter] = useState('All');
  const [isDragging, setIsDragging] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [imageLoadError, setImageLoadError] = useState(false);
  const [sampleUrlInput, setSampleUrlInput] = useState('');
  const [sampleRatioInput, setSampleRatioInput] = useState('3:4');
  const [sampleShotNotice, setSampleShotNotice] = useState('');

  useEffect(() => {
    if (editingId) {
      setFormMode(true);
    }
  }, [editingId]);

  useEffect(() => {
    setImageLoadError(false);
  }, [localPreviewUrl, gearForm.image_url]);

  const brandOptions = useMemo(() => {
    const set = new Set(
      equipment.map((item) => String(item.brand || '').trim()).filter(Boolean)
    );
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [equipment]);

  const summaryCounts = useMemo(() => {
    let available = 0;
    let rented = 0;
    let maintenance = 0;
    let inactive = 0;

    for (const item of equipment) {
      const meta = getItemStatusMeta(item);
      if (meta.key === 'Available') available += 1;
      else if (meta.key === 'Rented') rented += 1;
      else if (meta.key === 'Maintenance') maintenance += 1;
      else inactive += 1;
    }

    return {
      total: equipment.length,
      available,
      rented,
      maintenance,
      inactive,
    };
  }, [equipment]);

  const visibleGridItems = useMemo(() => {
    if (brandFilter === 'All') return paginatedEquipment;
    return paginatedEquipment.filter(
      (item) => String(item.brand || '').toLowerCase() === brandFilter.toLowerCase()
    );
  }, [paginatedEquipment, brandFilter]);

  const selectedAccessories = useMemo(() => {
    return String(gearForm.included_accessories || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }, [gearForm.included_accessories]);

  const sampleShots = Array.isArray(gearForm.sample_shots) ? gearForm.sample_shots : [];

  function toggleAccessory(label) {
    const exists = selectedAccessories.some(
      (acc) => acc.toLowerCase() === label.toLowerCase()
    );
    const next = exists
      ? selectedAccessories.filter((acc) => acc.toLowerCase() !== label.toLowerCase())
      : [...selectedAccessories, label];
    setGearForm((prev) => ({ ...prev, included_accessories: next.join(', ') }));
  }

  function readImageAspectRatio(src) {
    return new Promise((resolve) => {
      if (!src) {
        resolve('3:4');
        return;
      }
      const img = new Image();
      img.onload = () => {
        resolve(detectAspectRatioFromDimensions(img.naturalWidth, img.naturalHeight));
      };
      img.onerror = () => resolve('3:4');
      img.src = src;
    });
  }

  async function handleSampleFilesChange(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    const remaining = Math.max(0, MAX_SAMPLE_SHOTS - sampleShots.length);
    if (remaining <= 0) {
      setSampleShotNotice(`Maximum of ${MAX_SAMPLE_SHOTS} sample shots reached.`);
      return;
    }

    const accepted = files.slice(0, remaining);
    if (files.length > remaining) {
      setSampleShotNotice(
        `Only ${remaining} more photo${remaining === 1 ? '' : 's'} allowed (max ${MAX_SAMPLE_SHOTS}).`
      );
    } else {
      setSampleShotNotice('');
    }

    const added = await Promise.all(
      accepted.map(async (file) => {
        const previewUrl = URL.createObjectURL(file);
        const detectedRatio = await readImageAspectRatio(previewUrl);
        return {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          previewUrl,
          file,
          url: '',
          aspect_ratio: detectedRatio,
          photo_type: detectedRatio === '4:3' ? 'Landscape' : 'Portrait',
          caption: '',
        };
      })
    );

    setGearForm((prev) => ({
      ...prev,
      sample_shots: [
        ...(Array.isArray(prev.sample_shots) ? prev.sample_shots : []),
        ...added,
      ].slice(0, MAX_SAMPLE_SHOTS),
    }));
  }

  async function handleAddSampleUrl() {
    const cleanUrl = sampleUrlInput.trim();
    if (!cleanUrl) return;
    if (sampleShots.length >= MAX_SAMPLE_SHOTS) {
      setSampleShotNotice(`Maximum of ${MAX_SAMPLE_SHOTS} sample shots reached.`);
      return;
    }
    setSampleShotNotice('');

    const resolvedSrc = resolveMediaUrl(cleanUrl) || cleanUrl;
    const detectedRatio =
      sampleRatioInput || (await readImageAspectRatio(resolvedSrc));

    setGearForm((prev) => ({
      ...prev,
      sample_shots: [
        ...(Array.isArray(prev.sample_shots) ? prev.sample_shots : []),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: 'Sample shot URL',
          previewUrl: cleanUrl,
          file: null,
          url: cleanUrl,
          aspect_ratio: detectedRatio,
          photo_type: detectedRatio === '4:3' ? 'Landscape' : 'Portrait',
          caption: '',
        },
      ].slice(0, MAX_SAMPLE_SHOTS),
    }));
    setSampleUrlInput('');
  }

  function handleChangeShotRatio(shotId, nextRatio) {
    setGearForm((prev) => ({
      ...prev,
      sample_shots: (Array.isArray(prev.sample_shots) ? prev.sample_shots : []).map(
        (shot) =>
          shot.id === shotId
            ? {
                ...shot,
                aspect_ratio: nextRatio,
                photo_type: nextRatio === '4:3' ? 'Landscape' : 'Portrait',
              }
            : shot
      ),
    }));
  }

  function handleRemoveSampleShot(shotId) {
    setSampleShotNotice('');
    setGearForm((prev) => {
      const current = Array.isArray(prev.sample_shots) ? prev.sample_shots : [];
      const target = current.find((s) => s.id === shotId);
      if (target?.previewUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return {
        ...prev,
        sample_shots: current.filter((s) => s.id !== shotId),
      };
    });
  }

  function handleDropFile(e) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    onFileInputChange({ target: { files: [file], value: '' } });
  }

  function handleCancelForm() {
    setSampleShotNotice('');
    setSampleUrlInput('');
    onResetEditor();
    setFormMode(false);
  }

  const activeFormPreview = localPreviewUrl || resolveMediaUrl(gearForm.image_url);

  if (formMode) {
    return (
      <form id="add-equipment-form" onSubmit={onGearSave} className="space-y-6 pb-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
              EQUIPMENT MANAGEMENT
            </p>
            <h2 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A] sm:text-4xl">
              {editingId ? 'Edit Camera' : 'Add Camera'}
            </h2>
            <p className="mt-1 text-xs text-[#51443C] sm:text-sm">
              {editingId
                ? 'Update camera specs, pricing, stock counts, or media.'
                : 'Add a new camera body or kit to your studio inventory.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCancelForm}
              className="rounded-xl border border-[#E8D9CD] bg-white px-4 py-2 text-xs font-medium text-[#302C2A] transition hover:bg-[#FBF8F4]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploadingImage}
              className="inline-flex items-center justify-center rounded-xl bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#51443C] disabled:opacity-60"
            >
              <span>
                {uploadingImage
                  ? 'Uploading...'
                  : editingId
                  ? 'Update Camera'
                  : 'Save Camera'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-5">
            <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#302C2A]">
                <svg
                  className="h-4 w-4 text-[#8B7468]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <circle cx="8.5" cy="9.5" r="1.5" />
                  <path d="M21 15l-5-5L5 20" />
                </svg>
                <span>Camera Image</span>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDropFile}
                className={`mt-3.5 rounded-xl border border-dashed p-5 text-center transition ${
                  isDragging
                    ? 'border-[#302C2A] bg-[#F1E9E0]'
                    : 'border-[#DFCFC0] bg-white/80'
                }`}
              >
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-[#F7F3EE] text-[#8B7468]">
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M12 16V4m0 0-4 4m4-4 4 4" />
                    <path d="M20 16.5a4.5 4.5 0 0 0-3.2-4.3A6 6 0 0 0 5.2 10.6 4 4 0 0 0 6 18.5h13" />
                  </svg>
                </div>
                <p className="mt-2.5 text-xs font-medium text-[#302C2A]">
                  Drag and drop an image here
                </p>
                <p className="mt-0.5 text-[11px] text-[#8B7468]">or</p>

                <label className="mt-2 inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F7F3EE]">
                  <span>Choose File</span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                    onChange={onFileInputChange}
                    className="hidden"
                  />
                </label>

                <p className="mt-2.5 text-[11px] text-[#8B7468]">
                  Supports: PNG, JPG, JPEG · Max size: 5MB
                </p>
              </div>

              {activeFormPreview && (
                <div className="mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-[#E8D9CD] bg-white p-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative h-14 w-16 shrink-0">
                      {!imageLoadError ? (
                        <img
                          src={activeFormPreview}
                          alt={gearForm.name || 'Camera preview'}
                          onError={() => setImageLoadError(true)}
                          className="h-14 w-16 rounded-lg border border-[#E8D9CD] object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-16 items-center justify-center rounded-lg border border-[#E8D9CD] bg-[#F7F3EE] text-[11px] font-medium text-[#8B7468]">
                          No preview
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={onRemoveImage}
                        title="Remove image"
                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#302C2A] text-[11px] leading-none text-white hover:bg-[#51443C]"
                      >
                        ×
                      </button>
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[#302C2A]">
                        {selectedFile ? selectedFile.name : 'Direct image URL'}
                      </p>
                      {imageLoadError && (
                        <p className="text-[11px] text-[#B46555]">
                          Use &ldquo;Copy image address&rdquo; (.jpg/.png) or upload a file.
                        </p>
                      )}
                    </div>
                  </div>

                  <label className="shrink-0 cursor-pointer rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-3 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]">
                    <span>Change Image</span>
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                      onChange={onFileInputChange}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              {uploadError && (
                <p className="mt-2.5 rounded-lg bg-[#D7B8AE]/60 px-3 py-2 text-xs font-medium text-[#302C2A]">
                  {uploadError}
                </p>
              )}

              <div className="mt-3 flex items-center gap-2 text-[11px] uppercase tracking-wider text-[#8B7468]">
                <span className="h-px flex-1 bg-[#E8D9CD]" />
                <span>OR</span>
                <span className="h-px flex-1 bg-[#E8D9CD]" />
              </div>

              <div className="mt-3">
                <label className="block text-xs font-medium text-[#51443C]">
                  Image URL (Optional)
                </label>
                <input
                  type="text"
                  placeholder="https://example.com/camera.jpg"
                  value={gearForm.image_url}
                  onChange={(e) => setGearForm({ ...gearForm, image_url: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#302C2A]">
                <svg
                  className="h-4 w-4 text-[#8B7468]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                <span>Included Accessories</span>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs text-[#51443C]">
                {ACCESSORY_PRESETS.map((acc) => {
                  const checked = selectedAccessories.some(
                    (item) => item.toLowerCase() === acc.toLowerCase()
                  );
                  return (
                    <label
                      key={acc}
                      className="flex cursor-pointer items-center gap-2 select-none"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAccessory(acc)}
                        className="h-3.5 w-3.5 rounded border-[#D4C3B4] accent-[#302C2A]"
                      />
                      <span>{acc}</span>
                    </label>
                  );
                })}
              </div>

              <div className="mt-3">
                <input
                  type="text"
                  placeholder="Others (comma separated, e.g. SD Card, Strap)"
                  value={gearForm.included_accessories}
                  onChange={(e) =>
                    setGearForm({ ...gearForm, included_accessories: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                />
              </div>
            </div>

            {/* Sample Shots (Up to 6 · 3:4 Portrait or 4:3 Landscape) */}
            <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#302C2A]">
                  Sample Shots (Shot on This Camera)
                </span>
                <span className="text-xs font-medium text-[#8B7468]">
                  {sampleShots.length}/{MAX_SAMPLE_SHOTS} max
                </span>
              </div>
              <p className="mt-1 text-xs text-[#8B7468]">
                Upload up to 6 photos in 3:4 (portrait) or 4:3 (landscape) framing.
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label
                  className={`inline-flex cursor-pointer items-center justify-center rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs font-medium text-[#302C2A] hover:bg-[#F7F3EE] ${
                    sampleShots.length >= MAX_SAMPLE_SHOTS
                      ? 'pointer-events-none opacity-50'
                      : ''
                  }`}
                >
                  <span>Upload Photos</span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                    multiple
                    disabled={sampleShots.length >= MAX_SAMPLE_SHOTS}
                    onChange={handleSampleFilesChange}
                    className="hidden"
                  />
                </label>

                <select
                  value={sampleRatioInput}
                  onChange={(e) => setSampleRatioInput(e.target.value)}
                  disabled={sampleShots.length >= MAX_SAMPLE_SHOTS}
                  className="rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none disabled:opacity-50"
                >
                  <option value="3:4">3:4 (Portrait)</option>
                  <option value="4:3">4:3 (Landscape)</option>
                </select>

                <div className="flex min-w-[160px] flex-1 items-center gap-2">
                  <input
                    type="text"
                    value={sampleUrlInput}
                    onChange={(e) => setSampleUrlInput(e.target.value)}
                    placeholder="Paste sample photo URL..."
                    disabled={sampleShots.length >= MAX_SAMPLE_SHOTS}
                    className="min-w-0 flex-1 rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={handleAddSampleUrl}
                    disabled={
                      sampleShots.length >= MAX_SAMPLE_SHOTS || !sampleUrlInput.trim()
                    }
                    className="shrink-0 rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs font-medium text-[#302C2A] hover:bg-[#F7F3EE] disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
              </div>

              {sampleShotNotice && (
                <p className="mt-2 text-xs text-[#B46555]">{sampleShotNotice}</p>
              )}

              {sampleShots.length > 0 && (
                <div className="mt-3.5 grid grid-cols-3 items-start gap-2.5">
                  {sampleShots.map((shot) => {
                    const src = shot.previewUrl || resolveMediaUrl(shot.url || shot.image_url);
                    const ratio = shot.aspect_ratio === '4:3' ? '4:3' : '3:4';
                    return (
                      <div
                        key={shot.id}
                        className="space-y-1.5 rounded-xl border border-[#E8D9CD] bg-white p-1.5"
                      >
                        <div
                          className={`relative w-full overflow-hidden rounded-lg bg-[#F7F3EE] ${getAspectClass(
                            ratio
                          )}`}
                        >
                          <img
                            src={src}
                            alt={shot.name || 'Sample shot'}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveSampleShot(shot.id)}
                            title="Remove sample shot"
                            className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#302C2A]/90 text-[11px] leading-none text-white hover:bg-[#302C2A]"
                          >
                            ×
                          </button>
                        </div>

                        <select
                          value={ratio}
                          onChange={(e) => handleChangeShotRatio(shot.id, e.target.value)}
                          className="w-full rounded-lg border border-[#E8D9CD] bg-[#FBF8F4] px-2 py-1 text-[11px] text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
                        >
                          <option value="3:4">3:4 Portrait</option>
                          <option value="4:3">4:3 Landscape</option>
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-5 lg:col-span-7">
            <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#302C2A]">
                <svg
                  className="h-4 w-4 text-[#8B7468]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <line x1="8" y1="6" x2="21" y2="6" />
                  <line x1="8" y1="12" x2="21" y2="12" />
                  <line x1="8" y1="18" x2="21" y2="18" />
                  <circle cx="4" cy="6" r="1" />
                  <circle cx="4" cy="12" r="1" />
                  <circle cx="4" cy="18" r="1" />
                </svg>
                <span>Basic Information</span>
              </div>

              <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#51443C]">
                    Item Code *
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="CAM-SON-104"
                      value={gearForm.item_code}
                      onChange={(e) =>
                        setGearForm({ ...gearForm, item_code: e.target.value })
                      }
                      className="min-w-0 flex-1 rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onAutoGenerateCode
                          ? onAutoGenerateCode()
                          : setGearForm((prev) => ({
                              ...prev,
                              item_code: `CAM-${Math.floor(1000 + Math.random() * 9000)}`,
                            }))
                      }
                      className="shrink-0 rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs font-medium text-[#51443C] hover:bg-[#F7F3EE]"
                    >
                      Auto-generate
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#51443C]">
                    Camera Name *
                  </label>
                  <input
                    type="text"
                    placeholder="Sony Alpha 7 IV"
                    value={gearForm.name}
                    onChange={(e) => setGearForm({ ...gearForm, name: e.target.value })}
                    required
                    className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#51443C]">
                    Brand *
                  </label>
                  <input
                    type="text"
                    placeholder="Sony"
                    value={gearForm.brand}
                    onChange={(e) => setGearForm({ ...gearForm, brand: e.target.value })}
                    required
                    className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#51443C]">
                    Category *
                  </label>
                  <select
                    value={gearForm.category}
                    onChange={(e) => setGearForm({ ...gearForm, category: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-3.5">
                <label className="block text-xs font-medium text-[#51443C]">
                  Description *
                </label>
                <textarea
                  rows={3}
                  placeholder="Enter camera description..."
                  value={gearForm.description}
                  onChange={(e) => setGearForm({ ...gearForm, description: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#302C2A]">
                  <svg
                    className="h-4 w-4 text-[#8B7468]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
                    <circle cx="7" cy="7" r="1.5" />
                  </svg>
                  <span>Pricing</span>
                </div>

                <div className="mt-3.5 grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">
                      Daily Rate (₱) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="1800"
                      value={gearForm.daily_rate}
                      onChange={(e) =>
                        setGearForm({ ...gearForm, daily_rate: e.target.value })
                      }
                      required
                      className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">
                      Deposit (₱) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="1500"
                      value={gearForm.security_deposit}
                      onChange={(e) =>
                        setGearForm({ ...gearForm, security_deposit: e.target.value })
                      }
                      required
                      className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-3">
                  <label className="block text-xs font-medium text-[#51443C]">
                    Late Return Fee (₱) (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="500"
                    value={gearForm.late_fee_note}
                    onChange={(e) =>
                      setGearForm({ ...gearForm, late_fee_note: e.target.value })
                    }
                    className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#302C2A]">
                  <svg
                    className="h-4 w-4 text-[#8B7468]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                    <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
                  </svg>
                  <span>Inventory</span>
                </div>

                <div className="mt-3.5 grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">
                      Total Qty *
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={gearForm.total_quantity}
                      onChange={(e) =>
                        setGearForm({ ...gearForm, total_quantity: e.target.value })
                      }
                      required
                      className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">
                      Available Qty *
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={gearForm.available_quantity}
                      onChange={(e) =>
                        setGearForm({ ...gearForm, available_quantity: e.target.value })
                      }
                      required
                      className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">
                      Condition
                    </label>
                    <select
                      value={gearForm.equipment_condition}
                      onChange={(e) =>
                        setGearForm({ ...gearForm, equipment_condition: e.target.value })
                      }
                      className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
                    >
                      {conditions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#51443C]">
                      Status
                    </label>
                    <select
                      value={gearForm.status}
                      onChange={(e) => setGearForm({ ...gearForm, status: e.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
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
            </div>

            <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#302C2A]">
                <svg
                  className="h-4 w-4 text-[#8B7468]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6M8 13h8M8 17h5" />
                </svg>
                <span>Additional Details</span>
              </div>

              <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#51443C]">
                    Specifications (Optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. 33MP full-frame, 4K 60p..."
                    value={gearForm.resolution}
                    onChange={(e) => setGearForm({ ...gearForm, resolution: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#51443C]">
                    Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Sensor cleaned, dual card slots..."
                    value={gearForm.sensor_info}
                    onChange={(e) => setGearForm({ ...gearForm, sensor_info: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div id="view-equipment-panel" className="space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
            EQUIPMENT MANAGEMENT
          </p>
          <h2 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A] sm:text-4xl">
            View Equipment
          </h2>
          <p className="mt-1 text-xs text-[#51443C] sm:text-sm">
            Manage your camera inventory, availability, and daily rental rates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onResetEditor();
            setFormMode(true);
          }}
          className="inline-flex items-center justify-center rounded-xl bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#51443C]"
        >
          <span>+ Add Camera</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search camera, brand, or code..."
          className="w-full rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] placeholder:text-[#A8968B] focus:border-[#302C2A] focus:outline-none sm:w-64"
        />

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
          value={brandFilter}
          onChange={(e) => setBrandFilter(e.target.value)}
          className="rounded-xl border border-[#E8D9CD] bg-white px-3.5 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
        >
          {brandOptions.map((b) => (
            <option key={b} value={b}>
              {b === 'All' ? 'All Brands' : b}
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
          <option value="Fully Rented">Rented</option>
          <option value="Maintenance">Maintenance</option>
          <option value="Inactive">Inactive</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-3.5 py-2 text-xs font-medium text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
        >
          <option value="name_asc">Sort: Name (A–Z)</option>
          <option value="price_asc">Sort: Rate (Low to High)</option>
          <option value="price_desc">Sort: Rate (High to Low)</option>
          <option value="avail_desc">Sort: Most Available</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="flex items-center gap-3 rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-4 py-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F1E9E0] text-[#8B7468]">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 8h3l2-3h6l2 3h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z" />
              <circle cx="12" cy="13" r="3" />
            </svg>
          </span>
          <div>
            <p className="text-xl font-semibold leading-tight text-[#302C2A]">
              {summaryCounts.total}
            </p>
            <p className="text-xs text-[#8B7468]">Total Cameras</p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-4 py-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E4F0E7] text-[#3B7A4B]">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="12" r="9" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </span>
          <div>
            <p className="text-xl font-semibold leading-tight text-[#302C2A]">
              {summaryCounts.available}
            </p>
            <p className="text-xs text-[#8B7468]">Available</p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-4 py-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E6EEF9] text-[#3B629E]">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="3" y="5" width="18" height="16" rx="2" />
              <path d="M16 3v4M8 3v4M3 10h18" />
            </svg>
          </span>
          <div>
            <p className="text-xl font-semibold leading-tight text-[#302C2A]">
              {summaryCounts.rented}
            </p>
            <p className="text-xs text-[#8B7468]">Rented</p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-4 py-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F9ECDC] text-[#9A6324]">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z" />
            </svg>
          </span>
          <div>
            <p className="text-xl font-semibold leading-tight text-[#302C2A]">
              {summaryCounts.maintenance}
            </p>
            <p className="text-xs text-[#8B7468]">Maintenance</p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] px-4 py-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F1E9E0] text-[#8B7468]">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
            </svg>
          </span>
          <div>
            <p className="text-xl font-semibold leading-tight text-[#302C2A]">
              {summaryCounts.inactive}
            </p>
            <p className="text-xs text-[#8B7468]">Inactive</p>
          </div>
        </div>
      </div>

      {visibleGridItems.length === 0 ? (
        <div className="rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-10 text-center text-xs text-[#8B7468]">
          No cameras match your current filter.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {visibleGridItems.map((item) => {
            const meta = getItemStatusMeta(item);
            const avail = Number(item.available_quantity || 0);
            const thumb = resolveMediaUrl(item.image_url);
            const rating = item.rating || item.average_rating || '4.8';
            const reviewsCount = item.reviews_count || item.review_count || 18;

            return (
              <div
                key={item.id}
                className="relative flex flex-col justify-between rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-4 transition hover:border-[#CBB8A6]"
              >
                <div>
                  <div className="relative flex h-36 items-center justify-center rounded-xl bg-white p-3">
                    <span
                      className={`absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${meta.pillClass}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {meta.label}
                    </span>

                    {thumb ? (
                      <img
                        src={thumb}
                        alt={item.name}
                        className="max-h-28 w-auto object-contain"
                      />
                    ) : (
                      <span className="text-xs font-medium text-[#8B7468]">No Image</span>
                    )}
                  </div>

                  <h3 className="mt-3.5 text-sm font-semibold text-[#302C2A]">
                    {item.name}
                  </h3>
                  <p className="text-xs text-[#8B7468]">
                    {item.brand || 'LENSORA'} · {item.category}
                  </p>

                  <p className="mt-2 text-xs text-[#51443C]">
                    <strong className="font-semibold text-[#302C2A]">
                      ₱{Number(item.daily_rate || 0).toLocaleString()}/day
                    </strong>{' '}
                    <span className="text-[#8B7468]">
                      | ₱{Number(item.security_deposit || 0).toLocaleString()} deposit
                    </span>
                  </p>

                  <p className="mt-1 text-xs text-[#8B7468]">
                    <span className="text-[#D49B35]">★</span>{' '}
                    <strong className="font-medium text-[#302C2A]">{rating}</strong> ({reviewsCount}{' '}
                    reviews)
                  </p>

                  <span className="mt-2 inline-block rounded-md bg-[#F3EAE0] px-2.5 py-0.5 text-xs font-medium text-[#51443C]">
                    {avail} {avail === 1 ? 'unit available' : 'units available'}
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenDetails(item)}
                    className="flex-1 rounded-lg border border-[#E8D9CD] bg-white px-2.5 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F7F3EE]"
                  >
                    View Details
                  </button>
                  <button
                    type="button"
                    onClick={() => onBeginEdit(item)}
                    className="inline-flex items-center justify-center rounded-lg border border-[#E8D9CD] bg-white px-2.5 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F7F3EE]"
                  >
                    <span>Edit</span>
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenuId((prev) => (prev === item.id ? null : item.id))
                      }
                      aria-label="More actions"
                      className="rounded-lg border border-[#E8D9CD] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#51443C] hover:bg-[#F7F3EE]"
                    >
                      ⋮
                    </button>

                    {openMenuId === item.id && (
                      <div
                        onMouseLeave={() => setOpenMenuId(null)}
                        className="absolute bottom-9 right-0 z-20 w-28 rounded-xl border border-[#E8D9CD] bg-white py-1 text-xs shadow-sm"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            onBeginEdit(item);
                          }}
                          className="block w-full px-3 py-1.5 text-left text-[#302C2A] hover:bg-[#F7F3EE]"
                        >
                          Edit Camera
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            onRequestDelete(item);
                          }}
                          className="block w-full px-3 py-1.5 text-left text-[#8E3B2E] hover:bg-[#F9ECEA]"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#8B7468]">
        <span>
          Showing {visibleGridItems.length} of {filteredCount} cameras
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="h-7 w-7 rounded-lg border border-[#E8D9CD] bg-white text-xs text-[#302C2A] disabled:opacity-40"
          >
            &lt;
          </button>

          {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
            <button
              key={pageNum}
              type="button"
              onClick={() => setCurrentPage(pageNum)}
              className={`h-7 w-7 rounded-lg text-xs font-medium ${
                pageNum === safePage
                  ? 'bg-[#302C2A] text-white'
                  : 'border border-[#E8D9CD] bg-white text-[#302C2A] hover:bg-[#FBF8F4]'
              }`}
            >
              {pageNum}
            </button>
          ))}

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="h-7 w-7 rounded-lg border border-[#E8D9CD] bg-white text-xs text-[#302C2A] disabled:opacity-40"
          >
            &gt;
          </button>
        </div>
      </div>
    </div>
  );
}