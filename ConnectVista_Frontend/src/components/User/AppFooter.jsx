import { Link } from "react-router-dom";

const links = [
  { to: "/contact", label: "Help & support" },
  { to: "/terms", label: "Terms" },
  { to: "/privacy", label: "Privacy" },
  { to: "/refund", label: "Refunds" },
];

/** Slim in-app footer for signed-in areas (the full marketing footer belongs to the public site only). */
const AppFooter = () => (
  <footer className="border-t border-line bg-bg">
    <div className="container-page flex flex-col items-center justify-between gap-2 py-4 text-xs text-ink-3 sm:flex-row">
      <p>© {new Date().getFullYear()} ConnectVista</p>
      <nav aria-label="Legal and support" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
        {links.map((l) => (
          <Link key={l.to} to={l.to} className="transition-colors hover:text-ink">
            {l.label}
          </Link>
        ))}
      </nav>
    </div>
  </footer>
);

export default AppFooter;
