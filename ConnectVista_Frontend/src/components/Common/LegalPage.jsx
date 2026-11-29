import { Link } from "react-router-dom";
import { ArrowLeft, Calendar, Printer } from "lucide-react";
import SEO from "../SEO";
import { Button } from "../ui";
import { Brand } from "./CommonNavbar";
import ThemeToggle from "./ThemeToggle";

/** Renders **bold** segments inside a string. */
const inline = (text) =>
  text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") ? <strong key={i} className="font-semibold text-ink">{part.slice(2, -2)}</strong> : part
  );

/**
 * Turns the plain-text `content` strings used by the policy pages into
 * paragraphs and bullet lists. Lines starting with a bullet become list items.
 */
function Body({ content }) {
  const lines = content.split("\n").map((l) => l.trim()).filter(Boolean);
  const blocks = [];
  lines.forEach((line) => {
    const bullet = /^[•\-*]\s+/.test(line);
    const text = line.replace(/^[•\-*]\s+/, "");
    const last = blocks[blocks.length - 1];
    if (bullet) {
      if (last && last.type === "ul") last.items.push(text);
      else blocks.push({ type: "ul", items: [text] });
    } else {
      blocks.push({ type: "p", text });
    }
  });
  return (
    <div className="space-y-3 text-ink-2">
      {blocks.map((b, i) =>
        b.type === "ul" ? (
          <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-brand">
            {b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}
          </ul>
        ) : (
          <p key={i} className={/:$/.test(b.text) ? "font-medium text-ink" : undefined}>{inline(b.text)}</p>
        )
      )}
    </div>
  );
}

/**
 * LegalPage - shared shell for Terms / Privacy / Refund / Cookie pages.
 * @prop title, intro, lastUpdated, description (SEO)
 * @prop highlights [{ title, text }] optional summary strip
 * @prop sections [{ title, content }]
 * @prop cta { title, text, to, label }
 */
export default function LegalPage({ title, description, intro, lastUpdated, highlights, sections, cta }) {
  return (
    <div className="min-h-screen bg-bg text-ink">
      <SEO title={title} description={description || intro} />
      <header className="border-b border-line bg-surface print:hidden">
        <div className="container-page flex h-16 items-center justify-between">
          <Brand />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Button as={Link} to="/" variant="ghost" size="sm" iconLeft={<ArrowLeft size={16} aria-hidden="true" />}>
              Back to home
            </Button>
          </div>
        </div>
      </header>

      <main id="main" className="container-page py-12 sm:py-16">
        <div className="mx-auto max-w-3xl">
          <h1 className="font-display text-h1 font-bold text-ink">{title}</h1>
          <p className="mt-3 flex items-center gap-2 text-sm text-ink-3">
            <Calendar size={15} aria-hidden="true" /> Last updated: {lastUpdated}
          </p>
          {intro && <p className="mt-5 text-lg text-ink-2">{intro}</p>}

          {highlights && (
            <ul className="mt-8 grid gap-3 sm:grid-cols-3">
              {highlights.map((h) => (
                <li key={h.title} className="rounded-card border border-line bg-surface p-4">
                  <p className="font-display font-semibold text-ink">{h.title}</p>
                  <p className="mt-1 text-sm text-ink-2">{h.text}</p>
                </li>
              ))}
            </ul>
          )}

          <nav aria-label="On this page" className="mt-10 rounded-card border border-line bg-surface p-5 print:hidden">
            <h2 className="font-display text-base font-semibold text-ink">On this page</h2>
            <ol className="mt-3 grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
              {sections.map((s, i) => (
                <li key={i}>
                  <a href={`#section-${i}`} className="text-ink-2 underline-offset-4 hover:text-brand hover:underline">{s.title}</a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="mt-10 divide-y divide-line">
            {sections.map((s, i) => (
              <section key={i} id={`section-${i}`} className="scroll-mt-24 py-8 first:pt-0">
                <h2 className="font-display text-h3 font-semibold text-ink">{s.title}</h2>
                <div className="mt-3"><Body content={s.content} /></div>
              </section>
            ))}
          </div>

          {cta && (
            <div className="mt-6 flex flex-col items-start gap-4 rounded-card bg-brand-soft p-6 sm:flex-row sm:items-center sm:justify-between print:hidden">
              <div>
                <h2 className="font-display text-h3 font-semibold text-ink">{cta.title}</h2>
                <p className="mt-1 text-ink-2">{cta.text}</p>
              </div>
              <Button as={Link} to={cta.to}>{cta.label}</Button>
            </div>
          )}

          <div className="mt-8 print:hidden">
            <Button variant="ghost" size="sm" onClick={() => window.print()} iconLeft={<Printer size={16} aria-hidden="true" />}>
              Print this document
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
