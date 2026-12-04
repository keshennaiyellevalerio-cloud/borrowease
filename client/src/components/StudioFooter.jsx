import { useEffect, useState } from 'react';

const FAQ_ITEMS = [
  {
    q: 'How are rental days and late returns calculated?',
    a: 'Every 24-hour rental window includes a 3-hour grace period (up to 27 hours still counts as 1 rental day). A 2-hour turnover buffer is also enforced between reservations so equipment can be inspected and prepped.',
  },
  {
    q: 'What is the cancellation and deposit refund policy?',
    a: 'Self-serve cancellation is available more than 7 days before the rental start date. Eligible cancellations with collected payments mark the deposit/payment for refund; reservations within 7 days of start require contacting studio support.',
  },
  {
    q: 'How do security deposits and upfront slot payments work?',
    a: 'Each item lists its daily rate and refundable security deposit. Bookings within 7 days of start—or reservations choosing slot security—require an upfront payment of at least ₱1,000 or 50% of the rental and deposit subtotal.',
  },
  {
    q: 'When can I leave a review on camera gear?',
    a: 'Reviews open once your rental is marked completed or returned. You can rate and comment on your completed bookings inside the Customer Portal or equipment modal.',
  },
];

const RENTAL_RULES = [
  '2-Hour Turnover Interval: Back-to-back bookings require at least a 2-hour buffer for inspection, sensor/lens check, and dispatch prep.',
  '3-Hour Rental Day Grace Period: Returning within 3 hours past a 24-hour cycle stays within that rental day tier.',
  '7-Day Cancellation Cutoff: Customers can cancel self-serve more than 7 days before pickup/delivery; within 7 days, studio assistance is required.',
  'Equipment Care & Returns: Return bodies, lenses, batteries, and accessories in the same working condition issued, with full payment/deposit settled.',
];

export default function StudioFooter({ onNavigateCatalog }) {
  const [activeModal, setActiveModal] = useState(null); // 'about' | 'rules' | 'faqs' | null
  const [openFaqIndex, setOpenFaqIndex] = useState(0);

  useEffect(() => {
    if (!activeModal) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') setActiveModal(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal]);

  return (
    <>
      <footer className="mt-16 border-t border-[#E8D9CD] bg-[#FBF8F4] text-[#51443C]">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="font-editorial text-2xl font-semibold text-[#302C2A]">LENSORA</p>
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8B7468]">
              Camera &amp; Gear Studio
            </p>
            <p className="mt-3 text-xs leading-relaxed text-[#51443C]">
              Curated mirrorless, DSLR, film, and action cameras with transparent rental windows,
              live availability, and studio-inspected gear.
            </p>
          </div>

          <div className="space-y-2 text-xs lg:col-span-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
              Studio &amp; Policies
            </p>
            <ul className="space-y-1.5">
              <li>
                <button
                  type="button"
                  onClick={() => setActiveModal('about')}
                  className="font-medium text-[#302C2A] underline-offset-2 hover:underline"
                >
                  About Us &amp; Contact
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveModal('rules')}
                  className="font-medium text-[#302C2A] underline-offset-2 hover:underline"
                >
                  Terms &amp; Rental Rules
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveModal('faqs')}
                  className="font-medium text-[#302C2A] underline-offset-2 hover:underline"
                >
                  FAQs
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-1.5 text-xs lg:col-span-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
              Studio Contact &amp; Pickup
            </p>
            <p className="font-medium text-[#302C2A]">LENSORA Studio · Las Piñas, Metro Manila</p>
            <p className="text-[#51443C]">Phone: (02) 8555-0194 · Mobile: +63 917 555 0194</p>
            <p className="text-[#51443C]">Email: hello@lensora.studio</p>
            {onNavigateCatalog && (
              <button
                type="button"
                onClick={onNavigateCatalog}
                className="pt-1 text-xs font-semibold text-[#302C2A] underline-offset-2 hover:underline"
              >
                Back to Catalog →
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-[#E8D9CD] bg-[#F7F3EE]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-4 text-[11px] text-[#8B7468]">
            <span>© {new Date().getFullYear()} LENSORA Camera &amp; Gear Studio.</span>
            <span>Transparent booking windows · 2-hr turnover · 7-day cancellation policy</span>
          </div>
        </div>
      </footer>

      {activeModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveModal(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#302C2A]/60 p-4"
        >
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] p-6 text-xs text-[#302C2A] shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8D9CD] pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
                  LENSORA Studio Info
                </p>
                <h3 className="font-editorial mt-1 text-3xl font-semibold text-[#302C2A]">
                  {activeModal === 'about' && 'About LENSORA'}
                  {activeModal === 'rules' && 'Terms & Rental Rules'}
                  {activeModal === 'faqs' && 'Frequently Asked Questions'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="rounded-xl border border-[#E8D9CD] bg-white px-3 py-1.5 text-xs font-medium text-[#302C2A] hover:bg-[#F1E9E0]"
              >
                Close
              </button>
            </div>

            {activeModal === 'about' && (
              <div className="mt-4 space-y-3 rounded-xl border border-[#E8D9CD] bg-white p-5 leading-relaxed text-[#51443C]">
                <p>
                  <strong className="text-[#302C2A]">LENSORA</strong> is an editorial camera and
                  gear rental studio built for photographers, filmmakers, and creators who value
                  reliable equipment and clear booking terms.
                </p>
                <div className="grid gap-3 border-t border-[#F1E9E0] pt-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                      Studio Location
                    </p>
                    <p className="mt-0.5 font-medium text-[#302C2A]">
                      Alabang-Zapote Corridor, Las Piñas, Metro Manila
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B7468]">
                      Direct Contact
                    </p>
                    <p className="mt-0.5 font-medium text-[#302C2A]">
                      +63 917 555 0194 · hello@lensora.studio
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeModal === 'rules' && (
              <div className="mt-4 space-y-2.5 rounded-xl border border-[#E8D9CD] bg-white p-5 text-[#51443C]">
                {RENTAL_RULES.map((rule) => (
                  <p key={rule} className="rounded-lg bg-[#FBF8F4] p-3 leading-relaxed">
                    {rule}
                  </p>
                ))}
              </div>
            )}

            {activeModal === 'faqs' && (
              <div className="mt-4 space-y-2.5">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaqIndex === idx;
                  return (
                    <div
                      key={item.q}
                      className="rounded-xl border border-[#E8D9CD] bg-white p-4"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIndex(isOpen ? -1 : idx)}
                        className="flex w-full items-center justify-between gap-3 text-left font-semibold text-[#302C2A]"
                      >
                        <span>{item.q}</span>
                        <span className="text-sm text-[#8B7468]">{isOpen ? '−' : '+'}</span>
                      </button>
                      {isOpen && (
                        <p className="mt-2 border-t border-[#F1E9E0] pt-2 leading-relaxed text-[#51443C]">
                          {item.a}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}