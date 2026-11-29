import { memo } from "react";
import { Heart, MapPin, Star, ShieldCheck, Briefcase, Clock, GitCompareArrows } from "lucide-react";
import { Badge, Button, cx } from "../ui";
import { formatDistance, inr } from "./bookingStatus";

const priceOf = (p) => p.serviceDetails?.minPrice ?? p.startingPrice ?? null;

/**
 * Compare-friendly provider card: avatar, name, verified badge, rating, price, distance, experience.
 * Props: provider, isFavorite, onToggleFavorite(id), onView(provider), onBook(provider),
 *        bookDisabled, compared, onToggleCompare(provider)
 */
function ProviderCard({ provider, isFavorite, onToggleFavorite, onView, onBook, bookDisabled, compared, onToggleCompare }) {
  const name = provider.businessName || provider.name;
  const price = priceOf(provider);
  const img = provider.businessImages?.[0]?.url || provider.images?.[0]?.url;
  const available = provider.isAvailable !== false;

  return (
    <article className="flex flex-col rounded-card border border-line bg-surface p-4 shadow-xs transition-[box-shadow,border-color] duration-200 hover:border-line-strong hover:shadow-md sm:p-5">
      <div className="flex items-start gap-3.5">
        <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-card bg-brand-soft font-display text-xl font-semibold text-brand-ink">
          {img ? (
            <img src={img} alt="" width="56" height="56" loading="lazy" decoding="async" className="size-full object-cover" />
          ) : (
            (name || "P").charAt(0).toUpperCase()
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="truncate font-display text-lg font-semibold leading-tight text-ink">{name}</h3>
            {provider.isVerified && (
              <Badge tone="success" icon={<ShieldCheck size={12} aria-hidden="true" />}>Verified</Badge>
            )}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-ink-2">
            <span className="inline-flex items-center gap-1 font-medium text-ink">
              <Star size={14} className="fill-sun text-sun" aria-hidden="true" />
              <span className="tnum">{(provider.rating?.average || 0).toFixed(1)}</span>
              <span className="tnum font-normal text-ink-3">({provider.rating?.count || 0})</span>
            </span>
            {provider.businessAddress?.city && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={13} aria-hidden="true" />
                {provider.businessAddress.city}
                {provider.distance != null && <span className="tnum text-ink-3">· {formatDistance(provider.distance)}</span>}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onToggleFavorite?.(provider._id)}
          aria-pressed={!!isFavorite}
          aria-label={isFavorite ? `Remove ${name} from favourites` : `Save ${name} to favourites`}
          className="grid size-10 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-surface-2 hover:text-danger cursor-pointer"
        >
          <Heart size={20} className={isFavorite ? "fill-danger text-danger" : ""} aria-hidden="true" />
        </button>
      </div>

      {provider.description && <p className="mt-3 line-clamp-2 text-sm text-ink-2">{provider.description}</p>}

      <dl className="mt-4 grid grid-cols-3 gap-2 rounded-control bg-surface-2 px-3 py-2.5 text-sm">
        <div>
          <dt className="text-xs text-ink-3">From</dt>
          <dd className="tnum font-semibold text-ink">{price != null ? inr(price) : "On request"}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-xs text-ink-3"><Clock size={11} aria-hidden="true" />Experience</dt>
          <dd className="tnum font-semibold text-ink">{provider.experienceYears ?? 0} yr</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-xs text-ink-3"><Briefcase size={11} aria-hidden="true" />Jobs</dt>
          <dd className="tnum font-semibold text-ink">{provider.totalJobsCompleted ?? 0}</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Badge tone={available ? "success" : "warning"} dot>{available ? "Available" : "Busy"}</Badge>
        {onToggleCompare && (
          <button
            type="button"
            onClick={() => onToggleCompare(provider)}
            aria-pressed={!!compared}
            className={cx(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer",
              compared ? "border-brand bg-brand-soft text-brand-ink" : "border-line-strong text-ink-2 hover:bg-surface-2"
            )}
          >
            <GitCompareArrows size={13} aria-hidden="true" />
            {compared ? "Comparing" : "Compare"}
          </button>
        )}
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => onView?.(provider)}>View</Button>
          <Button size="sm" onClick={() => onBook?.(provider)} disabled={bookDisabled} title={bookDisabled ? "You already have an open booking in this category" : undefined}>
            {bookDisabled ? "Booked" : "Book now"}
          </Button>
        </div>
      </div>
    </article>
  );
}

export default memo(ProviderCard);
