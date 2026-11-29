import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, CheckCircle2 } from 'lucide-react';
import authService from '../../services/authService';
import toast from 'react-hot-toast';
import AuthShell from '../../components/Common/AuthShell';
import { Button, Input } from '../../components/ui';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email) return toast.error('Please enter your email address');

    setLoading(true);
    try {
      // The server generates the token and emails the link itself. The response is always generic.
      await authService.forgotPassword(email);
      setIsSent(true);
    } catch (error) {
      toast.error(error.userMessage || error.response?.data?.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  if (isSent) {
    return (
      <AuthShell aside={false} hideTitle title="Check your email" seo={{ title: 'Check your email', noindex: true }}>
        <div className="rounded-panel border border-line bg-surface p-8 text-center shadow-md">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-success-soft text-success">
            <CheckCircle2 size={28} aria-hidden="true" />
          </span>
          <h1 className="mt-5 font-display text-h2 font-bold text-ink">Check your email</h1>
          <p className="mt-3 text-ink-2">
            If an account exists for <span className="font-semibold text-ink break-all">{email}</span>, we've emailed a password reset link.
            The link will expire in 1 hour.
          </p>
          <Link to="/login" className="mt-6 inline-flex items-center gap-2 font-semibold text-brand hover:underline underline-offset-4">
            <ArrowLeft size={16} aria-hidden="true" /> Back to login
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      aside={false}
      title="Forgot your password?"
      subtitle="Enter your email and we'll send you a link to reset it."
      seo={{ title: 'Forgot password', noindex: true }}
      back={{ to: '/login', label: 'Back to login' }}
      footer={
        <>
          Remember your password?{' '}
          <Link to="/login" className="font-semibold text-brand hover:underline underline-offset-4">Log in</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Input
          label="Email address"
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          iconLeft={<Mail size={18} aria-hidden="true" />}
        />
        <Button type="submit" size="lg" fullWidth loading={loading}>
          {loading ? 'Sending link...' : 'Send reset link'}
        </Button>
      </form>
    </AuthShell>
  );
};

export default ForgotPassword;
