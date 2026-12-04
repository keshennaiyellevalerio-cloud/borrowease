import { useMemo, useState } from 'react';

const CATEGORIES = [
  'All',
  'Mirrorless Cameras',
  'DSLR Cameras',
  'Film Cameras',
  'Action Cameras',
];

const SORT_OPTIONS = [
  { value: 'featured', label: 'Sort: Featured' },
  { value: 'popular', label: 'Most Popular' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
];

function getPopularityScore(item) {
  const bookings = Number(
    item.booking_count ??
      item.bookings_count ??
      item.total_bookings ??
      item.rental_count ??
      item.rentals_count ??
      0
  );
  const reviews = Number(item.review_count ?? 0);
  const avg = Number(item.avg_rating ?? 0);
  return bookings * 10 + reviews * 3 + avg;
}

export default function CatalogSection({
  currentUser,
  gearList,
  loading,
  error,
  search,
  setSearch,
  selectedCategory,
  setSelectedCategory,
  availableOnly,
  setAvailableOnly,
  wishlistIds,
  togglingWishlistId,
  onToggleWishlist,
  onSelectGear,
}) {
  const [sortBy, setSortBy] = useState('featured');

  const displayedGear = useMemo(() => {
    const list = Array.isArray(gearList) ? [...gearList] : [];
    if (sortBy === 'popular') {
      return list.sort((a, b) => {
        const diff = getPopularityScore(b) - getPopularityScore(a);
        if (diff !== 0) return diff;
        return Number(b.review_count || 0) - Number(a.review_count || 0);
      });
    }
    if (sortBy === 'rating') {
      return list.sort((a, b) => {
        const ratingDiff = Number(b.avg_rating || 0) - Number(a.avg_rating || 0);
        if (ratingDiff !== 0) return ratingDiff;
        return Number(b.review_count || 0) - Number(a.review_count || 0);
      });
    }
    if (sortBy === 'price_asc') {
      return list.sort((a, b) => Number(a.daily_rate || 0) - Number(b.daily_rate || 0));
    }
    if (sortBy === 'price_desc') {
      return list.sort((a, b) => Number(b.daily_rate || 0) - Number(a.daily_rate || 0));
    }
    return list;
  }, [gearList, sortBy]);

  const showWishlistButton = !currentUser || currentUser.role === 'customer';

  return (
    <div>
      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-6 py-10 md:py-14">
        <div className="grid items-center gap-10 rounded-2xl border border-[#E8D9CD] bg-[#F1E9E0] p-8 md:grid-cols-2 md:p-12">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8B7468]">
              Editorial Camera Rental
            </p>
            <h1 className="font-editorial mt-3 text-4xl font-semibold leading-tight text-[#302C2A] sm:text-5xl">
              Every frame deserves the right gear.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[#51443C]">
              Browse full-frame bodies, cinema primes, film SLRs, and studio lighting as a guest.
              Check live date availability and reserve with transparent rental and deposit pricing.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#catalog"
                className="rounded-lg bg-[#302C2A] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#51443C]"
              >
                Explore Equipment
              </a>
              <span className="text-xs text-[#8B7468]">
                {currentUser ? `Signed in as ${currentUser.email}` : 'Guest browsing enabled'}
              </span>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#E8D9CD] bg-white">
            <img
              src="https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1000&q=80"
              alt="LENSORA featured camera setup"
              className="h-72 w-full object-cover sm:h-80"
            />
          </div>
        </div>
      </section>

      {/* Catalog Grid */}
      <main id="catalog" className="mx-auto max-w-6xl px-6 pb-20">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E8D9CD] pb-6 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
              Curated Inventory
            </p>
            <h2 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A] sm:text-4xl">
              Camera &amp; Catalog
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Sony, Canon, lens..."
              className="w-60 rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-2 text-sm text-[#302C2A] placeholder-[#8B7468] focus:border-[#8B7468] focus:outline-none"
            />

            <select
              aria-label="Sort equipment"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-2 text-sm text-[#302C2A] focus:border-[#8B7468] focus:outline-none"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-2 text-sm text-[#51443C]">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="accent-[#51443C]"
              />
              Available now
            </label>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-[#302C2A] text-white'
                    : 'border border-[#E8D9CD] bg-white text-[#51443C] hover:bg-[#F1E9E0]'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {loading && (
          <div className="mt-10 rounded-xl border border-[#E8D9CD] bg-white p-10 text-center text-sm text-[#8B7468]">
            Loading LENSORA inventory...
          </div>
        )}

        {!loading && error && (
          <div className="mt-10 rounded-xl border border-[#D7B8AE] bg-[#F1E9E0] p-6 text-sm text-[#51443C]">
            {error}
          </div>
        )}

        {!loading && !error && displayedGear.length === 0 && (
          <div className="mt-10 rounded-xl border border-[#E8D9CD] bg-white p-10 text-center text-sm text-[#8B7468]">
            No equipment matches your current filter.
          </div>
        )}

        {!loading && !error && displayedGear.length > 0 && (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {displayedGear.map((item) => {
              const isAvailable = item.available_quantity > 0 && item.status === 'Available';
              const reviewCount = Number(item.review_count || 0);
              const avgRating = Number(item.avg_rating || 0);
              const isSaved = Boolean(wishlistIds?.has(Number(item.id)));
              const isToggling = Number(togglingWishlistId) === Number(item.id);

              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-[#E8D9CD] bg-white transition hover:border-[#8B7468]"
                >
                  <div>
                    <div className="relative h-52 w-full overflow-hidden bg-[#F1E9E0]">
                      <img
                        src={
                          item.image_url ||
                          'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=900&q=80'
                        }
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />

                      {showWishlistButton && onToggleWishlist && (
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => onToggleWishlist(item.id)}
                          aria-label={isSaved ? 'Remove from wishlist' : 'Save to wishlist'}
                          className={`absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-semibold transition ${
                            isSaved
                              ? 'bg-[#302C2A] text-white'
                              : 'bg-[#F7F3EE]/95 text-[#302C2A] hover:bg-white'
                          }`}
                        >
                          {isSaved ? '♥ Saved' : '♡ Save'}
                        </button>
                      )}

                      <span
                        className={`absolute right-3 top-3 rounded-full px-3 py-1 text-xs font-medium ${
                          isAvailable
                            ? 'bg-[#F7F3EE]/95 text-[#302C2A]'
                            : 'bg-[#D7B8AE] text-[#302C2A]'
                        }`}
                      >
                        {isAvailable ? `${item.available_quantity} Available` : item.status}
                      </span>
                    </div>

                    <div className="p-5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8B7468]">
                          {item.brand} · {item.category}
                        </p>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FBF8F4] px-2.5 py-0.5 text-[11px] font-semibold text-[#302C2A] ring-1 ring-[#E8D9CD]">
                          <span className="text-amber-500">★</span>
                          {reviewCount > 0 ? (
                            <>
                              {avgRating.toFixed(1)}{' '}
                              <span className="font-normal text-[#8B7468]">({reviewCount})</span>
                            </>
                          ) : (
                            <span className="font-normal text-[#8B7468]">New</span>
                          )}
                        </span>
                      </div>
                      <h3 className="font-editorial mt-1 text-2xl font-semibold text-[#302C2A]">
                        {item.name}
                      </h3>
                      <p className="mt-2 line-clamp-2 text-sm text-[#51443C]">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#F1E9E0] px-5 py-4">
                    <div>
                      <span className="text-lg font-semibold text-[#302C2A]">
                        ₱{Number(item.daily_rate).toLocaleString()}
                      </span>
                      <span className="text-xs text-[#8B7468]"> / day</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectGear(item.id)}
                      className="rounded-lg bg-[#302C2A] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#51443C]"
                    >
                      Details &amp; Book
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}