import { useEffect, useState } from 'react';
import axios from 'axios';
import AuthForm from './components/AuthForm';
import BorrowerDashboard from './components/BorrowerDashboard';

const API_EQUIPMENT = 'http://localhost:5000/api/equipment';

const emptyForm = {
  asset_code: '',
  equipment_name: '',
  category: '',
  location: '',
  total_quantity: 1,
  condition: 'good',
  status: 'available',
};

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('borrowease_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [items, setItems] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loadingItems, setLoadingItems] = useState(false);

  const fetchEquipment = async () => {
    setLoadingItems(true);
    setError('');
    try {
      const res = await axios.get(API_EQUIPMENT);
      const data = Array.isArray(res.data) ? res.data : res.data.data || [];
      setItems(data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load equipment.');
    } finally {
      setLoadingItems(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchEquipment();
    }
  }, [user]);

  const handleLogout = () => {
    localStorage.removeItem('borrowease_token');
    localStorage.removeItem('borrowease_user');
    setUser(null);
    setForm(emptyForm);
    setEditingId(null);
    setMessage('');
    setError('');
  };

  if (!user) {
    return <AuthForm onAuthSuccess={(loggedInUser) => setUser(loggedInUser)} />;
  }

  // Render the dedicated Borrower Portal for students/borrowers
  if (user.role === 'borrower') {
    return (
      <BorrowerDashboard
        user={user}
        items={items}
        loadingItems={loadingItems}
        onLogout={handleLogout}
        onRefreshItems={fetchEquipment}
      />
    );
  }

  // Admin Inventory View
  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: name === 'total_quantity' ? Number(value) : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');

    try {
      if (editingId) {
        await axios.put(`${API_EQUIPMENT}/${editingId}`, form);
        setMessage('Equipment updated.');
      } else {
        await axios.post(API_EQUIPMENT, form);
        setMessage('Equipment added.');
      }
      setForm(emptyForm);
      setEditingId(null);
      fetchEquipment();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save equipment.');
    }
  };

  const handleEdit = (item) => {
    setEditingId(item.id);
    setForm({
      asset_code: item.asset_code || '',
      equipment_name: item.equipment_name || '',
      category: item.category || '',
      location: item.location ?? item.lab_location ?? '',
      total_quantity: item.total_quantity ?? 1,
      condition: item.condition || 'good',
      status: item.status || 'available',
    });
    setMessage('');
    setError('');
  };

  const handleDelete = async (id) => {
    setError('');
    setMessage('');
    try {
      await axios.delete(`${API_EQUIPMENT}/${id}`);
      setMessage('Equipment removed.');
      fetchEquipment();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not delete equipment.');
    }
  };

  const filteredItems = items.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const loc = (item.location ?? item.lab_location ?? '').toLowerCase();
    return (
      (item.asset_code || '').toLowerCase().includes(q) ||
      (item.equipment_name || '').toLowerCase().includes(q) ||
      (item.category || '').toLowerCase().includes(q) ||
      loc.includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div>
            <span className="text-lg font-bold tracking-tight text-slate-900">
              BorrowEase
            </span>
            <span className="hidden sm:inline ml-2 text-xs text-slate-500">
              School Equipment &amp; Resource Inventory
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-sm font-medium text-slate-900">{user.full_name}</div>
              <div className="text-xs uppercase tracking-wider font-semibold text-blue-600">
                {user.role}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            School Equipment Inventory
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Add, update, and monitor school-wide items across classrooms, labs, sports, and offices.
          </p>
        </div>

        {message && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900 mb-4">
            {editingId ? 'Edit Equipment' : 'Add Equipment'}
          </h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              name="asset_code"
              required
              value={form.asset_code}
              onChange={handleChange}
              placeholder="Asset Code (e.g. AV-001)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <input
              type="text"
              name="equipment_name"
              required
              value={form.equipment_name}
              onChange={handleChange}
              placeholder="Equipment Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <input
              type="text"
              name="category"
              required
              value={form.category}
              onChange={handleChange}
              placeholder="Category (e.g. AV, IT, Lab, Sports)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <input
              type="text"
              name="location"
              required
              value={form.location}
              onChange={handleChange}
              placeholder="Location (e.g. AV Room, Gym)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <input
              type="number"
              name="total_quantity"
              min="1"
              required
              value={form.total_quantity}
              onChange={handleChange}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <select
              name="condition"
              value={form.condition}
              onChange={handleChange}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-blue-600 focus:outline-none"
            >
              <option value="good">good</option>
              <option value="fair">fair</option>
              <option value="poor">poor</option>
            </select>
            <select
              name="status"
              value={form.status}
              onChange={handleChange}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-blue-600 focus:outline-none"
            >
              <option value="available">available</option>
              <option value="borrowed">borrowed</option>
              <option value="maintenance">maintenance</option>
            </select>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                {editingId ? 'Save Changes' : 'Add Equipment'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setForm(emptyForm);
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Equipment List ({filteredItems.length})
            </h2>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, name, category, or location..."
              className="w-full sm:w-72 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 font-semibold">Code</th>
                  <th className="py-3 px-4 font-semibold">Name</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold">Location</th>
                  <th className="py-3 px-4 font-semibold">Available / Total</th>
                  <th className="py-3 px-4 font-semibold">Condition</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingItems ? (
                  <tr>
                    <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                      Loading equipment...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                      No equipment found.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const loc = item.location ?? item.lab_location ?? '-';
                    const avail = item.available_quantity ?? item.total_quantity ?? 1;
                    const total = item.total_quantity ?? 1;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-xs text-slate-700">
                          {item.asset_code}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {item.equipment_name}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{item.category}</td>
                        <td className="py-3 px-4 text-slate-600">{loc}</td>
                        <td className="py-3 px-4 text-slate-700">
                          {avail} / {total}
                        </td>
                        <td className="py-3 px-4 capitalize text-slate-700">
                          {item.condition}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                              item.status === 'available'
                                ? 'bg-emerald-50 text-emerald-700'
                                : item.status === 'borrowed'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleEdit(item)}
                            className="text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            className="text-rose-600 hover:text-rose-800 font-medium cursor-pointer"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}