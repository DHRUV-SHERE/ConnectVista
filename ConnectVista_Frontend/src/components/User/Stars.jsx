import { Star } from "lucide-react";

/** Read-only star rating. `value` 0-5. */
export default function Stars({ value = 0, size = 14, className = "" }) {
  const rounded = Math.round(value);
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          aria-hidden="true"
          className={i <= rounded ? "fill-sun text-sun" : "text-line-strong"}
        />
      ))}
    </span>
  );
}
