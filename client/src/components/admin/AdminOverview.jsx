export default function AdminOverview({
  stats,
  categoryBreakdown,
  lowAvailabilityGear,
  bookings,
  popularGear,
  onNavigate,
}) {
  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-2xl border border-[#E8D9CD] bg-gradient-to-r from-[#FBF8F4] via-[#F1E9E0] to-[#E8D9CD]/70 p-6 sm:p-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
          LENSORA Studio Operations
        </p>
        <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A] sm:text-4xl">
          Good evening, Admin!
        </h1>
        <p className="mt-1 text-xs text-[#51443C] sm:text-sm">
          Here&apos;s what&apos;s happening with your rental business today.
        </p>
      </div>

      {stats && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate('equipment')}
            className="rounded-2xl border border-[#E8D9CD] bg-white p-5 text-left transition hover:border-[#8B7468]"
          >
            <p className="text-xs text-[#8B7468]">Total Equipment</p>
            <p className="mt-2 text-3xl font-semibold text-[#302C2A]">{stats.total_items}</p>
            <p className="mt-1 text-[11px] text-[#51443C]">
              {stats.total_units} total units in stock
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('rentals')}
            className="rounded-2xl border border-[#E8D9CD] bg-white p-5 text-left transition hover:border-[#8B7468]"
          >
            <p className="text-xs text-[#8B7468]">Total Bookings</p>
            <p className="mt-2 text-3xl font-semibold text-[#302C2A]">
              {stats.total_bookings}
            </p>
            <p className="mt-1 text-[11px] text-[#51443C]">
              {stats.pending_bookings} pending review
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="rounded-2xl border border-[#E8D9CD] bg-white p-5 text-left transition hover:border-[#8B7468]"
          >
            <p className="text-xs text-[#8B7468]">Total Revenue</p>
            <p className="mt-2 text-3xl font-semibold text-[#302C2A]">
              ₱{Number(stats.total_revenue || 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-[#51443C]">Collected payments</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('rentals')}
            className="rounded-2xl border border-[#E8D9CD] bg-white p-5 text-left transition hover:border-[#8B7468]"
          >
            <p className="text-xs text-[#8B7468]">Active Rentals</p>
            <p className="mt-2 text-3xl font-semibold text-[#302C2A]">
              {stats.active_rentals}
            </p>
            <p className="mt-1 text-[11px] text-[#51443C]">
              {stats.rented_units} units currently out
            </p>
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E8D9CD] bg-white p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-xl font-semibold">Inventory by Category</h3>
            <span className="text-[11px] uppercase tracking-wider text-[#8B7468]">Units</span>
          </div>
          <div className="mt-4 space-y-3">
            {categoryBreakdown.map((cat) => {
              const maxUnits = Math.max(
                1,
                ...categoryBreakdown.map((c) => Number(c.total_units || 0))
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
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#F1E9E0]">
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

        {stats && (
          <div className="rounded-2xl border border-[#E8D9CD] bg-white p-5 lg:col-span-4">
            <h3 className="font-editorial text-xl font-semibold">Booking Status</h3>
            <div className="mt-4 flex items-center gap-5">
              <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-full border-8 border-[#8B7468] bg-[#FBF8F4]">
                <span className="text-xl font-semibold text-[#302C2A]">
                  {stats.total_bookings}
                </span>
                <span className="text-[10px] text-[#8B7468]">Total</span>
              </div>
              <div className="flex-1 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#51443C]">Pending</span>
                  <strong>{stats.pending_bookings}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#51443C]">Approved</span>
                  <strong>{stats.approved_bookings}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#51443C]">Active</span>
                  <strong>{stats.active_rentals}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#51443C]">Completed</span>
                  <strong>{stats.completed_rentals}</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-[#E8D9CD] bg-white p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-xl font-semibold">Low Stock Alert</h3>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-[11px] font-medium text-[#8B7468] hover:text-[#302C2A]"
            >
              View All →
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {lowAvailabilityGear.length === 0 ? (
              <p className="text-xs text-[#8B7468]">All gear stock levels healthy.</p>
            ) : (
              lowAvailabilityGear.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#E8D9CD] bg-[#FBF8F4] p-2.5 text-xs"
                >
                  <p className="font-semibold text-[#302C2A]">{item.name}</p>
                  <p className="mt-0.5 text-[11px] text-[#8B7468]">
                    {item.available_quantity}/{item.total_quantity} left
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E8D9CD] bg-white p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-xl font-semibold">Recent Bookings</h3>
            <button
              type="button"
              onClick={() => onNavigate('rentals')}
              className="text-[11px] font-medium text-[#8B7468] hover:text-[#302C2A]"
            >
              View All →
            </button>
          </div>
          <div className="mt-4 divide-y divide-[#E8D9CD] text-xs">
            {bookings.slice(0, 4).map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <strong className="text-[#302C2A]">{b.booking_ref}</strong> ·{' '}
                  <span>{b.equipment_name || 'Gear'}</span>
                  <div className="text-[11px] text-[#8B7468]">{b.customer_name}</div>
                </div>
                <span className="rounded-full bg-[#F1E9E0] px-2.5 py-1 text-[11px] font-medium capitalize">
                  {String(b.status || '').replaceAll('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E8D9CD] bg-white p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-xl font-semibold">Popular Equipment</h3>
            <button
              type="button"
              onClick={() => onNavigate('equipment')}
              className="text-[11px] font-medium text-[#8B7468] hover:text-[#302C2A]"
            >
              View All →
            </button>
          </div>
          <div className="mt-4 space-y-2.5 text-xs">
            {popularGear.slice(0, 4).map((g, idx) => (
              <div
                key={g.id}
                className="flex items-center justify-between rounded-xl bg-[#FBF8F4] px-3.5 py-2.5"
              >
                <div>
                  <span className="mr-2 font-semibold text-[#8B7468]">#{idx + 1}</span>
                  <strong className="text-[#302C2A]">
                    {g.brand ? `${g.brand} ` : ''}
                    {g.name}
                  </strong>
                </div>
                <span className="text-[#51443C]">{g.rental_count} rentals</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}