import { memo, useState, useMemo, useCallback, useEffect } from 'react';
import { Star, MessageSquare, Search, RefreshCw, CheckCircle2, AlertCircle, ChevronLeft, ChevronRight, CornerDownRight, Flag } from 'lucide-react';
import toast from 'react-hot-toast';
import { reviewsProviderAPI } from '../../services/providerBookingsAPI';
import { useSocket } from '../../contexts/SocketContext';
import ReportModal from '../../components/Common/ReportModal';
import {
  Button, Input, Select, Textarea, Card, Modal, Skeleton, EmptyState, Tabs, PageHeader, cx,
} from '../../components/ui';

const barTone = (stars) => (stars >= 4 ? 'bg-success' : stars === 3 ? 'bg-warning' : 'bg-danger');

const formatDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const initials = (name) =>
  name ? name.split(' ').filter(Boolean).map((n) => n[0]).join('').toUpperCase().slice(0, 2) : 'C';

function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

function Stars({ value, size = 16 }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          aria-hidden="true"
          className={i <= Math.round(value) ? 'fill-sun text-sun' : 'text-line-strong'}
        />
      ))}
    </span>
  );
}

const ReviewItem = memo(function ReviewItem({ review, onReply, onReport }) {
  const name = review.seekerId?.name || 'Anonymous customer';
  const replied = Boolean(review.providerReply?.text);
  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-brand-ink">
          {initials(review.seekerId?.name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="font-semibold text-ink break-words">{name}</p>
            <time dateTime={review.createdAt} className="text-sm text-ink-3">{formatDate(review.createdAt)}</time>
          </div>
          <div className="mt-1"><Stars value={review.rating} size={15} /></div>
          {review.reviewText && <p className="mt-2 text-ink-2 break-words whitespace-pre-line">{review.reviewText}</p>}

          {replied ? (
            <div className="mt-3 rounded-control bg-surface-2 p-3">
              <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
                <CornerDownRight size={14} aria-hidden="true" className="text-ink-3" />
                Your reply
              </p>
              <p className="mt-1 text-sm text-ink-2 break-words whitespace-pre-line">{review.providerReply.text}</p>
            </div>
          ) : (
            <div className="mt-3">
              <Button size="sm" variant="secondary" iconLeft={<MessageSquare size={15} aria-hidden="true" />} onClick={() => onReply(review)}>
                Reply
              </Button>
              <Button size="sm" variant="ghost" className="ml-2" iconLeft={<Flag size={15} aria-hidden="true" />} onClick={() => onReport(review)}>
                Report
              </Button>
            </div>
          )}
          {replied && (
            <div className="mt-2">
              <Button size="sm" variant="ghost" iconLeft={<Flag size={15} aria-hidden="true" />} onClick={() => onReport(review)}>Report review</Button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
});

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading reviews">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3">
          <Skeleton circle className="size-10 shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton lines={2} />
          </div>
        </div>
      ))}
    </div>
  );
}

const Reviews = () => {
  const { markCategoryAsRead } = useSocket();

  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [pagination, setPagination] = useState(null);
  const [summary, setSummary] = useState(null);
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const [view, setView] = useState('all'); // all | needs-reply
  const [ratingFilter, setRatingFilter] = useState(0); // 0 = any
  const [search, setSearch] = useState('');
  const query = useDebounced(search, 300);

  const [replyTarget, setReplyTarget] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    markCategoryAsRead('review');
  }, [markCategoryAsRead]);

  const fetchReviews = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const response = await reviewsProviderAPI.mine({
        page,
        limit: 10,
        sort,
        rating: ratingFilter || undefined,
        needsReply: view === 'needs-reply' ? 'true' : undefined,
      });
      if (response.success) {
        setReviews(response.data.reviews || []);
        setPagination(response.data.pagination);
        if (response.data.summary) setSummary(response.data.summary);
      } else {
        setError(true);
      }
    } catch (err) {
      console.error('Error fetching reviews:', err);
      toast.error('Failed to load reviews');
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [page, sort, ratingFilter, view]);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  const stats = useMemo(() => {
    const total = summary?.total || 0;
    const breakdown = [5, 4, 3, 2, 1].map((stars) => {
      const count = summary?.distribution?.[stars] || 0;
      return { stars, count, percentage: total > 0 ? Math.round((count / total) * 100) : 0 };
    });
    return { average: Number(summary?.average) || 0, total, breakdown, responseRate: summary?.responseRate ?? 0, needsReply: summary?.needsReplyCount ?? 0 };
  }, [summary]);

  // the API has no text search: this only narrows the page already loaded
  const filtered = useMemo(() => {
    if (!query) return reviews;
    const q = query.toLowerCase();
    return reviews.filter((r) => r.seekerId?.name?.toLowerCase().includes(q) || r.reviewText?.toLowerCase().includes(q));
  }, [reviews, query]);

  const openReply = useCallback((review) => {
    setReplyTarget(review);
    setReplyText('');
  }, []);

  const closeReply = useCallback(() => {
    if (!posting) setReplyTarget(null);
  }, [posting]);

  const submitReply = async () => {
    if (!replyText.trim()) {
      toast.error('Please write a reply before posting.');
      return;
    }
    try {
      setPosting(true);
      const response = await reviewsProviderAPI.reply(replyTarget._id, replyText.trim());
      if (response.success) {
        toast.success('Reply posted successfully!');
        setReplyTarget(null);
        setReplyText('');
        fetchReviews();
      }
    } catch (err) {
      console.error('Error replying to review:', err);
      toast.error(err.response?.data?.message || 'Failed to post reply');
    } finally {
      setPosting(false);
    }
  };

  const tabs = [
    { id: 'all', label: 'All reviews', count: summary?.total },
    { id: 'needs-reply', label: 'Needs reply', count: summary?.needsReplyCount },
  ];
  const hasFilters = view !== 'all' || ratingFilter || query;

  return (
    <div>
      <PageHeader
        title="Reviews & ratings"
        description="See what customers say and reply to build trust."
        actions={
          <Button variant="secondary" size="sm" onClick={fetchReviews} disabled={loading}
            iconLeft={<RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin' : ''} />}>
            Refresh
          </Button>
        }
      />

      <Card className="mb-6">
        <div className="grid gap-6 md:grid-cols-[minmax(0,13rem)_1fr] md:gap-10">
          <div className="flex items-center gap-4 md:flex-col md:items-start md:gap-2">
            <p className="tnum font-display text-5xl font-semibold leading-none text-ink">
              {stats.total ? stats.average.toFixed(1) : '0.0'}
            </p>
            <div>
              <Stars value={stats.average} size={18} />
              <p className="mt-1 text-sm text-ink-2 tnum">{stats.total} {stats.total === 1 ? 'review' : 'reviews'}</p>
              <p className="mt-0.5 text-sm text-ink-2 tnum">{stats.responseRate}% replied</p>
            </div>
          </div>
          <div role="group" aria-label="Filter by rating" className="flex flex-col gap-1">
            {stats.breakdown.map((b) => {
              const active = ratingFilter === b.stars;
              return (
                <button
                  key={b.stars}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${b.stars} stars, ${b.count} reviews, ${b.percentage} percent`}
                  onClick={() => { setRatingFilter(active ? 0 : b.stars); setPage(1); }}
                  className={cx(
                    'flex items-center gap-3 rounded-control px-2 py-1.5 text-left cursor-pointer transition-colors hover:bg-surface-2',
                    active && 'bg-brand-soft hover:bg-brand-soft'
                  )}
                >
                  <span className="flex w-8 shrink-0 items-center gap-1 text-sm font-medium text-ink tnum">
                    {b.stars}<Star size={13} aria-hidden="true" className="fill-sun text-sun" />
                  </span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                    <span className={cx('block h-full rounded-full transition-[width] duration-500', barTone(b.stars))} style={{ width: `${b.percentage}%` }} />
                  </span>
                  <span className="w-14 shrink-0 text-right text-sm text-ink-2 tnum">{b.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      <Card padding="none">
        <div className="flex flex-col gap-4 p-4 sm:p-5 pb-0 sm:pb-0">
          <Tabs tabs={tabs} value={view} onChange={(id) => { setView(id); setPage(1); }} aria-label="Review views" />
          <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center">
            <Input
              type="search"
              aria-label="Search reviews"
              placeholder="Search this page by customer or text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              iconLeft={<Search size={18} aria-hidden="true" />}
              wrapperClassName="flex-1"
            />
            {ratingFilter ? (
              <Button variant="soft" size="sm" onClick={() => { setRatingFilter(0); setPage(1); }}
                iconLeft={<Star size={14} aria-hidden="true" className="fill-current" />}>
                {ratingFilter} stars only. Clear
              </Button>
            ) : (
              <p className="text-sm text-ink-3">Tip: select a rating bar to filter.</p>
            )}
            <Select aria-label="Sort reviews" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} wrapperClassName="sm:w-44" className="h-9! text-sm">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="rating-high">Highest rated</option>
              <option value="rating-low">Lowest rated</option>
            </Select>
          </div>
        </div>

        <div className="border-t border-line p-4 sm:p-5">
          {loading ? (
            <ListSkeleton />
          ) : error ? (
            <EmptyState
              icon={AlertCircle}
              title="Could not load reviews"
              description="Check your connection and try again."
              action={<Button onClick={fetchReviews} iconLeft={<RefreshCw size={16} aria-hidden="true" />}>Retry</Button>}
              className="border-0 py-10"
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={hasFilters ? Search : MessageSquare}
              title={hasFilters ? 'No reviews match' : 'No reviews yet'}
              description={hasFilters ? 'Try a different filter or search term.' : 'Reviews appear here after customers rate completed jobs.'}
              action={hasFilters ? (
                <Button variant="secondary" onClick={() => { setView('all'); setRatingFilter(0); setSearch(''); setPage(1); }}>Clear filters</Button>
              ) : null}
              className="border-0 py-10"
            />
          ) : (
            <ul className="divide-y divide-line">
              {filtered.map((r) => <ReviewItem key={r._id} review={r} onReply={openReply} onReport={(rv) => setReportTarget({ type: 'review', id: rv._id })} />)}
            </ul>
          )}

          {!loading && !error && pagination && pagination.totalPages > 1 && (
            <nav aria-label="Reviews pages" className="mt-6 flex items-center justify-center gap-3">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}
                iconLeft={<ChevronLeft size={16} aria-hidden="true" />}>Previous</Button>
              <span className="text-sm text-ink-2 tnum" aria-live="polite">Page {page} of {pagination.totalPages}</span>
              <Button variant="secondary" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}
                iconRight={<ChevronRight size={16} aria-hidden="true" />}>Next</Button>
            </nav>
          )}
        </div>
      </Card>

      <Modal
        open={Boolean(replyTarget)}
        onClose={closeReply}
        title="Reply to review"
        description={replyTarget ? `${replyTarget.seekerId?.name || 'Customer'} rated you ${replyTarget.rating} out of 5.` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={closeReply} disabled={posting}>Cancel</Button>
            <Button onClick={submitReply} loading={posting} iconLeft={<CheckCircle2 size={16} aria-hidden="true" />}>Post reply</Button>
          </>
        }
      >
        {replyTarget?.reviewText && (
          <blockquote className="mb-4 rounded-control bg-surface-2 p-3 text-sm text-ink-2 break-words">{replyTarget.reviewText}</blockquote>
        )}
        <Textarea
          label="Your reply"
          placeholder="Thank the customer and address any concerns professionally."
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          rows={4}
        />
      </Modal>
      <ReportModal target={reportTarget} onClose={() => setReportTarget(null)} />
    </div>
  );
};

export default Reviews;
