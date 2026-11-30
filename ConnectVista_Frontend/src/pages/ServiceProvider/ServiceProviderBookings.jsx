import { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Calendar, Clock, CheckCircle2, IndianRupee, Search, RefreshCw, AlertCircle, ChevronLeft, ChevronRight,
  List, CalendarDays, CalendarX,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AnimatePresence } from 'framer-motion';
import { serviceAPI } from '../../services/serviceAPI';
import { providerBookingsAPI } from '../../services/providerBookingsAPI';
import { walletAPI } from '../../services/walletAPI';
import { sendBookingStatusUpdateEmail } from '../../services/emailService';
import { useSocket } from '../../contexts/SocketContext';
import InvoiceBuilder from '../../components/ServiceProvider/InvoiceBuilder';
import BookingsCalendar from '../../components/ServiceProvider/BookingsCalendar';
import BookingDetailModal, { RescheduleModal } from '../../components/ServiceProvider/BookingDetailModal';
import { BookingCard, BookingRow } from '../../components/ServiceProvider/BookingsParts';
import {
  Button, Input, Textarea, Card, Modal, Skeleton, EmptyState, Tabs, PageHeader, StatCard,
} from '../../components/ui';

function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

const DIALOGS = {
  accept: {
    title: 'Accept booking',
    description: 'The customer will be notified that you accepted this request.',
    confirm: 'Accept booking',
    variant: 'primary',
  },
  reject: {
    title: 'Reject booking',
    description: 'Tell the customer why you cannot take this booking.',
    confirm: 'Reject booking',
    variant: 'danger',
    reason: 'Reason for rejection',
  },
  cancel: {
    title: 'Cancel booking',
    description: 'The customer will be notified. Please give a reason.',
    confirm: 'Cancel booking',
    variant: 'danger',
    reason: 'Reason for cancellation',
  },
};

const STATUS_QUERY = {
  all: undefined,
  pending: 'pending',
  accepted: 'accepted,confirmed',
  'in-progress': 'in-progress',
  completed: 'completed',
  cancelled: 'cancelled',
};

const STATUS_LABEL = { accept: 'Accepted', reject: 'Rejected', cancel: 'Cancelled' };

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading bookings">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 rounded-card border border-line p-4">
          <Skeleton circle className="size-10 shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-56 max-w-full" />
          </div>
          <Skeleton className="hidden h-8 w-24 sm:block" />
        </div>
      ))}
    </div>
  );
}

const ServiceProviderBookings = () => {
  const { subscribe, markCategoryAsRead, socket } = useSocket();

  const [view, setView] = useState('list');
  const [activeTab, setActiveTab] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [stats, setStats] = useState(null);
  const [pagination, setPagination] = useState(null);
  const [actionLoading, setActionLoading] = useState(null);

  const [search, setSearch] = useState('');
  const query = useDebounced(search, 300);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [calRange, setCalRange] = useState(null); // { from, to } of the visible month
  const [calBookings, setCalBookings] = useState([]);
  const [calLoading, setCalLoading] = useState(false);
  const [calError, setCalError] = useState(false);

  const [dialog, setDialog] = useState(null); // { type, id }
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  const [detailId, setDetailId] = useState(null);
  const [rescheduleId, setRescheduleId] = useState(null);
  const [invoiceBooking, setInvoiceBooking] = useState(null);
  const [walletBalance, setWalletBalance] = useState(0);

  useEffect(() => {
    markCategoryAsRead('booking');
  }, [markCategoryAsRead]);

  const fetchWallet = useCallback(async () => {
    try {
      const response = await walletAPI.getWalletDetails();
      if (response.success) setWalletBalance(response.data.walletBalance);
    } catch (err) {
      console.error('Error fetching wallet:', err);
    }
  }, []);

  useEffect(() => {
    fetchWallet();
  }, [fetchWallet]);

  const fetchBookings = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const response = await providerBookingsAPI.list({
        status: STATUS_QUERY[activeTab],
        from: dateFrom,
        to: dateTo,
        search: query.trim(),
        page,
        limit: 10,
      });
      if (response.success) {
        setBookings(response.data.bookings || []);
        if (response.data.stats) setStats(response.data.stats);
        setPagination(response.data.pagination);
      } else {
        setError(true);
      }
    } catch (err) {
      console.error('Error fetching bookings:', err);
      toast.error('Failed to load bookings');
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [activeTab, page, dateFrom, dateTo, query]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  // Calendar fetches only the visible month (server-side from/to), up to 100 per page
  const fetchCalendar = useCallback(async () => {
    if (!calRange) return;
    try {
      setCalLoading(true);
      setCalError(false);
      let p = 1;
      let all = [];
      let totalPages = 1;
      do {
        const response = await providerBookingsAPI.list({ from: calRange.from, to: calRange.to, search: query.trim(), page: p, limit: 100 });
        if (!response.success) throw new Error('failed');
        all = all.concat(response.data.bookings || []);
        totalPages = response.data.pagination?.totalPages || 1;
        p += 1;
      } while (p <= totalPages && p <= 5);
      setCalBookings(all);
    } catch (err) {
      console.error('Error fetching calendar bookings:', err);
      toast.error('Failed to load calendar');
      setCalError(true);
    } finally {
      setCalLoading(false);
    }
  }, [calRange, query]);

  useEffect(() => {
    if (view === 'calendar') fetchCalendar();
  }, [view, fetchCalendar]);

  const refreshAll = useCallback(() => {
    fetchBookings();
    if (view === 'calendar') fetchCalendar();
  }, [fetchBookings, fetchCalendar, view]);

  useEffect(() => {
    // toasts come from SocketContext (one per notification); the page only refreshes its data
    const offNew = subscribe('booking:new', refreshAll);
    const offCancelled = subscribe('booking:cancelled', refreshAll);
    const offRescheduled = subscribe('booking:rescheduled', refreshAll);
    const offResync = subscribe('socket:reconnected', refreshAll);
    return () => {
      offNew();
      offCancelled();
      offRescheduled();
      offResync();
    };
  }, [subscribe, refreshAll]);

  // Seeker asked to move the slot. SocketContext does not forward this event, so listen on the raw socket.
  useEffect(() => {
    if (!socket) return undefined;
    const onResched = (data) => {
      if (data?.rescheduleStatus === 'pending') {
        toast('A customer requested to reschedule a booking', { duration: 6000 });
      } else {
        toast('A customer changed their booking time');
      }
      refreshAll();
    };
    socket.on('booking:rescheduled', onResched);
    return () => socket.off('booking:rescheduled', onResched);
  }, [socket, refreshAll]);

  /* ---------- actions ---------- */

  const notifySeeker = useCallback(async (booking, status) => {
    try {
      const seekerEmail = booking.seekerId?.userId?.email;
      if (!seekerEmail) return;
      await sendBookingStatusUpdateEmail({
        seeker_name: booking.seekerId?.name,
        seeker_email: seekerEmail,
        provider_name: booking.providerId?.businessName || booking.providerId?.name,
        status,
        booking_date: new Date(booking.bookingDate).toLocaleDateString(),
        booking_time: booking.bookingTime,
        view_booking_link: `${window.location.origin}/user/bookings`,
      });
    } catch (emailError) {
      console.error('Failed to send status email:', emailError);
    }
  }, []);

  const openAccept = useCallback((id) => { setDialog({ type: 'accept', id }); setReason(''); setReasonError(''); }, []);
  const openReject = useCallback((id) => { setDialog({ type: 'reject', id }); setReason(''); setReasonError(''); }, []);
  const openCancel = useCallback((id) => { setDialog({ type: 'cancel', id }); setReason(''); setReasonError(''); }, []);
  const openComplete = useCallback((booking) => setInvoiceBooking(booking), []);
  const closeDetail = useCallback(() => setDetailId(null), []);
  const closeReschedule = useCallback(() => setRescheduleId(null), []);
  const openDetail = useCallback((id) => setDetailId(id), []);
  const openReschedule = useCallback((id) => setRescheduleId(id), []);

  const startJob = useCallback(async (id) => {
    try {
      setActionLoading(id);
      const res = await providerBookingsAPI.start(id);
      if (res.success) {
        toast.success('Job started.');
        refreshAll();
      } else toast.error(res.message || 'Could not start job');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not start job');
    } finally {
      setActionLoading(null);
    }
  }, [refreshAll]);

  const respondReschedule = useCallback(async (id, action, note) => {
    try {
      setActionLoading(id);
      const res = await providerBookingsAPI.respondReschedule(id, action, note);
      if (res.success) {
        toast.success(action === 'accept' ? 'New time accepted. Customer notified.' : 'Reschedule declined. Customer notified.');
        setRescheduleId(null);
        refreshAll();
      } else toast.error(res.message || 'Could not respond');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not respond');
    } finally {
      setActionLoading(null);
    }
  }, [refreshAll]);

  const closeDialog = useCallback(() => {
    if (!actionLoading) setDialog(null);
  }, [actionLoading]);

  const runDialog = async () => {
    const { type, id } = dialog;
    const cfg = DIALOGS[type];
    if (cfg.reason && !reason.trim()) {
      setReasonError('A reason is required.');
      return;
    }
    const call = { accept: () => serviceAPI.acceptBooking(id), reject: () => serviceAPI.rejectBooking(id, reason), cancel: () => serviceAPI.cancelBooking(id, reason) }[type];
    const okMsg = {
      accept: 'Booking accepted! Customer has been notified.',
      reject: 'Booking rejected. Customer has been notified.',
      cancel: 'Booking cancelled.',
    }[type];
    try {
      setActionLoading(id);
      const response = await call();
      if (response.success) {
        toast.success(okMsg);
        notifySeeker(response.data, STATUS_LABEL[type]);
        setDialog(null);
        refreshAll();
      } else {
        toast.error(response.message || `Failed to ${type} booking`);
      }
    } catch (err) {
      console.error(`${type} booking error:`, err);
      toast.error(err.response?.data?.message || `Failed to ${type} booking`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleInvoiceSuccess = () => {
    setInvoiceBooking(null);
    refreshAll();
    fetchWallet();
  };

  /* ---------- derived data ---------- */

  const filtered = bookings;
  const calFiltered = calBookings;
  const detailBooking = useMemo(
    () => [...bookings, ...calBookings].find((b) => b._id === detailId) || null,
    [bookings, calBookings, detailId]
  );
  const rescheduleBooking = useMemo(
    () => [...bookings, ...calBookings].find((b) => b._id === rescheduleId) || null,
    [bookings, calBookings, rescheduleId]
  );

  const tabs = useMemo(() => [
    { id: 'all', label: 'All', count: stats?.total },
    { id: 'pending', label: 'Pending', count: stats?.pending },
    { id: 'accepted', label: 'Accepted', count: stats ? (stats.accepted || 0) + (stats.confirmed || 0) : undefined },
    { id: 'in-progress', label: 'In progress', count: stats?.['in-progress'] },
    { id: 'completed', label: 'Completed', count: stats?.completed },
    { id: 'cancelled', label: 'Cancelled', count: stats?.cancelled },
  ], [stats]);

  const hasFilters = Boolean(query || dateFrom || dateTo);
  const clearFilters = () => { setSearch(''); setDateFrom(''); setDateTo(''); setPage(1); };

  const handlers = { onAccept: openAccept, onReject: openReject, onComplete: openComplete, onCancel: openCancel, onStart: startJob, onDetail: openDetail, onReschedule: openReschedule };
  const renderCard = useCallback((b) => (
    <BookingCard key={b._id} booking={b} busy={actionLoading === b._id} {...handlers} />
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [actionLoading, openAccept, openReject, openComplete, openCancel, startJob, openDetail, openReschedule]);

  const cfg = dialog ? DIALOGS[dialog.type] : null;
  const isLoadingActive = view === 'list' ? loading : calLoading;
  const isErrorActive = view === 'list' ? error : calError;

  return (
    <div>
      <AnimatePresence>
        {invoiceBooking && (
          <InvoiceBuilder
            booking={invoiceBooking}
            walletBalance={walletBalance}
            onClose={() => setInvoiceBooking(null)}
            onSuccess={handleInvoiceSuccess}
          />
        )}
      </AnimatePresence>

      <PageHeader
        title="Bookings"
        description="Manage service requests and appointments."
        actions={
          <>
            <Tabs
              variant="pill"
              aria-label="Bookings view"
              value={view}
              onChange={setView}
              tabs={[
                { id: 'list', label: 'List', icon: <List size={16} aria-hidden="true" /> },
                { id: 'calendar', label: 'Calendar', icon: <CalendarDays size={16} aria-hidden="true" /> },
              ]}
            />
            <Button variant="secondary" size="sm" onClick={refreshAll} disabled={isLoadingActive}
              iconLeft={<RefreshCw size={16} aria-hidden="true" className={isLoadingActive ? 'animate-spin' : ''} />}>
              Refresh
            </Button>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total" value={stats?.total ?? 0} icon={Calendar} loading={!stats && loading} />
        <StatCard label="Pending" value={stats?.pending ?? 0} icon={Clock} loading={!stats && loading} />
        <StatCard label="Accepted" value={(stats?.accepted || 0) + (stats?.confirmed || 0)} icon={CheckCircle2} loading={!stats && loading} />
        <StatCard label="Revenue" value={`₹${stats?.totalRevenue || 0}`} icon={IndianRupee} loading={!stats && loading} />
      </div>

      <Card padding="none">
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {view === 'list' && (
            <Tabs
              tabs={tabs}
              value={activeTab}
              aria-label="Booking status"
              onChange={(id) => { setActiveTab(id); setPage(1); }}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_11rem_11rem_auto] lg:items-end">
            <Input
              type="search"
              aria-label="Search bookings"
              placeholder="Search customer name or booking ID"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              iconLeft={<Search size={18} aria-hidden="true" />}
              wrapperClassName="sm:col-span-2 lg:col-span-1"
            />
            <Input type="date" label="From" disabled={view === 'calendar'} value={dateFrom} max={dateTo || undefined} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} />
            <Input type="date" label="To" disabled={view === 'calendar'} value={dateTo} min={dateFrom || undefined} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} />
            {hasFilters && <Button variant="ghost" onClick={clearFilters}>Clear</Button>}
          </div>
        </div>

        <div className="border-t border-line p-4 sm:p-5">
          {view === 'calendar' && !calError ? (
            <div aria-busy={calLoading} className={calLoading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
              <BookingsCalendar bookings={calFiltered} renderBooking={renderCard} onMonthChange={setCalRange} />
            </div>
          ) : isLoadingActive ? (
            <ListSkeleton />
          ) : isErrorActive ? (
            <EmptyState
              icon={AlertCircle}
              title="Could not load bookings"
              description="Check your connection and try again."
              action={<Button onClick={refreshAll} iconLeft={<RefreshCw size={16} aria-hidden="true" />}>Retry</Button>}
              className="border-0 py-10"
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={hasFilters ? Search : CalendarX}
              title={hasFilters ? 'No bookings match' : 'No bookings yet'}
              description={hasFilters ? 'Try adjusting your search or dates.' : 'Nothing in this category yet.'}
              action={hasFilters ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : null}
              className="border-0 py-10"
            />
          ) : (
            <>
              <div className="flex flex-col gap-3 md:hidden">{filtered.map(renderCard)}</div>
              <div className="hidden md:block overflow-x-auto rounded-card border border-line">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Bookings</caption>
                  <thead className="bg-surface-2 text-ink-2">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-medium">Customer</th>
                      <th scope="col" className="px-4 py-3 font-medium">Schedule</th>
                      <th scope="col" className="px-4 py-3 font-medium">Amount</th>
                      <th scope="col" className="px-4 py-3 font-medium">Status</th>
                      <th scope="col" className="px-4 py-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((b) => (
                      <BookingRow key={b._id} booking={b} busy={actionLoading === b._id} {...handlers} />
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {view === 'list' && !loading && !error && pagination && pagination.totalPages > 1 && (
            <nav aria-label="Bookings pages" className="mt-6 flex items-center justify-center gap-3">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}
                iconLeft={<ChevronLeft size={16} aria-hidden="true" />}>Previous</Button>
              <span className="text-sm text-ink-2 tnum" aria-live="polite">Page {page} of {pagination.totalPages} · {pagination.total} bookings</span>
              <Button variant="secondary" size="sm" disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                iconRight={<ChevronRight size={16} aria-hidden="true" />}>Next</Button>
            </nav>
          )}
        </div>
      </Card>

      <BookingDetailModal booking={detailBooking} onClose={closeDetail} onComplete={openComplete} />
      <RescheduleModal
        booking={rescheduleBooking}
        busy={Boolean(actionLoading)}
        onClose={closeReschedule}
        onRespond={respondReschedule}
      />

      <Modal
        open={Boolean(dialog)}
        onClose={closeDialog}
        title={cfg?.title}
        description={cfg?.description}
        size="sm"
        footer={cfg && (
          <>
            <Button variant="ghost" onClick={closeDialog} disabled={Boolean(actionLoading)}>Keep booking</Button>
            <Button variant={cfg.variant} onClick={runDialog} loading={Boolean(actionLoading)}>{cfg.confirm}</Button>
          </>
        )}
      >
        {cfg?.reason && (
          <Textarea
            label={cfg.reason}
            value={reason}
            onChange={(e) => { setReason(e.target.value); setReasonError(''); }}
            error={reasonError}
            required
            rows={3}
          />
        )}
      </Modal>
    </div>
  );
};

export default ServiceProviderBookings;
