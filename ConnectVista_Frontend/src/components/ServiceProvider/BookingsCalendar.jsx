import { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, CalendarX } from 'lucide-react';
import { Button, EmptyState, cx } from '../ui';
import { STATUS, dateKey } from './BookingsUtils';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n) => String(n).padStart(2, '0');

/**
 * Hand-built month grid. Bookings are plotted by local booking date.
 * @prop bookings  array of booking objects (bookingDate, status)
 * @prop renderBooking(booking) renders an item in the selected-day list
 * @prop onMonthChange({from,to}) called (YYYY-MM-DD) on mount and whenever the visible month changes
 */
export default function BookingsCalendar({ bookings, renderBooking, onMonthChange }) {
  const today = useMemo(() => new Date(), []);
  const todayKey = dateKey(today);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(todayKey);
  const gridRef = useRef(null);
  const focusNext = useRef(false);

  const byDay = useMemo(() => {
    const map = new Map();
    bookings.forEach((b) => {
      if (!b.bookingDate) return;
      const k = dateKey(new Date(b.bookingDate));
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(b);
    });
    return map;
  }, [bookings]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthLabel = cursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const cells = useMemo(() => {
    const lead = new Date(year, month, 1).getDay();
    const days = new Date(year, month + 1, 0).getDate();
    return [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  }, [year, month]);

  useEffect(() => {
    onMonthChange?.({ from: `${year}-${pad(month + 1)}-01`, to: `${year}-${pad(month + 1)}-${pad(new Date(year, month + 1, 0).getDate())}` });
  }, [year, month, onMonthChange]);

  const monthCount = useMemo(
    () => cells.reduce((n, d) => n + (d ? (byDay.get(`${year}-${pad(month + 1)}-${pad(d)}`)?.length || 0) : 0), 0),
    [cells, byDay, year, month]
  );

  const goMonth = useCallback((delta) => {
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1));
  }, []);

  const goToday = () => {
    setCursor(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelected(todayKey);
  };

  // Move focus to the newly selected day after keyboard navigation
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    gridRef.current?.querySelector(`[data-day="${selected}"]`)?.focus();
  }, [selected, cursor]);

  const onKeyDown = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const [y, m, d] = selected.split('-').map(Number);
    const next = new Date(y, m - 1, d + step);
    focusNext.current = true;
    setSelected(dateKey(next));
    setCursor(new Date(next.getFullYear(), next.getMonth(), 1));
  };

  const inView = selected.startsWith(`${year}-${pad(month + 1)}-`);
  const dayBookings = byDay.get(selected) || [];
  const selectedLabel = (() => {
    const [y, m, d] = selected.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  })();

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3 font-semibold text-ink" aria-live="polite">{monthLabel}</h2>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={goToday}>Today</Button>
          <Button size="sm" variant="secondary" className="px-2.5" aria-label="Previous month" onClick={() => goMonth(-1)}><ChevronLeft size={18} aria-hidden="true" /></Button>
          <Button size="sm" variant="secondary" className="px-2.5" aria-label="Next month" onClick={() => goMonth(1)}><ChevronRight size={18} aria-hidden="true" /></Button>
        </div>
      </div>
      <p className="mt-1 text-sm text-ink-2 tnum">{monthCount} {monthCount === 1 ? 'booking' : 'bookings'} this month</p>

      <div className="mt-4 grid grid-cols-7 gap-1 text-center text-xs font-medium text-ink-3" aria-hidden="true">
        {WEEKDAYS.map((w) => <span key={w}><span className="sm:hidden">{w[0]}</span><span className="hidden sm:inline">{w}</span></span>)}
      </div>

      <div ref={gridRef} role="group" aria-label={`${monthLabel} calendar`} onKeyDown={onKeyDown} className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          if (!day) return <span key={`b${i}`} aria-hidden="true" />;
          const key = `${year}-${pad(month + 1)}-${pad(day)}`;
          const list = byDay.get(key) || [];
          const isSel = key === selected;
          const isToday = key === todayKey;
          const tones = [...new Set(list.map((b) => (STATUS[b.status] || {}).dot || 'bg-ink-3'))].slice(0, 3);
          return (
            <button
              key={key}
              type="button"
              data-day={key}
              tabIndex={isSel || (!inView && day === 1) ? 0 : -1}
              aria-pressed={isSel}
              aria-current={isToday ? 'date' : undefined}
              aria-label={`${day} ${monthLabel}, ${list.length} ${list.length === 1 ? 'booking' : 'bookings'}${isToday ? ', today' : ''}`}
              onClick={() => setSelected(key)}
              className={cx(
                'relative flex min-h-12 flex-col items-center justify-start gap-1 rounded-control border px-0.5 py-1.5 text-sm cursor-pointer transition-colors sm:min-h-20 sm:items-start sm:px-2',
                isSel ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:bg-surface-2',
                isToday && !isSel && 'border-brand/60'
              )}
            >
              <span className={cx(
                'tnum grid size-6 place-items-center rounded-full font-medium',
                isToday ? 'bg-brand-solid text-on-brand' : 'text-ink'
              )}>{day}</span>
              {list.length > 0 && (
                <span className="flex items-center gap-1" aria-hidden="true">
                  {tones.map((t) => <span key={t} className={cx('size-1.5 rounded-full', t)} />)}
                  {list.length > 1 && <span className="tnum hidden text-xs text-ink-2 sm:inline">{list.length}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-label="Legend">
        {[['Pending', 'bg-warning'], ['Accepted', 'bg-brand-solid'], ['Completed', 'bg-success'], ['Cancelled / rejected', 'bg-danger']].map(([l, c]) => (
          <li key={l} className="flex items-center gap-1.5"><span className={cx('size-2 rounded-full', c)} aria-hidden="true" />{l}</li>
        ))}
      </ul>

      <section className="mt-6" aria-label={`Bookings on ${selectedLabel}`}>
        <h3 className="mb-3 font-semibold text-ink">{selectedLabel}</h3>
        {dayBookings.length === 0 ? (
          <EmptyState icon={CalendarX} title="Nothing booked" description="No bookings on this day." className="py-8" />
        ) : (
          <div className="flex flex-col gap-3">{dayBookings.map(renderBooking)}</div>
        )}
      </section>
    </div>
  );
}
