import { Link } from "react-router-dom";
import { ArrowLeft, BadgeCheck, Star, Wallet, ShieldCheck } from "lucide-react";
import { Brand } from "./CommonNavbar";
import ThemeToggle from "./ThemeToggle";
import SEO from "../SEO";
import { cx } from "../ui";

const defaultPoints = [
  { icon: BadgeCheck, text: "Providers are document-verified before they take bookings" },
  { icon: Star, text: "Reviews come only from completed bookings" },
  { icon: Wallet, text: "Secure online payments with an invoice every time" },
];

/** Decorative brand motif drawn from the ConnectVista logo (nodes on an orbit). */
const Motif = () => (
  <svg className="pointer-events-none absolute -bottom-24 -right-24 size-[28rem] opacity-[0.14]" viewBox="0 0 200 200" fill="none" aria-hidden="true">
    <ellipse cx="100" cy="100" rx="78" ry="56" stroke="white" strokeWidth="9" />
    <circle cx="100" cy="100" r="26" fill="white" />
    <circle cx="100" cy="42" r="17" fill="white" />
    <circle cx="178" cy="100" r="17" fill="white" />
    <circle cx="100" cy="158" r="17" fill="white" />
    <circle cx="22" cy="100" r="17" fill="white" />
  </svg>
);

/**
 * AuthShell - page frame for login / signup / password flows.
 *
 * @prop title, subtitle     heading block above the form
 * @prop seo                 { title, description } for <SEO/>
 * @prop aside               show the brand panel on large screens (default true)
 * @prop asideTitle          headline in the brand panel
 * @prop asidePoints         [{ icon, text }] bullet list in the brand panel
 * @prop width               'sm' | 'md' | 'lg' form column width (default 'sm')
 * @prop back                { to, label } optional back link above the title
 * @prop footer              node rendered under the form (e.g. "No account? Sign up")
 */
export default function AuthShell({
  title,
  subtitle,
  seo,
  aside = true,
  asideTitle = "Local services you can trust, one booking away.",
  asidePoints = defaultPoints,
  width = "sm",
  back,
  footer,
  children,
  hideTitle = false,
}) {
  const widths = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl" };
  return (
    <div className={cx("min-h-screen bg-bg text-ink", aside && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]")}>
      <SEO title={seo?.title || title} description={seo?.description || subtitle} noindex={seo?.noindex} />
      <div className="flex min-h-screen flex-col">
        <header className="flex h-16 items-center justify-between px-5 sm:px-8">
          <Brand />
          <ThemeToggle />
        </header>
        <main id="main" className="flex flex-1 items-start justify-center px-5 pb-12 pt-4 sm:px-8 sm:pt-8 lg:items-center">
          <div className={cx("w-full rise", widths[width])}>
            {back && (
              <Link to={back.to} className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-brand">
                <ArrowLeft size={16} aria-hidden="true" /> {back.label}
              </Link>
            )}
            {!hideTitle && (
              <>
                <h1 className="font-display text-h1 font-bold text-ink">{title}</h1>
                {subtitle && <p className="mt-2 text-ink-2">{subtitle}</p>}
              </>
            )}
            <div className={hideTitle ? "" : "mt-8"}>{children}</div>
            {footer && <div className="mt-8 text-center text-sm text-ink-2">{footer}</div>}
          </div>
        </main>
      </div>

      {aside && (
        <aside className="relative hidden overflow-hidden bg-[#0d3a75] p-12 text-white lg:flex lg:flex-col lg:justify-center xl:p-16" aria-hidden="false">
          <Motif />
          <div className="relative max-w-md">
            <ShieldCheck size={32} strokeWidth={1.5} className="text-[#8cc4f7]" aria-hidden="true" />
            <p className="mt-6 font-display text-3xl font-bold leading-tight tracking-tight xl:text-4xl">{asideTitle}</p>
            <ul className="mt-10 space-y-5">
              {asidePoints.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3.5 text-[#d6e8fb]">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-white/12">
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </aside>
      )}
    </div>
  );
}
