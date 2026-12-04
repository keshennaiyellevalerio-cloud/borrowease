import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';

export default function CustomerPortal({ currentUser, refreshKey = 0 }) {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadMyBookings() {
      setLoading(true);
      setError('');
      try {
        const rows = await apiRequest('/bookings/my');
        if (active) setBookings(rows);
      } catch (err) {
        if (active) setError(err.message || 'Could not load your rentals');
      } finally {
        if (active) setLoading(false);
      }
    }
    if (currentUser) loadMyBookings();
    return () => {
      active = false;
    };
  }, [currentUser, refreshKey]);

  return (
    <section className="mx-auto max-w-6xl px-6 py-10 pb-20">
      <div className="border-b border-[#E8D9CD] pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
          Customer Portal
        </p>
        <h2 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A] sm:text-4xl">
          My Rental Reservations
        </h2>
      </div>

      {loading && (
        <div className="mt-8 rounded-xl border border-[#E8D9CD] bg-white p-8 text-center text-sm text-[#8B7468]">
          Loading your reservations...
        </div>
      )}

      {!loading && error && (
        <div className="mt-8 rounded-xl border border-[#D7B8AE] bg-[#F1E9E0] p-5 text-sm text-[#51443C]">
          {error}
        </div>
      )}

      {!loading && !error && bookings.length === 0 && (
        <div className="mt-8 rounded-xl border border-[#E8D9CD] bg-white p-10 text-center text-sm text-[#8B7468]">
          You haven&apos;t made any gear reservations yet. Browse the catalog to book your first shoot!
        </div>
      )}

      {!loading && !error && bookings.length > 0 && (
        <div className="mt-8 space-y-4">
          {bookings.map((b) => (
            <div
              key={b.id}
              className="rounded-xl border border-[#E8D9CD] bg-white p-5 transition hover:border-[#8B7468]"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#8B7468]">
                    {b.booking_ref} · {b.fulfillment_type === 'delivery' ? 'Home Delivery' : 'Store Pickup'}
                  </span>
                  <h3 className="font-editorial text-2xl font-semibold text-[#302C2A]">
                    {b.equipment_name || 'Camera Gear'} ({b.quantity || 1} unit)
                  </h3>
                  <p className="mt-1 text-xs text-[#51443C]">
                    {new Date(b.start_date).toLocaleString()} → {new Date(b.end_date).toLocaleString()} ({b.rental_days} day{b.rental_days === 1 ? '' : 's'})
                  </p>
                </div>

                <span className="rounded-full bg-[#F1E9E0] px-3.5 py-1 text-xs font-semibold capitalize text-[#302C2A]">
                  {String(b.status || '').replaceAll('_', ' ')}
                </span>
              </div>

              <div className="mt-4 grid gap-3 border-t border-[#F1E9E0] pt-4 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-[#8B7468]">Total Amount Due</span>
                  <p className="mt-0.5 text-sm font-semibold text-[#302C2A]">
                    ₱{Number(b.total_amount_due || 0).toLocaleString()}
                  </p>
                </div>
                <div>
                  <span className="text-[#8B7468]">Payment Status</span>
                  <p className="mt-0.5 font-medium capitalize text-[#51443C]">
                    {b.payment_status || 'unpaid'} (Paid: ₱{Number(b.amount_paid || 0).toLocaleString()})
                  </p>
                </div>
                <div>
                  <span className="text-[#8B7468]">Refundable Deposit</span>
                  <p className="mt-0.5 font-medium capitalize text-[#51443C]">
                    ₱{Number(b.deposit_amount || 0).toLocaleString()} · {b.refund_status || 'held'}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}