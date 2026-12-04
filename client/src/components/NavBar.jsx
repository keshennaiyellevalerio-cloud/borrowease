import { useState } from 'react';

export default function NavBar({
  currentUser,
  activeView,
  setActiveView,
  onOpenAuth,
  onLogout,
}) {
  const [confirmLogout, setConfirmLogout] = useState(false);

  function handleConfirmSignOut() {
    setConfirmLogout(false);
    if (onLogout) {
      onLogout();
    }
  }

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-[#E8D9CD] bg-[#F7F3EE]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <button
            type="button"
            onClick={() => setActiveView('catalog')}
            className="flex items-baseline gap-3 text-left"
          >
            <span className="font-editorial text-3xl font-semibold tracking-wide text-[#302C2A]">
              LENSORA
            </span>
            <span className="hidden text-xs uppercase tracking-[0.2em] text-[#8B7468] sm:inline">
              Camera &amp; Gear Studio
            </span>
          </button>

          <nav aria-label="Primary Navigation" className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveView('catalog')}
              className={`rounded-lg px-3.5 py-2 transition ${
                activeView === 'catalog'
                  ? 'bg-[#302C2A] text-white'
                  : 'border border-[#E8D9CD] bg-white text-[#51443C] hover:bg-[#F1E9E0]'
              }`}
            >
              Catalog
            </button>

            {currentUser && currentUser.role === 'customer' && (
              <button
                type="button"
                onClick={() => setActiveView('customer')}
                className={`rounded-lg px-3.5 py-2 transition ${
                  activeView === 'customer'
                    ? 'bg-[#302C2A] text-white'
                    : 'border border-[#E8D9CD] bg-white text-[#51443C] hover:bg-[#F1E9E0]'
                }`}
              >
                My Rentals
              </button>
            )}

            {currentUser && currentUser.role === 'admin' && (
              <button
                type="button"
                onClick={() => setActiveView('admin')}
                className={`rounded-lg px-3.5 py-2 transition ${
                  activeView === 'admin'
                    ? 'bg-[#302C2A] text-white'
                    : 'border border-[#E8D9CD] bg-white text-[#51443C] hover:bg-[#F1E9E0]'
                }`}
              >
                Admin Studio
              </button>
            )}

            {currentUser ? (
              <div className="ml-1 flex items-center gap-2">
                <span className="hidden text-[#51443C] md:inline">
                  {currentUser.full_name}
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmLogout(true)}
                  className="rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-2 text-[#51443C] hover:bg-[#F1E9E0]"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-lg bg-[#302C2A] px-4 py-2 text-white transition hover:bg-[#51443C]"
              >
                Sign In / Register
              </button>
            )}
          </nav>
        </div>
      </header>

      {confirmLogout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#302C2A]/60 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#E8D9CD] bg-[#F7F3EE] p-6 text-[#302C2A]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
              Confirm Sign Out
            </p>
            <h3 className="mt-1 font-editorial text-2xl font-semibold text-[#302C2A]">
              Are you sure you want to sign out?
            </h3>
            <p className="mt-2 text-xs text-[#51443C]">
              You will be returned to guest browsing and will need to sign back in to manage rentals or studio inventory.
            </p>
            <div className="mt-5 flex justify-end gap-2 text-xs font-medium">
              <button
                type="button"
                onClick={() => setConfirmLogout(false)}
                className="rounded-lg border border-[#E8D9CD] bg-white px-4 py-2 text-[#51443C] hover:bg-[#F1E9E0]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSignOut}
                className="rounded-lg bg-[#302C2A] px-4 py-2 font-semibold text-white hover:bg-[#51443C]"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}