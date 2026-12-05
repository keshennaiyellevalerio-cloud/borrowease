import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  apiRequest,
  clearAuthSession,
  getStoredToken,
  getStoredUser,
} from './services/api';
import NavBar from './components/NavBar';
import CatalogSection from './components/CatalogSection';
import GearModal from './components/GearModal';
import CustomerPortal from './components/CustomerPortal';
import AuthModal from './components/AuthModal';
import AdminDashboard from './components/AdminDashboard';
import StudioFooter from './components/StudioFooter';
import StudioChatWidget from './components/StudioChatWidget';

export default function App() {
  const [token, setToken] = useState(() => getStoredToken());
  const [currentUser, setCurrentUser] = useState(() => getStoredUser());
  const [activeView, setActiveView] = useState('catalog'); // 'catalog' | 'customer' | 'admin'

  // Auth modal
  const [authOpen, setAuthOpen] = useState(false);
  const [resumeBookingAfterAuth, setResumeBookingAfterAuth] = useState(false);
  const [openChatAfterAuth, setOpenChatAfterAuth] = useState(false);

  // Catalog & filters
  const [gearList, setGearList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [catalogVersion, setCatalogVersion] = useState(0);

  // Wishlist state synced with /api/customer/wishlist
  const [wishlistItems, setWishlistItems] = useState([]);
  const [togglingWishlistId, setTogglingWishlistId] = useState(null);

  // Selected gear modal & shipping rates
  const [selectedGearId, setSelectedGearId] = useState(null);
  const [shippingRates, setShippingRates] = useState([]);
  const [customerRefreshKey, setCustomerRefreshKey] = useState(0);

  // Studio chat widget state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatContextGear, setChatContextGear] = useState(null);

  useEffect(() => {
    apiRequest('/shipping-rates')
      .then((rates) => setShippingRates(rates))
      .catch(() => {});
  }, []);

  const loadWishlist = useCallback(async () => {
    if (!currentUser || currentUser.role !== 'customer') {
      setWishlistItems([]);
      return;
    }
    try {
      const items = await apiRequest('/customer/wishlist');
      setWishlistItems(Array.isArray(items) ? items : []);
    } catch {
      // Keep current state on transient failure
    }
  }, [currentUser]);

  useEffect(() => {
    loadWishlist();
  }, [loadWishlist, customerRefreshKey]);

  useEffect(() => {
    let active = true;
    async function loadGear() {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        if (selectedCategory !== 'All') params.set('category', selectedCategory);
        if (availableOnly) params.set('availableOnly', 'true');
        const query = params.toString() ? `?${params.toString()}` : '';
        const data = await apiRequest(`/equipment${query}`);
        if (active) setGearList(data);
      } catch (err) {
        if (active) setError(err.message || 'Failed to load equipment');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadGear();
    return () => {
      active = false;
    };
  }, [search, selectedCategory, availableOnly, catalogVersion]);

  const wishlistIds = useMemo(
    () => new Set(wishlistItems.map((item) => Number(item.equipment_id))),
    [wishlistItems]
  );

  async function handleToggleWishlist(equipmentId) {
    if (!currentUser) {
      setResumeBookingAfterAuth(false);
      setOpenChatAfterAuth(false);
      setAuthOpen(true);
      return;
    }
    if (currentUser.role !== 'customer' || togglingWishlistId) return;

    const eqId = Number(equipmentId);
    const alreadySaved = wishlistIds.has(eqId);
    setTogglingWishlistId(eqId);
    try {
      if (alreadySaved) {
        await apiRequest(`/customer/wishlist/${eqId}`, { method: 'DELETE' });
      } else {
        await apiRequest(`/customer/wishlist/${eqId}`, { method: 'POST' });
      }
      await loadWishlist();
      setCustomerRefreshKey((k) => k + 1);
    } catch {
      // Ignore error
    } finally {
      setTogglingWishlistId(null);
    }
  }

  function handleAskStudio(gearItem) {
    if (!gearItem?.id) return;
    setChatContextGear({
      id: gearItem.id,
      name: gearItem.brand ? `${gearItem.brand} ${gearItem.name}` : gearItem.name,
    });
    setSelectedGearId(null);
    if (!currentUser) {
      setResumeBookingAfterAuth(false);
      setOpenChatAfterAuth(true);
      setAuthOpen(true);
      return;
    }
    setChatOpen(true);
  }

  function handleLogout() {
    clearAuthSession();
    setToken('');
    setCurrentUser(null);
    setWishlistItems([]);
    setChatOpen(false);
    setChatContextGear(null);
    setActiveView('catalog');
  }

  function handleAuthSuccess(user) {
    setToken(getStoredToken());
    setCurrentUser(user);
    if (openChatAfterAuth) {
      setOpenChatAfterAuth(false);
      if (user.role === 'customer') {
        setChatOpen(true);
      }
      return;
    }
    if (resumeBookingAfterAuth) {
      setResumeBookingAfterAuth(false);
    } else if (user.role === 'admin') {
      setActiveView('admin');
    } else {
      setActiveView('customer');
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F3EE] text-[#302C2A]">
      <NavBar
        currentUser={currentUser}
        activeView={activeView}
        setActiveView={setActiveView}
        onOpenAuth={() => {
          setResumeBookingAfterAuth(false);
          setOpenChatAfterAuth(false);
          setAuthOpen(true);
        }}
        onLogout={handleLogout}
      />

      <div className="flex-1">
        {activeView === 'catalog' && (
          <CatalogSection
            currentUser={currentUser}
            gearList={gearList}
            loading={loading}
            error={error}
            search={search}
            setSearch={setSearch}
            selectedCategory={selectedCategory}
            setSelectedCategory={setSelectedCategory}
            availableOnly={availableOnly}
            setAvailableOnly={setAvailableOnly}
            wishlistIds={wishlistIds}
            togglingWishlistId={togglingWishlistId}
            onToggleWishlist={handleToggleWishlist}
            onSelectGear={(id) => setSelectedGearId(id)}
          />
        )}

        {activeView === 'customer' && currentUser && (
          <CustomerPortal
            currentUser={currentUser}
            refreshKey={customerRefreshKey}
            onBrowseCatalog={() => setActiveView('catalog')}
            onSelectGear={(equipmentId) => {
              setActiveView('catalog');
              setSelectedGearId(equipmentId);
            }}
            onWishlistChanged={loadWishlist}
          />
        )}

        {activeView === 'admin' && currentUser?.role === 'admin' && (
          <AdminDashboard
            token={token}
            onCatalogChanged={() => setCatalogVersion((v) => v + 1)}
          />
        )}
      </div>

      <StudioFooter onNavigateCatalog={() => setActiveView('catalog')} />

      <GearModal
        gearId={selectedGearId}
        currentUser={currentUser}
        shippingRates={shippingRates}
        isWishlisted={selectedGearId ? wishlistIds.has(Number(selectedGearId)) : false}
        togglingWishlist={
          selectedGearId ? Number(togglingWishlistId) === Number(selectedGearId) : false
        }
        onToggleWishlist={handleToggleWishlist}
        onAskStudio={handleAskStudio}
        onClose={() => setSelectedGearId(null)}
        onRequireAuth={() => {
          setResumeBookingAfterAuth(true);
          setOpenChatAfterAuth(false);
          setAuthOpen(true);
        }}
        onBookingCreated={() => {
          setCustomerRefreshKey((k) => k + 1);
          setCatalogVersion((v) => v + 1);
        }}
      />

      <StudioChatWidget
        currentUser={currentUser}
        isOpen={chatOpen}
        onToggleOpen={setChatOpen}
        contextGear={chatContextGear}
        onClearContextGear={() => setChatContextGear(null)}
        onRequireAuth={() => {
          setResumeBookingAfterAuth(false);
          setOpenChatAfterAuth(true);
          setAuthOpen(true);
        }}
      />

      <AuthModal
        isOpen={authOpen}
        resumeBooking={resumeBookingAfterAuth}
        onClose={() => {
          setAuthOpen(false);
          setResumeBookingAfterAuth(false);
          setOpenChatAfterAuth(false);
        }}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}