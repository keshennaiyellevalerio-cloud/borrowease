import { useState } from 'react';
import { apiRequest, saveAuthSession } from '../services/api';

export default function AuthModal({
  isOpen,
  initialMode = 'login',
  resumeBooking = false,
  onClose,
  onAuthSuccess,
}) {
  const [mode, setMode] = useState(initialMode);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone_number: '',
    password: '',
    confirm_password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login' ? { email: form.email, password: form.password } : form;
      const data = await apiRequest(endpoint, { method: 'POST', body: payload });
      saveAuthSession(data.token, data.user);
      onAuthSuccess(data.user);
      onClose();
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#302C2A]/65 p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#E8D9CD] bg-[#F7F3EE] p-6 sm:p-8">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8B7468]">
              LENSORA Account
            </p>
            <h3 className="font-editorial text-3xl font-semibold text-[#302C2A]">
              {mode === 'login' ? 'Welcome Back' : 'Create Account'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E8D9CD] bg-white px-3 py-1 text-xs text-[#51443C]"
          >
            Close
          </button>
        </div>

        {resumeBooking && (
          <p className="mt-3 rounded-lg bg-[#F1E9E0] p-2.5 text-xs text-[#51443C]">
            Sign in or register to complete your gear reservation.
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#51443C]">Full Name</label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#51443C]">Phone Number</label>
                <input
                  type="text"
                  value={form.phone_number}
                  onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
                  placeholder="+63 917 000 0000"
                  className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-2 text-sm"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-[#51443C]">Email Address</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#51443C]">Password</label>
            <input
              type="password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-2 text-sm"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-[#51443C]">Confirm Password</label>
              <input
                type="password"
                required
                value={form.confirm_password}
                onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#E8D9CD] bg-white px-3.5 py-2 text-sm"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-[#D7B8AE]/50 p-2.5 text-xs font-medium text-[#302C2A]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#302C2A] py-2.5 text-sm font-medium text-white hover:bg-[#51443C] disabled:opacity-50"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-4 text-center text-xs text-[#8B7468]">
          {mode === 'login' ? (
            <>
              New to LENSORA?{' '}
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('register');
                }}
                className="font-semibold text-[#302C2A] underline"
              >
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('login');
                }}
                className="font-semibold text-[#302C2A] underline"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}