import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Lock, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import authService from '../../services/authService';
import toast from 'react-hot-toast';
import AuthShell from '../../components/Common/AuthShell';
import PasswordStrength from '../../components/Common/PasswordStrength';
import { Button, Input } from '../../components/ui';

const ResetPassword = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (password !== confirmPassword) {
      return toast.error('Passwords do not match');
    }

    if (password.length < 6) {
      return toast.error('Password must be at least 6 characters');
    }

    setLoading(true);
    try {
      const response = await authService.resetPassword(token, password);
      if (response.success) {
        setIsSuccess(true);
        toast.success('Password reset successful!');
        setTimeout(() => {
          navigate('/login');
        }, 3000);
      }
    } catch (error) {
      toast.error(error.userMessage || error.response?.data?.message || 'Invalid or expired token');
    } finally {
      setLoading(false);
    }
  };

  if (isSuccess) {
    return (
      <AuthShell aside={false} hideTitle title="Password reset" seo={{ title: 'Password reset', noindex: true }}>
        <div className="rounded-panel border border-line bg-surface p-8 text-center shadow-md">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-success-soft text-success">
            <CheckCircle2 size={28} aria-hidden="true" />
          </span>
          <h1 className="mt-5 font-display text-h2 font-bold text-ink">Password updated</h1>
          <p className="mt-3 text-ink-2">Your password has been reset successfully. Redirecting you to login...</p>
          <Button as={Link} to="/login" size="lg" fullWidth className="mt-6">Log in now</Button>
        </div>
      </AuthShell>
    );
  }

  const toggle = (
    <button
      type="button"
      onClick={() => setShowPassword(!showPassword)}
      aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
      aria-pressed={showPassword}
      className="grid size-9 place-items-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer"
    >
      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );

  return (
    <AuthShell
      aside={false}
      title="Reset your password"
      subtitle="Choose a new password for your account."
      seo={{ title: 'Reset password', noindex: true }}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Input
          label="New password"
          id="password"
          type={showPassword ? 'text' : 'password'}
          required
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 6 characters"
          iconLeft={<Lock size={18} aria-hidden="true" />}
          iconRight={toggle}
        />
        <PasswordStrength value={password} />
        <Input
          label="Confirm password"
          id="confirmPassword"
          type={showPassword ? 'text' : 'password'}
          required
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Repeat your password"
          iconLeft={<Lock size={18} aria-hidden="true" />}
        />
        <Button type="submit" size="lg" fullWidth loading={loading}>
          {loading ? 'Resetting...' : 'Reset password'}
        </Button>
      </form>
    </AuthShell>
  );
};

export default ResetPassword;
