import { useState } from 'react';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { adminLogin, getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Button, Input } from '../components/ui';
import ThemeToggle from '../components/ThemeToggle';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export default function Login() {
  useDocumentTitle('Sign in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();

  if (isAuthenticated) return <Navigate to="/admin" replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await adminLogin({ email, password, role: 'admin' });
      if (response.data.success) {
        login(response.data.data.accessToken);
        navigate('/admin');
      } else {
        setError(response.data.message || 'Sign in failed.');
      }
    } catch (err) {
      setError(err.response?.status === 401 ? 'Invalid email or password.' : getErrorMessage(err, 'Invalid credentials'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative grid min-h-screen place-items-center bg-bg p-4">
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="/ConnectVistaLogo.png" alt="" width="48" height="48" className="mb-3 size-12 object-contain" />
          <h1 className="text-h2 font-semibold text-ink">ConnectVista Admin</h1>
          <p className="mt-1 text-sm text-ink-2">Sign in to manage the marketplace.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 rounded-card border border-line bg-surface p-5 sm:p-6" noValidate={false}>
          {error && (
            <div role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </div>
          )}
          <Input
            label="Email"
            type="email"
            name="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@example.com"
            iconLeft={<Mail size={16} aria-hidden="true" />}
          />
          <Input
            label="Password"
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            iconLeft={<Lock size={16} aria-hidden="true" />}
            iconRight={
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="grid size-8 place-items-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            }
          />
          <Button type="submit" fullWidth size="lg" loading={loading}>Sign in</Button>
        </form>
      </div>
    </main>
  );
}
