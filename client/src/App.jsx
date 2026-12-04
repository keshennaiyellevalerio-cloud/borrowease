import { useEffect, useState } from 'react';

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

export default function App() {
  const [token, setToken] = useState(() => getStoredToken());
  const [currentUser, setCurrentUser] = useState(() => getStoredUser());
  const [activeView, setActiveView] = useState('catalog'); // 'catalog' | 'customer' | 'admin'

  // Auth modal
  const [authOpen, setAuthOpen] = useState(false);
  const [resumeBookingAfterAuth, setResumeBookingAfterAuth] = useState(false);

  // Catalog & filters
  const [gearList, setGearList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [catalogVersion, setCatalogVersion] = useState(0);

  // Selected gear modal & shipping rates
  const [selectedGearId, setSelectedGearId] = useState(null);
  const [shippingRates, setShippingRates] = useState([]);
  const [customerRefreshKey, setCustomerRefreshKey] = useState(0);

  useEffect(() => {
    apiRequest('/shipping-rates')
      .then((rates) => setShippingRates(rates))
      .catch(() => {});
  }, []);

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

  function handleLogout() {
    clearAuthSession();
    setToken('');
    setCurrentUser(null);
    setActiveView('catalog');
  }

  function handleAuthSuccess(user) {
    setToken(getStoredToken());
    setCurrentUser(user);
    if (resumeBookingAfterAuth) {
      setResumeBookingAfterAuth(false);
    } else if (user.role === 'admin') {
      setActiveView('admin');
    } else {
      setActiveView('customer');
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F3EE] text-[#302C2A]">
      <NavBar
        currentUser={currentUser}
        activeView={activeView}
        setActiveView={setActiveView}
        onOpenAuth={() => {
          setResumeBookingAfterAuth(false);
          setAuthOpen(true);
        }}
        onLogout={handleLogout}
      />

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
          onSelectGear={(id) => setSelectedGearId(id)}
        />
      )}

      {activeView === 'customer' && currentUser && (
        <CustomerPortal currentUser={currentUser} refreshKey={customerRefreshKey} />
      )}

      {activeView === 'admin' && currentUser?.role === 'admin' && (
        <AdminDashboard
          token={token}
          onCatalogChanged={() => setCatalogVersion((v) => v + 1)}
        />
      )}

      <GearModal
        gearId={selectedGearId}
        currentUser={currentUser}
        shippingRates={shippingRates}
        onClose={() => setSelectedGearId(null)}
        onRequireAuth={() => {
          setResumeBookingAfterAuth(true);
          setAuthOpen(true);
        }}
        onBookingCreated={() => {
          setCustomerRefreshKey((k) => k + 1);
          setCatalogVersion((v) => v + 1);
        }}
      />

      <AuthModal
        isOpen={authOpen}
        resumeBooking={resumeBookingAfterAuth}
        onClose={() => {
          setAuthOpen(false);
          setResumeBookingAfterAuth(false);
        }}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}