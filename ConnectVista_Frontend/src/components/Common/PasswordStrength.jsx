import { useMemo } from "react";
import { cx } from "../ui";

const LEVELS = [
  { label: "Too short", bar: "bg-danger", text: "text-danger" },
  { label: "Weak", bar: "bg-danger", text: "text-danger" },
  { label: "Fair", bar: "bg-warning", text: "text-warning" },
  { label: "Good", bar: "bg-success", text: "text-success" },
  { label: "Strong", bar: "bg-success", text: "text-success" },
];

/** 0 = under 6 chars (rejected by the server), 1-4 = increasing strength. */
export const scorePassword = (pw = "") => {
  if (pw.length < 6) return 0;
  let s = 1;
  if (pw.length >= 8) s += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s += 1;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s += 1;
  else if (pw.length >= 12) s += 1;
  return Math.min(s, 4);
};

/**
 * Password strength meter. Advisory only (the server minimum is 6 characters); renders nothing for an empty value.
 */
export default function PasswordStrength({ value, className }) {
  const score = useMemo(() => scorePassword(value), [value]);
  if (!value) return null;
  const level = LEVELS[score];
  return (
    <div className={cx("-mt-2", className)} role="status" aria-live="polite">
      <div className="flex gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cx("h-1.5 flex-1 rounded-full transition-colors", i <= score ? level.bar : "bg-line")} />
        ))}
      </div>
      <p className={cx("mt-1.5 text-xs font-medium", level.text)}>
        Password strength: {level.label}
        {score > 0 && score < 3 && <span className="font-normal text-ink-3"> (try 8+ characters with upper/lower case, numbers and symbols)</span>}
      </p>
    </div>
  );
}
