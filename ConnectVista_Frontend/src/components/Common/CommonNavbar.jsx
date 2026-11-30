import { Link, NavLink, useLocation } from "react-router-dom";
import { Menu, X, ChevronDown, User, Building } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import resources from "../../resources";
import ThemeToggle from "./ThemeToggle";
import { Button } from "../ui";
import { useAuth } from "../../contexts/AuthContext";

/** Where a signed-in user's "home" is (never the public landing page). */
export const useHomePath = () => {
  const { isAuthenticated, isProvider, isSeeker, profile } = useAuth();
  if (!isAuthenticated) return "/";
  if (isSeeker) return "/user/home";
  if (isProvider) return profile?.isVerified === false ? "/service-provider/verify" : "/service-provider/dashboard";
  return "/";
};

const navLinks = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
];

const signupOptions = [
  { to: "/user/signup", icon: User, title: "Service seeker", text: "Find and book services" },
  { to: "/service-provider/signup", icon: Building, title: "Service provider", text: "Offer your services" },
];

export const Brand = ({ className = "", size = 32 }) => {
  const home = useHomePath();
  return (
  <Link to={home} className={`flex items-center gap-2.5 shrink-0 rounded-lg ${className}`} aria-label="ConnectVista home">
    <img
      src={resources.Logo.src}
      alt=""
      width={size}
      height={size}
      className="object-contain"
      style={{ width: size, height: size }}
    />
    <span className="font-display text-[1.35rem] font-bold tracking-tight text-ink">
      Connect<span className="text-brand">Vista</span>
    </span>
  </Link>
  );
};

const CommonNavbar = () => {
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const home = useHomePath();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showSignupDropdown, setShowSignupDropdown] = useState(false);
  const dropdownRef = useRef(null);

  // Close menus on navigation
  useEffect(() => {
    setMobileMenuOpen(false);
    setShowSignupDropdown(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowSignupDropdown(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setShowSignupDropdown(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const linkClass = ({ isActive }) =>
    `px-3.5 py-2 rounded-control text-sm font-medium transition-colors ${
      isActive ? "text-ink bg-surface-2" : "text-ink-2 hover:text-ink hover:bg-surface-2"
    }`;

  return (
    <header className="sticky top-0 z-50 w-full border-b border-line bg-bg/85 backdrop-blur-md supports-[backdrop-filter]:bg-bg/75">
      <a
        href="#main"
        className="sr-only-focusable fixed left-3 top-3 z-[60] rounded-control bg-brand-solid px-4 py-2 text-sm font-semibold text-on-brand"
      >
        Skip to content
      </a>
      <nav className="container-page" aria-label="Primary">
        <div className="flex h-16 items-center justify-between gap-4">
          <Brand />

          {/* Desktop navigation */}
          <div className="hidden md:flex items-center gap-1">
            {navLinks.map((link) => (
              <NavLink key={link.to} to={link.to} end className={linkClass}>
                {link.label}
              </NavLink>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <ThemeToggle />

            {isAuthenticated ? (
              <div className="hidden md:flex items-center gap-2">
                <Button as={Link} to={home} size="sm">Go to dashboard</Button>
              </div>
            ) : (
            <div className="hidden md:flex items-center gap-2">
              <Button as={Link} to="/login" variant="ghost" size="sm">
                Log in
              </Button>

              <div className="relative" ref={dropdownRef}>
                <Button
                  size="sm"
                  onClick={() => setShowSignupDropdown((s) => !s)}
                  aria-haspopup="menu"
                  aria-expanded={showSignupDropdown}
                  iconRight={
                    <ChevronDown
                      size={16}
                      aria-hidden="true"
                      className={`transition-transform duration-200 ${showSignupDropdown ? "rotate-180" : ""}`}
                    />
                  }
                >
                  Sign up
                </Button>

                {showSignupDropdown && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-72 rounded-card border border-line bg-surface p-1.5 shadow-lg animate-pop"
                  >
                    {signupOptions.map(({ to, icon: Icon, title, text }) => (
                      <Link
                        key={to}
                        to={to}
                        role="menuitem"
                        onClick={() => setShowSignupDropdown(false)}
                        className="flex items-center gap-3 rounded-control px-3 py-2.5 transition-colors hover:bg-surface-2"
                      >
                        <span className="grid size-9 place-items-center rounded-control bg-brand-soft text-brand">
                          <Icon size={18} aria-hidden="true" />
                        </span>
                        <span>
                          <span className="block text-sm font-semibold text-ink">{title}</span>
                          <span className="block text-xs text-ink-3">{text}</span>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="grid size-10 place-items-center rounded-control text-ink md:hidden hover:bg-surface-2 cursor-pointer"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div id="mobile-menu" className="md:hidden border-t border-line py-4 animate-fade">
            <div className="flex flex-col gap-1">
              {navLinks.map((link) => (
                <NavLink key={link.to} to={link.to} end className={({ isActive }) => `${linkClass({ isActive })} py-3 text-base`}>
                  {link.label}
                </NavLink>
              ))}
            </div>

            {isAuthenticated ? (
              <div className="mt-4 border-t border-line pt-4">
                <Button as={Link} to={home} fullWidth>Go to dashboard</Button>
              </div>
            ) : (
            <div className="mt-4 grid gap-2 border-t border-line pt-4">
              <Button as={Link} to="/login" variant="secondary" fullWidth>
                Log in
              </Button>
              <p className="px-1 pt-2 text-xs font-medium text-ink-3">Create an account as</p>
              {signupOptions.map(({ to, icon: Icon, title, text }) => (
                <Link
                  key={to}
                  to={to}
                  className="flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 transition-colors hover:bg-surface-2"
                >
                  <span className="grid size-9 place-items-center rounded-control bg-brand-soft text-brand">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-ink">{title}</span>
                    <span className="block text-xs text-ink-3">{text}</span>
                  </span>
                </Link>
              ))}
            </div>
            )}
          </div>
        )}
      </nav>
    </header>
  );
};

export default CommonNavbar;
