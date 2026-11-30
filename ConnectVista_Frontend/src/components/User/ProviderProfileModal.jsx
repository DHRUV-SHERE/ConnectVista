import { useCallback, useEffect, useState } from "react";
import { Calendar, Clock, Flag, Heart, ImageOff, MapPin, MessageSquare, ShieldCheck, Star } from "lucide-react";
import { serviceAPI } from "../../services/serviceAPI";
import { Badge, Button, EmptyState, Modal, Skeleton, Tabs } from "../ui";
import ReportModal from "../Common/ReportModal";
import Stars from "./Stars";
import { inr } from "./bookingStatus";
import { serviceLabel } from "./serviceLabel";

const TABS = [
  { id: "about", label: "About" },
  { id: "portfolio", label: "Portfolio" },
  { id: "schedule", label: "Availability" },
  { id: "reviews", label: "Reviews" },
];
const cap = (s = "") => s.charAt(0).toUpperCase() + s.slice(1);

function Section({ title, children }) {
  return (
    <section>
      <h3 className="mb-2 font-display text-base font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

export default function ProviderProfileModal({ provider, onClose, onBook, isFavorite, onToggleFavorite, bookDisabled }) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [tab, setTab] = useState("about");
  const [reportTarget, setReportTarget] = useState(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const res = await serviceAPI.getProviderFullDetails(provider._id);
      if (res.success) {
        setData(res.data);
        setStatus("ready");
      } else {
        setData({ provider });
        setStatus("ready");
      }
    } catch (e) {
      console.error("Error fetching provider profile:", e);
      setStatus("error");
    }
  }, [provider]);

  useEffect(() => { load(); }, [load]);

  const profile = data?.provider || provider;
  const services = data?.services;
  const portfolio = data?.portfolio || [];
  const schedule = data?.schedule;
  const reviews = data?.reviews || { items: [], totalCount: 0 };
  const images = portfolio.length
    ? portfolio.map((p) => ({ url: p.imageUrl, caption: p.caption }))
    : (profile.businessImages || profile.images || []).map((i) => ({ url: i.url, caption: i.originalName }));
  const name = profile.businessName || profile.name;
  const id = profile._id || profile.id;

  return (
    <>
    <Modal
      open={!reportTarget}
      onClose={onClose}
      size="xl"
      title={
        <span className="flex flex-wrap items-center gap-2">
          {name}
          {profile.isVerified && <Badge tone="success" icon={<ShieldCheck size={12} aria-hidden="true" />}>Verified</Badge>}
        </span>
      }
      description={undefined}
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => setReportTarget({ type: "provider", id })} iconLeft={<Flag size={16} aria-hidden="true" />}>Report</Button>
          <Button
            variant="secondary"
            onClick={() => onToggleFavorite?.(id)}
            aria-pressed={!!isFavorite}
            iconLeft={<Heart size={16} className={isFavorite ? "fill-danger text-danger" : ""} aria-hidden="true" />}
          >
            {isFavorite ? "Saved" : "Save"}
          </Button>
          <Button onClick={() => onBook?.(profile)} disabled={bookDisabled}>
            {bookDisabled ? "Open booking in this category" : "Book service"}
          </Button>
        </>
      }
    >
      <p className="-mt-1 mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <Star size={15} className="fill-sun text-sun" aria-hidden="true" />
          <span className="tnum font-semibold text-ink">{(profile.rating?.average || 0).toFixed(1)}</span>
          <span className="tnum">({profile.rating?.count || 0} reviews)</span>
        </span>
        {(profile.location?.city || profile.businessAddress?.city) && (
          <span className="inline-flex items-center gap-1.5">
            <MapPin size={15} aria-hidden="true" />
            {profile.location?.city || profile.businessAddress?.city}
          </span>
        )}
      </p>

      <Tabs tabs={TABS} value={tab} onChange={setTab} aria-label="Provider details" />

      <div className="min-h-56 pt-5" role="tabpanel">
        {status === "loading" && (
          <div className="space-y-4" aria-busy="true">
            <Skeleton lines={4} />
            <Skeleton className="h-24 w-full" />
          </div>
        )}

        {status === "error" && (
          <EmptyState
            title="Could not load this profile"
            description="Check your connection and try again."
            action={<Button variant="secondary" onClick={load}>Retry</Button>}
          />
        )}

        {status === "ready" && tab === "about" && (
          <div className="space-y-6">
            <Section title="About">
              <p>{profile.description || "This provider has not added a description yet."}</p>
            </Section>
            {services && (
              <Section title="Services offered">
                <div className="flex flex-wrap gap-2">
                  {services.mainService && <Badge tone="brand">{serviceLabel(services.mainService)}</Badge>}
                  {(services.subServices || []).map((s, i) => <Badge key={i}>{s}</Badge>)}
                </div>
                {services.minPrice != null && (
                  <p className="mt-3 text-sm">
                    Pricing <span className="tnum font-semibold text-ink">{inr(services.minPrice)} – {inr(services.maxPrice)}</span>
                    {services.pricingType && <span className="text-ink-3"> ({services.pricingType})</span>}
                  </p>
                )}
              </Section>
            )}
            <div className="grid gap-6 sm:grid-cols-2">
              <Section title="Languages">
                <div className="flex flex-wrap gap-2">
                  {(profile.languages?.length ? profile.languages : ["English"]).map((l, i) => <Badge key={i}>{l}</Badge>)}
                </div>
              </Section>
              <Section title="Track record">
                <dl className="space-y-1 text-sm">
                  <div className="flex justify-between"><dt>Experience</dt><dd className="tnum font-medium text-ink">{profile.experienceYears || 0} years</dd></div>
                  <div className="flex justify-between"><dt>Jobs completed</dt><dd className="tnum font-medium text-ink">{profile.totalJobsCompleted || 0}</dd></div>
                </dl>
              </Section>
            </div>
          </div>
        )}

        {status === "ready" && tab === "portfolio" &&
          (images.length ? (
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {images.map((img, i) => (
                <li key={i} className="overflow-hidden rounded-card border border-line bg-surface-2">
                  <img src={img.url} alt={img.caption || `Work sample ${i + 1}`} width="320" height="320" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={ImageOff} title="No portfolio yet" description="This provider has not uploaded work samples." />
          ))}

        {status === "ready" && tab === "schedule" &&
          (schedule ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {schedule.responseTime && <Badge tone="brand" icon={<Clock size={12} aria-hidden="true" />}>Responds {schedule.responseTime}</Badge>}
                {schedule.serviceAreaRadius != null && <Badge icon={<MapPin size={12} aria-hidden="true" />}>{schedule.serviceAreaRadius} km service area</Badge>}
                <Badge tone={schedule.isAvailable ? "success" : "warning"} dot>{schedule.isAvailable ? "Available now" : "Currently busy"}</Badge>
              </div>
              {schedule.weeklySchedule && (
                <ul className="divide-y divide-line overflow-hidden rounded-card border border-line">
                  {Object.entries(schedule.weeklySchedule).map(([day, info]) => (
                    <li key={day} className="flex items-center justify-between px-4 py-2.5 text-sm">
                      <span className="font-medium text-ink">{cap(day)}</span>
                      <span className={info.isAvailable ? "tnum text-brand" : "text-ink-3"}>
                        {info.isAvailable ? `${info.startTime} – ${info.endTime}` : "Closed"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <EmptyState icon={Calendar} title="Schedule not shared" description="Book a slot and the provider will confirm the time." />
          ))}

        {status === "ready" && tab === "reviews" &&
          (reviews.items.length ? (
            <ul className="space-y-3">
              {reviews.items.map((r, i) => (
                <li key={i} className="rounded-card border border-line p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-ink">{r.seekerName}</p>
                      <Stars value={r.rating} className="mt-1" />
                    </div>
                    <time className="text-xs text-ink-3" dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleDateString()}</time>
                  </div>
                  {r.reviewText && <p className="mt-2 text-sm">{r.reviewText}</p>}
                  {r.providerReply?.text && (
                    <div className="mt-3 rounded-control bg-surface-2 p-3 text-sm">
                      <p className="mb-0.5 text-xs font-semibold text-brand">Reply from the provider</p>
                      {r.providerReply.text}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={MessageSquare} title="No reviews yet" description="Be the first to book and leave feedback." />
          ))}
      </div>
    </Modal>
    <ReportModal target={reportTarget} onClose={() => setReportTarget(null)} />
    </>
  );
}
