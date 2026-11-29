import { Check } from "lucide-react";
import { cx } from "../ui";

/**
 * Stepper - progress indicator for multi-step forms
 * @prop steps   [{ number, title }]
 * @prop current current step number (1-based)
 */
export default function Stepper({ steps, current }) {
  return (
    <div>
      <ol className="flex items-center" aria-label="Progress">
        {steps.map((step, i) => {
          const done = current > step.number;
          const active = current === step.number;
          return (
            <li key={step.number} className={cx("flex items-center", i < steps.length - 1 && "flex-1")} aria-current={active ? "step" : undefined}>
              <span
                className={cx(
                  "grid size-9 shrink-0 place-items-center rounded-full border-2 text-sm font-semibold tnum transition-colors duration-300",
                  done || active ? "border-brand-solid bg-brand-solid text-on-brand" : "border-line-strong bg-surface text-ink-3"
                )}
              >
                {done ? <Check size={16} aria-hidden="true" /> : step.number}
                <span className="sr-only">{done ? "completed: " : active ? "current: " : ""}{step.title}</span>
              </span>
              {i < steps.length - 1 && (
                <span className={cx("mx-2 h-0.5 flex-1 rounded-full transition-colors duration-300", done ? "bg-brand-solid" : "bg-line")} aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-sm text-ink-3">
        Step <span className="tnum">{current}</span> of <span className="tnum">{steps.length}</span>: {steps[current - 1]?.title}
      </p>
    </div>
  );
}
