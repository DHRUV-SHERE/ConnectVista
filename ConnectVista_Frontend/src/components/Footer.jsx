import { Link } from "react-router-dom";
import { Phone, Mail, MapPin } from "lucide-react";
import resources from "../resources";

const columns = [
  {
    title: "Platform",
    links: [
      { to: "/", label: "Home" },
      { to: "/about", label: "About us" },
      { to: "/contact", label: "Contact" },
      { to: "/login", label: "Log in" },
    ],
  },
  {
    title: "Join",
    links: [
      { to: "/user/signup", label: "Sign up as a seeker" },
      { to: "/service-provider/signup", label: "Become a provider" },
      { to: "/forgot-password", label: "Reset password" },
    ],
  },
  {
    title: "Legal",
    links: [
      { to: "/terms", label: "Terms of Service" },
      { to: "/privacy", label: "Privacy Policy" },
      { to: "/refund", label: "Refund Policy" },
      { to: "/cookies", label: "Cookie Policy" },
    ],
  },
];

const linkCls =
  "text-sm text-ink-2 transition-colors hover:text-brand underline-offset-4 hover:underline";

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-line bg-surface">
      <div className="container-page py-12 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_2fr]">
          <div className="max-w-sm">
            <Link to="/" className="inline-flex items-center gap-2.5" aria-label="ConnectVista home">
              <img src={resources.Logo.src} alt="" width="32" height="32" loading="lazy" className="size-8 object-contain" />
              <span className="font-display text-xl font-bold tracking-tight text-ink">
                Connect<span className="text-brand">Vista</span>
              </span>
            </Link>
            <p className="mt-4 text-sm leading-relaxed text-ink-2">
              A local service marketplace where seekers book verified providers, and providers
              build a steady, trusted business.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-ink-2">
              <li className="flex items-start gap-2.5">
                <MapPin size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                Naroda, Ahmedabad, Gujarat - 382330
              </li>
              <li className="flex items-start gap-2.5">
                <Phone size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                <a className="hover:text-brand" href="tel:+919316846548">+91 93168 46548</a>
              </li>
              <li className="flex items-start gap-2.5">
                <Mail size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                <a className="break-all hover:text-brand" href="mailto:support.connectvista@gmail.com">
                  support.connectvista@gmail.com
                </a>
              </li>
            </ul>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {columns.map((col) => (
              <div key={col.title}>
                <h2 className="font-display text-sm font-semibold text-ink">{col.title}</h2>
                <ul className="mt-4 space-y-3">
                  {col.links.map((l) => (
                    <li key={l.to}>
                      <Link to={l.to} className={linkCls}>
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-line pt-6 text-xs text-ink-3 sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {year} ConnectVista. All rights reserved.</p>
          <p>Made in Ahmedabad, India.</p>
        </div>
      </div>
    </footer>
  );
}
