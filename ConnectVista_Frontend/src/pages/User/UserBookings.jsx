import SEO from "../../components/SEO";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, CalendarClock, CalendarX, Check, Flag, ChevronLeft, ChevronRight, Clock, MapPin, MessageSquare, Receipt, RefreshCw, Search, ShieldCheck, Star, X, XCircle } from "lucide-react";
import toast from "react-hot-toast";
import { serviceAPI } from "../../services/serviceAPI";
import { useSocket } from "../../contexts/SocketContext";
import ReviewModal from "../../components/User/ReviewModal";
import ReportModal from "../../components/Common/ReportModal";
import Stars from "../../components/User/Stars";
import BookingCharges from "../../components/Billing/BookingCharges";
import { formatDate, formatTime, inr, statusInfo } from "../../components/User/bookingStatus";
import { useDebouncedValue } from "../../components/User/hooks";
import { Badge, Button, EmptyState, Input, Modal, PageHeader, Skeleton, Tabs, Textarea, cx } from "../../components/ui";

const TABS = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "accepted", label: "Accepted" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
];

const shortDate = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Status history from the API; older bookings without it fall back to createdAt / completedAt. */
function historyOf(booking) {
  if (Array.isArray(booking.statusHistory) && booking.statusHistory.length) return booking.statusHistory;
  const list = [{ status: "pending", at: booking.createdAt, by: "seeker" }];
  if (booking.status !== "pending") list.push({ status: booking.status, at: booking.completedAt || booking.updatedAt, by: "system" });
  return list;
}

const STEP_OF = { pending: 0, accepted: 1, confirmed: 1, "in-progress": 2, completed: 3 };

/** Progress timeline driven by real statusHistory timestamps. */
function Timeline({ booking }) {
  const history = historyOf(booking);
  const atOf = (...statuses) => history.find((h) => statuses.includes(h.status))?.at;
  const terminalBad = booking.status === "cancelled" || booking.status === "rejected";
  const steps = terminalBad
    ? [
        { label: "Requested", at: atOf("pending") || booking.createdAt },
        { label: booking.status === "rejected" ? "Rejected" : "Cancelled", at: [...history].reverse().find((h) => h.status === booking.status)?.at, bad: true },
      ]
    : [
        { label: "Requested", at: atOf("pending") || booking.createdAt },
        { label: "Accepted", at: atOf("accepted", "confirmed") },
        { label: "In progress", at: atOf("in-progress") },
        { label: "Completed", at: atOf("completed") || booking.completedAt },
      ];
  const current = terminalBad ? 1 : STEP_OF[booking.status] ?? 0;

  return (
    <div>
      <ol className="grid gap-0" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Booking progress">
        {steps.map((s, i) => {
          const done = i <= current;
          return (
            <li key={s.label} className="relative flex flex-col items-center text-center" aria-current={i === current ? "step" : undefined}>
              {i > 0 && <span aria-hidden="true" className={cx("absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2", done ? (s.bad ? "bg-danger" : "bg-brand-solid") : "bg-line")} />}
              <span className={cx("relative z-10 grid size-6 place-items-center rounded-full border-2", done ? (s.bad ? "border-danger bg-surface text-danger" : "border-brand-solid bg-brand-solid text-on-brand") : "border-line-strong bg-surface text-transparent")}>
                {s.bad ? <X size={12} aria-hidden="true" /> : <Check size={12} aria-hidden="true" />}
              </span>
              <span className={cx("mt-1.5 text-xs font-medium", done ? "text-ink" : "text-ink-3")}>{s.label}</span>
              {s.at && done && <span className="tnum text-[0.7rem] text-ink-3">{shortDate(s.at)}</span>}
            </li>
          );
        })}
      </ol>
      {history.some((h) => h.note) && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-xs font-medium text-brand hover:underline">Activity log</summary>
          <ul className="mt-2 space-y-1.5 border-l-2 border-line pl-3">
            {history.map((h, i) => (
              <li key={`${h.at}-${i}`} className="text-ink-2">
                <time className="tnum text-xs text-ink-3" dateTime={h.at}>{h.at ? new Date(h.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""}</time>
                <span className="ml-2">{h.note || statusInfo(h.status).label}</span>
                {h.by && <span className="ml-1 text-xs text-ink-3">({h.by})</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

const BookingCard = memo(function BookingCard({ booking, review, cancelling, onChat, onReview, onCancel, onReschedule, onReport }) {
  const status = statusInfo(booking.status);
  const provider = booking.providerId;
  const name = provider?.businessName || provider?.name || "Service provider";
  const canChat = ["pending", "accepted", "confirmed", "in-progress"].includes(booking.status);
  const canCancel = booking.status === "pending" || booking.status === "accepted";
  const canReschedule = canCancel;
  const canReport = booking.status !== "pending";
  const rr = booking.rescheduleRequest;
  const rrPending = rr?.status === "pending" && booking.status === "accepted";

  return (
    <article className="rounded-card border border-line bg-surface p-4 shadow-xs sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-card bg-brand-soft font-display text-lg font-semibold text-brand-ink" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
          <div className="min-w-0">
            <h3 className="flex items-center gap-1.5 font-display text-lg font-semibold leading-tight text-ink">
              <span className="truncate">{name}</span>
              {provider?.isVerified && <ShieldCheck size={16} className="shrink-0 text-success" aria-label="Verified provider" />}
            </h3>
            {booking.serviceId?.name && <p className="truncate text-sm text-ink-2">{booking.serviceId.name}</p>}
          </div>
        </div>
        <Badge tone={status.tone} dot>{status.label}</Badge>
      </header>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-ink-3">Date</dt><dd className="font-medium text-ink">{formatDate(booking.bookingDate)}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs text-ink-3"><Clock size={11} aria-hidden="true" />Time</dt><dd className="tnum font-medium text-ink">{formatTime(booking.bookingTime)}</dd></div>
        <div className="col-span-2 sm:col-span-1"><dt className="text-xs text-ink-3">Amount</dt><dd className="tnum font-display text-lg font-semibold text-ink">{inr(booking.totalPrice)}</dd></div>
      </dl>

      <details className="group mt-3">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-control px-1 py-1 text-sm font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand">
          <Receipt size={15} aria-hidden="true" />View charges
        </summary>
        <div className="mt-2">
          <BookingCharges booking={booking} role="seeker" />
          {booking.invoiceId && <Link to="/user/invoices" className="mt-2 inline-block text-sm font-medium text-brand hover:underline">Open invoice</Link>}
        </div>
      </details>

      {booking.serviceAddress?.street && (
        <p className="mt-3 flex items-start gap-2 rounded-control bg-surface-2 px-3 py-2 text-sm text-ink-2">
          <MapPin size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          {[booking.serviceAddress.street, booking.serviceAddress.city, booking.serviceAddress.state].filter(Boolean).join(", ")}
        </p>
      )}

      {rrPending && (
        <p role="status" className="mt-3 flex items-start gap-2 rounded-control bg-warning-soft px-3 py-2.5 text-sm text-warning">
          <CalendarClock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span><span className="font-semibold">Reschedule requested, waiting for the provider.</span> Proposed: {formatDate(rr.proposedDate)} at {formatTime(rr.proposedTime)}. Your current slot stays until they respond.</span>
        </p>
      )}
      {rr?.status === "rejected" && booking.status === "accepted" && (
        <p className="mt-3 flex items-start gap-2 rounded-control bg-surface-2 px-3 py-2.5 text-sm text-ink-2">
          <XCircle size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          <span>Your last reschedule request was declined{rr.responseNote ? `: ${rr.responseNote}` : "."} The original slot still applies.</span>
        </p>
      )}
      {rr?.status === "accepted" && booking.status === "accepted" && rr.respondedAt && (
        <p className="mt-3 flex items-start gap-2 rounded-control bg-success-soft px-3 py-2.5 text-sm text-success">
          <Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>Reschedule accepted. Moved from {formatDate(rr.previousDate)} {formatTime(rr.previousTime)}.</span>
        </p>
      )}

      <div className="mt-5 border-t border-line pt-5"><Timeline booking={booking} /></div>

      {(booking.status === "rejected" || booking.status === "cancelled") && (booking.rejectionReason || booking.cancellationReason) && (
        <p className="mt-4 flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger">
          <XCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span><span className="font-semibold">{booking.status === "rejected" ? "Rejected" : "Cancelled"}:</span> {booking.rejectionReason || booking.cancellationReason}</span>
        </p>
      )}

      {(canChat || canCancel || canReschedule || canReport || (booking.status === "completed" && !booking.isReviewed)) && (
        <div className="mt-5 flex flex-wrap gap-2">
          {canChat && <Button size="sm" variant="secondary" onClick={() => onChat(booking._id)} iconLeft={<MessageSquare size={15} aria-hidden="true" />}>Message</Button>}
          {booking.status === "completed" && !booking.isReviewed && <Button size="sm" onClick={() => onReview(booking)} iconLeft={<Star size={15} aria-hidden="true" />}>Rate experience</Button>}
          {canReschedule && <Button size="sm" variant="secondary" onClick={() => onReschedule(booking)} iconLeft={<CalendarClock size={15} aria-hidden="true" />}>{rrPending ? "Change request" : "Reschedule"}</Button>}
          {canReport && <Button size="sm" variant="ghost" onClick={() => onReport(booking)} iconLeft={<Flag size={15} aria-hidden="true" />}>Report a problem</Button>}
          {canCancel && <Button size="sm" variant="ghost" className="ml-auto text-danger hover:!bg-danger-soft" loading={cancelling} onClick={() => onCancel(booking)}>Cancel booking</Button>}
        </div>
      )}

      {booking.isReviewed && review && (
        <div className="mt-5 rounded-control bg-surface-2 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-medium text-ink"><Stars value={review.rating} />Your review</span>
            <time className="text-xs text-ink-3" dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
          </div>
          {review.reviewText && <p className="mt-2 text-sm text-ink-2">{review.reviewText}</p>}
          {review.providerReply?.text && (
            <div className="mt-3 rounded-control bg-surface p-3 text-sm">
              <p className="mb-0.5 text-xs font-semibold text-brand">Reply from {name}</p>
              <p className="text-ink-2">{review.providerReply.text}</p>
            </div>
          )}
        </div>
      )}
    </article>
  );
});

const UserBookings = () => {
  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search, 350).trim();
  const [reschedTarget, setReschedTarget] = useState(null);
  const [resched, setResched] = useState({ date: "", time: "", reason: "" });
  const [reschedBusy, setReschedBusy] = useState(false);
  const [reschedError, setReschedError] = useState("");
  const [state, setState] = useState({ status: "loading", items: [], pagination: null });
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(null);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviews, setReviews] = useState({});
  const dismissedReview = useRef(new Set());
  const requested = useRef(new Set());
  const { subscribe } = useSocket();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const fetchBookings = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading" }));
    try {
      const res = await serviceAPI.getSeekerBookings({ status: activeTab === "all" ? undefined : activeTab, page, limit: 10, search: query || undefined });
      if (!res.success) throw new Error(res.message);
      setState({ status: "ready", items: res.data.bookings || [], pagination: res.data.pagination });
    } catch (e) {
      console.error("Error fetching bookings:", e);
      setState({ status: "error", items: [], pagination: null });
    }
  }, [activeTab, page, query]);

  useEffect(() => { fetchBookings(); }, [fetchBookings]);

  // Load the review text for reviewed bookings (once per booking).
  useEffect(() => {
    state.items.forEach((b) => {
      if (!b.isReviewed || requested.current.has(b._id)) return;
      requested.current.add(b._id);
      serviceAPI.getReviewByBooking(b._id).then((r) => r.success && setReviews((p) => ({ ...p, [b._id]: r.data }))).catch(() => {});
    });
  }, [state.items]);

  // Open the review dialog only when the user asked for it (?review=<bookingId>); otherwise a banner offers it.
  useEffect(() => {
    const wanted = searchParams.get("review");
    if (!wanted || state.status !== "ready" || reviewTarget) return;
    const target = state.items.find((b) => b._id === wanted && b.status === "completed" && !b.isReviewed);
    if (target && !dismissedReview.current.has(target._id)) setReviewTarget(target);
  }, [state, reviewTarget, searchParams]);

  const awaitingReview = state.items.filter((b) => b.status === "completed" && !b.isReviewed);

  useEffect(() => {
    const offs = [
      subscribe("booking:accepted", () => fetchBookings()),
      subscribe("booking:rejected", () => fetchBookings()),
      subscribe("booking:reschedule-accepted", () => fetchBookings()),
      subscribe("booking:reschedule-rejected", () => fetchBookings()),
      subscribe("booking:started", () => fetchBookings()),
      subscribe("booking:completed", () => fetchBookings()),
      subscribe("socket:reconnected", () => fetchBookings()),
    ];
    return () => offs.forEach((off) => off());
  }, [subscribe, fetchBookings]);

  const confirmCancel = async () => {
    const reason = cancelReason.trim();
    if (!reason) return;
    const id = cancelTarget._id;
    setCancelling(id);
    try {
      const res = await serviceAPI.cancelBooking(id, reason);
      if (res.success) {
        toast.success("Booking cancelled");
        setCancelTarget(null);
        setCancelReason("");
        fetchBookings();
      } else toast.error(res.message || "Failed to cancel booking");
    } catch (e) {
      toast.error(e.response?.data?.message || "Failed to cancel booking");
    } finally {
      setCancelling(null);
    }
  };

  const openReschedule = useCallback((b) => {
    const pad = (n) => String(n).padStart(2, "0");
    const pendingReq = b.rescheduleRequest?.status === "pending" && b.status === "accepted";
    const d = new Date(pendingReq ? b.rescheduleRequest.proposedDate : b.bookingDate);
    setResched({ date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: (pendingReq ? b.rescheduleRequest.proposedTime : b.bookingTime) || "", reason: "" });
    setReschedError("");
    setReschedTarget(b);
  }, []);

  const submitReschedule = async (e) => {
    e.preventDefault();
    if (!resched.date || !resched.time) { setReschedError("Choose a date and a time."); return; }
    setReschedBusy(true);
    setReschedError("");
    try {
      const res = await serviceAPI.rescheduleBooking(reschedTarget._id, { bookingDate: resched.date, bookingTime: resched.time, reason: resched.reason.trim() });
      if (!res.success) throw new Error(res.message);
      toast.success(res.rescheduleApplied ? "Booking moved to the new time" : "Request sent. The provider needs to approve the new time.");
      setReschedTarget(null);
      fetchBookings();
    } catch (err) {
      setReschedError(err.response?.data?.message || err.message || "Could not reschedule");
    } finally {
      setReschedBusy(false);
    }
  };

  const closeReview = useCallback(() => {
    setReviewTarget((t) => { if (t) dismissedReview.current.add(t._id); return null; });
  }, []);
  const onChat = useCallback((id) => navigate(`/user/chat/${id}`), [navigate]);
  const onCancel = useCallback((b) => { setCancelReason(""); setCancelTarget(b); }, []);

  const visible = state.items;
  const pag = state.pagination;

  return (
    <div className="container-page max-w-4xl py-6 sm:py-10">
      <SEO title="My bookings" noindex />
      <PageHeader
        title="My bookings"
        description="Track requests, message providers and leave feedback."
        actions={<Button variant="secondary" onClick={fetchBookings} disabled={state.status === "loading"} iconLeft={<RefreshCw size={16} className={state.status === "loading" ? "animate-spin" : ""} aria-hidden="true" />}>Refresh</Button>}
      />

      {state.status === "ready" && awaitingReview.length > 0 && (
        <div role="status" className="mb-5 flex flex-col gap-3 rounded-card border border-line bg-brand-soft px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm font-medium text-brand-ink"><Star size={16} aria-hidden="true" />{awaitingReview.length === 1 ? "1 completed booking is waiting for your review." : `${awaitingReview.length} completed bookings are waiting for your review.`}</p>
          <Button size="sm" onClick={() => setReviewTarget(awaitingReview[0])}>Leave a review</Button>
        </div>
      )}

      <div className="mb-6 space-y-4">
        <Input aria-label="Search bookings" type="search" placeholder="Search by provider name or booking ID" value={search} onChange={(e) => setSearch(e.target.value)} iconLeft={<Search size={17} aria-hidden="true" />} />
        <Tabs tabs={TABS} value={activeTab} onChange={(id) => { setActiveTab(id); setPage(1); }} aria-label="Booking status" />
      </div>

      {state.status === "loading" && (
        <div className="space-y-4" aria-busy="true">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-64 w-full !rounded-card" />)}
        </div>
      )}

      {state.status === "error" && (
        <EmptyState icon={AlertCircle} title="Could not load your bookings" description="Check your connection and try again." action={<Button onClick={fetchBookings}>Retry</Button>} />
      )}

      {state.status === "ready" && visible.length === 0 && (
        <EmptyState
          icon={CalendarX}
          title={query ? "No matching bookings" : "No bookings here yet"}
          description={query ? "Try a different provider name or booking ID." : activeTab === "all" ? "When you book a provider, you can follow it from here." : "Nothing in this status right now."}
          action={!query && <Button as={Link} to="/user/services">Find a service</Button>}
        />
      )}

      {state.status === "ready" && visible.length > 0 && (
        <ul className="space-y-4">
          {visible.map((b) => (
            <li key={b._id}>
              <BookingCard booking={b} review={reviews[b._id]} cancelling={cancelling === b._id} onChat={onChat} onReview={setReviewTarget} onCancel={onCancel} onReschedule={openReschedule} onReport={(bk) => setReportTarget({ type: "booking", id: bk._id })} />
            </li>
          ))}
        </ul>
      )}

      {pag && pag.totalPages > 1 && (
        <nav aria-label="Pagination" className="mt-8 flex items-center justify-center gap-3">
          <Button variant="secondary" size="sm" disabled={page === 1 || state.status === "loading"} onClick={() => setPage((p) => Math.max(1, p - 1))} iconLeft={<ChevronLeft size={16} aria-hidden="true" />}>Previous</Button>
          <span className="tnum text-sm text-ink-2">Page {page} of {pag.totalPages}</span>
          <Button variant="secondary" size="sm" disabled={page === pag.totalPages || state.status === "loading"} onClick={() => setPage((p) => Math.min(pag.totalPages, p + 1))} iconRight={<ChevronRight size={16} aria-hidden="true" />}>Next</Button>
        </nav>
      )}

      <Modal
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        size="sm"
        title="Cancel this booking?"
        description="Let the provider know why. This cannot be undone."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelTarget(null)}>Keep booking</Button>
            <Button variant="danger" onClick={confirmCancel} loading={!!cancelling} disabled={!cancelReason.trim()}>Cancel booking</Button>
          </>
        }
      >
        <Textarea label="Reason" rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="For example: plans changed" />
      </Modal>

      <Modal
        open={!!reschedTarget}
        onClose={() => setReschedTarget(null)}
        size="sm"
        title="Propose a new time"
        description={reschedTarget?.status === "pending" ? "The new slot applies right away. The provider still needs to accept your booking." : "The provider has to approve this. Your current slot stays until they do."}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReschedTarget(null)}>Close</Button>
            <Button type="submit" form="reschedule-form" loading={reschedBusy}>{reschedTarget?.status === "pending" ? "Move booking" : "Send request"}</Button>
          </>
        }
      >
        <form id="reschedule-form" onSubmit={submitReschedule} noValidate className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="New date" type="date" required min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)} value={resched.date} onChange={(e) => setResched((r) => ({ ...r, date: e.target.value }))} />
            <Input label="New time" type="time" required value={resched.time} onChange={(e) => setResched((r) => ({ ...r, time: e.target.value }))} />
          </div>
          <Textarea label="Reason (optional)" rows={2} maxLength={500} value={resched.reason} onChange={(e) => setResched((r) => ({ ...r, reason: e.target.value }))} />
          {reschedError && <p role="alert" className="flex items-start gap-2 text-sm text-danger"><AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{reschedError}</p>}
        </form>
      </Modal>

      <ReportModal target={reportTarget} onClose={() => setReportTarget(null)} />
      <ReviewModal isOpen={!!reviewTarget} onClose={closeReview} booking={reviewTarget} onSuccess={fetchBookings} />
    </div>
  );
};

export default UserBookings;
