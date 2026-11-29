import { cx } from "../ui";

/**
 * Compact hero for public content pages (About, Contact, legal...).
 * @prop title, description, children (actions), align 'left' | 'center'
 */
export default function PageHero({ title, description, children, align = "left", className }) {
  return (
    <section className={cx("relative overflow-hidden border-b border-line bg-surface", className)}>
      <div className="absolute inset-0 bg-grid opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden="true" />
      <div className={cx("container-page relative py-14 sm:py-20", align === "center" && "text-center")}>
        <h1 className="rise max-w-3xl font-display text-h1 font-bold text-ink" style={align === "center" ? { marginInline: "auto" } : undefined}>
          {title}
        </h1>
        {description && (
          <p className="rise mt-4 max-w-2xl text-lg text-ink-2" style={{ "--i": 1, ...(align === "center" ? { marginInline: "auto" } : {}) }}>
            {description}
          </p>
        )}
        {children && <div className="rise mt-8 flex flex-wrap gap-3" style={{ "--i": 2, ...(align === "center" ? { justifyContent: "center" } : {}) }}>{children}</div>}
      </div>
    </section>
  );
}
