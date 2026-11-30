"use client";
import { useEffect, useState } from "react";
import { Eye, EyeOff, Mail, Lock, LogIn, ArrowRight, AlertCircle } from "lucide-react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import AuthShell from "../components/Common/AuthShell";
import { Button, Input } from "../components/ui";

const AREA = { seeker: "/user/", provider: "/service-provider/", admin: "/admin/" };

/** Default landing page for a role (unverified providers go to document verification). */
const homeFor = (role, profile) => {
  if (role === "seeker") return "/user/home";
  if (role === "provider") return profile?.isVerified ? "/service-provider/dashboard" : "/service-provider/verify";
  if (role === "admin") return "/admin/dashboard";
  return "/";
};

/** Where the user was heading before being sent to login, if it belongs to their role area. */
const returnTarget = (from, role) => {
  const path = from?.pathname;
  if (!path || !AREA[role] || !path.startsWith(AREA[role]) || path.endsWith("/signup")) return null;
  return `${path}${from.search || ""}`;
};

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    rememberMe: false,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const { login, user, profile, loading } = useAuth();

  // Already signed in (e.g. pressed Back to /login): go straight to the right place
  useEffect(() => {
    if (!loading && user && !isLoading) {
      navigate(returnTarget(location.state?.from, user.role) || homeFor(user.role, profile), { replace: true });
    }
  }, [loading, user, profile, isLoading, navigate, location.state]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setLoginError("");

    try {
      const response = await login(formData.email, formData.password);

      if (response.success) {
        // Remember me: unchecked = the session ends when the browser tab/window is closed (see AuthContext)
        try {
          localStorage.setItem("rememberMe", formData.rememberMe ? "true" : "false");
          sessionStorage.setItem("cvSession", "1");
        } catch { /* storage unavailable */ }

        const role = response.data.user?.role || response.data.role;
        navigate(returnTarget(location.state?.from, role) || homeFor(role, response.data.profile), { replace: true });
      }
    } catch (error) {
      setLoginError(error.message || "Login failed. Please check your credentials.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
    // Clear error when user starts typing
    if (loginError) setLoginError("");
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to manage your bookings and services."
      seo={{ title: "Log in", description: "Log in to your ConnectVista account." }}
      back={{ to: "/", label: "Back to home" }}
      footer={
        <>
          Don't have an account?{" "}
          <Link to="/signup" className="inline-flex items-center gap-1 font-semibold text-brand hover:underline underline-offset-4">
            Sign up <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate={false}>
        {loginError && (
          <div role="alert" className="flex items-start gap-2.5 rounded-control border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger animate-pop">
            <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            {loginError}
          </div>
        )}

        <Input
          label="Email address"
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={formData.email}
          onChange={handleChange}
          placeholder="you@example.com"
          iconLeft={<Mail size={18} aria-hidden="true" />}
        />

        <Input
          label="Password"
          id="password"
          name="password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          required
          value={formData.password}
          onChange={handleChange}
          placeholder="Enter your password"
          iconLeft={<Lock size={18} aria-hidden="true" />}
          iconRight={
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="grid size-9 place-items-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          }
        />

        <div className="flex items-center justify-between gap-4">
          <label htmlFor="rememberMe" className="flex cursor-pointer items-center gap-2 text-sm text-ink-2">
            <input
              id="rememberMe"
              name="rememberMe"
              type="checkbox"
              checked={formData.rememberMe}
              onChange={handleChange}
              className="size-4 rounded"
            />
            Remember me
          </label>
          <Link to="/forgot-password" className="text-sm font-medium text-brand hover:underline underline-offset-4">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" size="lg" fullWidth loading={isLoading} iconLeft={<LogIn size={18} aria-hidden="true" />}>
          {isLoading ? "Signing in..." : "Log in"}
        </Button>
      </form>
    </AuthShell>
  );
}
