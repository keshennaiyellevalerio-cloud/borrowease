import { useMemo, useState } from 'react';
import axios from 'axios';

function EyeIcon({ open }) {
  if (open) {
    return (
      <svg
        className="w-4 h-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    );
  }

  return (
    <svg
      className="w-4 h-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function AuthForm({ onAuthSuccess }) {
  const [loginPortal, setLoginPortal] = useState('borrower'); // 'borrower' | 'admin'
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const isAdminLogin = loginPortal === 'admin' && !isSignUp;

  const passwordRules = useMemo(
    () => [
      { label: 'At least 8 characters', met: password.length >= 8 },
      { label: 'At least 1 uppercase letter (A-Z)', met: /[A-Z]/.test(password) },
      { label: 'At least 1 lowercase letter (a-z)', met: /[a-z]/.test(password) },
      { label: 'At least 1 number (0-9)', met: /\d/.test(password) },
    ],
    [password]
  );

  const allRulesMet = passwordRules.every((r) => r.met);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const switchPortal = (portal) => {
    setLoginPortal(portal);
    if (portal === 'admin') {
      setIsSignUp(false);
    }
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (isSignUp) {
      if (!allRulesMet) {
        setError('Please meet all password requirements before signing up.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Confirm password does not match your password.');
        return;
      }
    }

    setLoading(true);

    try {
      const endpoint = isSignUp
        ? 'http://localhost:5000/api/auth/register'
        : 'http://localhost:5000/api/auth/login';

      const payload = isSignUp
        ? {
            full_name: fullName,
            student_id: studentId,
            email,
            password,
            confirm_password: confirmPassword,
          }
        : { email, password };

      const res = await axios.post(endpoint, payload);
      const loggedInUser = res.data.user;

      if (isAdminLogin && loggedInUser.role !== 'admin') {
        setError('This account does not have Admin access. Switch to Borrower Sign In.');
        return;
      }

      if (!isSignUp && loginPortal === 'borrower' && loggedInUser.role === 'admin') {
        // Still allow signing in or prompt to use Admin Portal
      }

      localStorage.setItem('borrowease_token', res.data.token);
      localStorage.setItem('borrowease_user', JSON.stringify(loggedInUser));
      onAuthSuccess(loggedInUser);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to reach the server.');
    } finally {
      setLoading(false);
    }
  };

  const toggleMode = () => {
    setIsSignUp((prev) => !prev);
    setLoginPortal('borrower');
    setError('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        {/* Segregated Login Switcher */}
        {!isSignUp && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 mb-5">
            <button
              type="button"
              onClick={() => switchPortal('borrower')}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                loginPortal === 'borrower'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Borrower Sign In
            </button>
            <button
              type="button"
              onClick={() => switchPortal('admin')}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                loginPortal === 'admin'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Admin Sign In
            </button>
          </div>
        )}

        <div className="mb-6">
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold ${
              isAdminLogin
                ? 'bg-slate-900 text-white'
                : 'bg-blue-50 text-blue-700'
            }`}
          >
            {isAdminLogin
              ? 'BorrowEase • Admin Management Portal'
              : 'BorrowEase • School Resource System'}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            {isSignUp
              ? 'Create a borrower account'
              : isAdminLogin
              ? 'Admin sign in'
              : 'Sign in to BorrowEase'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {isSignUp
              ? 'Register with your school ID to browse and request campus equipment.'
              : isAdminLogin
              ? 'Sign in with an administrator account to approve requests and manage inventory.'
              : 'Sign in with your school account to browse and request items.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignUp && (
            <>
              <div>
                <label htmlFor="fullName" className="block text-sm font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="fullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Kiyara Reyes"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label htmlFor="studentId" className="block text-sm font-medium text-slate-700 mb-1">
                  ID Number
                </label>
                <input
                  id="studentId"
                  type="text"
                  required
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  placeholder="e.g., 2024-00123-MN-0"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={isAdminLogin ? 'admin@school.edu' : 'name@school.edu'}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSignUp ? 'Create a strong password' : 'Enter your password'}
                className="w-full rounded-lg border border-slate-300 pr-10 pl-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <EyeIcon open={showPassword} />
              </button>
            </div>

            {isSignUp && (
              <div className="mt-2.5 rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Password Requirements
                </div>
                {passwordRules.map((rule) => (
                  <div
                    key={rule.label}
                    className={`flex items-center gap-2 text-xs ${
                      rule.met ? 'text-emerald-700 font-medium' : 'text-slate-500'
                    }`}
                  >
                    <span
                      className={`inline-flex w-4 h-4 items-center justify-center rounded-full text-[10px] font-bold ${
                        rule.met
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {rule.met ? '✓' : '•'}
                    </span>
                    <span>{rule.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isSignUp && (
            <div>
              <label
                htmlFor="confirmPassword"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Confirm Password
              </label>
              <div className="relative">
                <input
                  id="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full rounded-lg border border-slate-300 pr-10 pl-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <EyeIcon open={showConfirmPassword} />
                </button>
              </div>

              {confirmPassword.length > 0 && (
                <p
                  className={`mt-1.5 text-xs font-medium ${
                    passwordsMatch ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {passwordsMatch ? 'Passwords match.' : 'Passwords do not match yet.'}
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className={`w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-60 ${
              isAdminLogin
                ? 'bg-slate-900 hover:bg-slate-800'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {loading
              ? 'Please wait...'
              : isSignUp
              ? 'Sign Up'
              : isAdminLogin
              ? 'Sign In to Admin Portal'
              : 'Sign In'}
          </button>
        </form>

        {!isAdminLogin && (
          <div className="mt-6 pt-5 border-t border-slate-100 text-center text-sm text-slate-600">
            {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              type="button"
              onClick={toggleMode}
              className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              {isSignUp ? 'Sign in' : 'Sign up'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}