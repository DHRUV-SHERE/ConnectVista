import { Brand } from "./CommonNavbar";
import ThemeToggle from "./ThemeToggle";
import SEO from "../SEO";

/**
 * StatusPage - full-page frame for error / access states.
 * @prop code (string)  e.g. "404"
 * @prop title, text
 * @prop image {src, alt, width, height} optional illustration
 * @prop children  actions / extra content
 */
export default function StatusPage({ code, title, text, image, children, tone = "brand" }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      <SEO title={title} description={text} noindex />
      <header className="flex h-16 items-center justify-between px-5 sm:px-8">
        <Brand />
        <ThemeToggle />
      </header>
      <main id="main" className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <div className="grid w-full max-w-5xl items-center gap-10 md:grid-cols-[1.1fr_0.9fr] md:gap-16">
          <div className="rise">
            {code && (
              <p className={`font-display text-7xl font-extrabold tracking-tighter sm:text-8xl ${tone === "danger" ? "text-danger" : "text-brand"} tnum`}>
                {code}
              </p>
            )}
            <h1 className="mt-3 font-display text-h1 font-bold text-ink">{title}</h1>
            <p className="mt-4 max-w-md text-lg text-ink-2">{text}</p>
            <div className="mt-8">{children}</div>
          </div>
          {image && (
            <img
              src={image.src}
              alt={image.alt || ""}
              width={image.width}
              height={image.height}
              decoding="async"
              className="rise order-first mx-auto w-full max-w-xs rounded-panel border border-line bg-surface object-contain shadow-md md:order-none md:max-w-sm"
              style={{ "--i": 2 }}
            />
          )}
        </div>
      </main>
    </div>
  );
}
