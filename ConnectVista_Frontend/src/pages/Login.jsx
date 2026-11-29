"use client";
import { useState } from "react";
import { Eye, EyeOff, Mail, Lock, LogIn, ArrowRight, AlertCircle } from "lucide-react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import AuthShell from "../components/Common/AuthShell";
import { Button, Input } from "../components/ui";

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
  const { login } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setLoginError("");

    try {
      const response = await login(formData.email, formData.password);

      if (response.success) {
        // Store remember me preference
        if (formData.rememberMe) {
          localStorage.setItem("rememberMe", "true");
        } else {
          localStorage.removeItem("rememberMe");
        }

        // Redirect based on role
        const role = response.data.role;
        switch (role) {
          case "seeker":
            navigate("/user/home");
            break;
          case "provider":
            // Check if provider is verified
            if (response.data.profile?.isVerified) {
              navigate("/service-provider/dashboard");
            } else {
              navigate("/service-provider/verify");
            }
            break;
          case "admin":
            navigate("/admin/dashboard");
            break;
          default:
            navigate("/");
        }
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
