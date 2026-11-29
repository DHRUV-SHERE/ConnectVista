import { memo } from 'react';
import { Copy } from 'lucide-react';
import { Button, Select, Input, cx } from '../ui';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DEFAULT_DAY = { isAvailable: true, startTime: '09:00', endTime: '18:00' };

const RESPONSE_TIMES = [
  ['within-30-min', 'Within 30 minutes'],
  ['within-1-hour', 'Within 1 hour'],
  ['within-2-hours', 'Within 2 hours'],
  ['within-4-hours', 'Within 4 hours'],
  ['next-day', 'Next day'],
];

const timeField =
  'h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink hover:border-ink-3 ' +
  'focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20 disabled:bg-surface-2 disabled:text-ink-3 disabled:cursor-not-allowed';

const DayRow = memo(function DayRow({ day, value, onChange, onCopyAll }) {
  const key = day.toLowerCase();
  const d = value || DEFAULT_DAY;
  const invalid = d.isAvailable && d.startTime && d.endTime && d.startTime >= d.endTime;
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
      <div className="flex items-center justify-between gap-3 sm:w-48">
        <div className="flex items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={d.isAvailable}
            aria-label={`${day} open`}
            onClick={() => onChange(key, 'isAvailable', !d.isAvailable)}
            className={cx(
              'relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
              d.isAvailable ? 'bg-brand-solid' : 'bg-line-strong'
            )}
          >
            <span className={cx('absolute left-0.5 top-0.5 size-5 rounded-full bg-surface shadow-sm transition-transform', d.isAvailable && 'translate-x-5')} />
          </button>
          <span className="font-medium text-ink">{day}</span>
        </div>
        <span className="text-sm text-ink-3 sm:hidden">{d.isAvailable ? 'Open' : 'Closed'}</span>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-2">
        {d.isAvailable ? (
          <>
            <input
              type="time"
              aria-label={`${day} opening time`}
              value={d.startTime}
              onChange={(e) => onChange(key, 'startTime', e.target.value)}
              className={cx(timeField, 'tnum', invalid && 'border-danger')}
            />
            <span className="text-sm text-ink-3">to</span>
            <input
              type="time"
              aria-label={`${day} closing time`}
              value={d.endTime}
              onChange={(e) => onChange(key, 'endTime', e.target.value)}
              aria-invalid={invalid || undefined}
              className={cx(timeField, 'tnum', invalid && 'border-danger')}
            />
          </>
        ) : (
          <span className="hidden text-sm text-ink-3 sm:inline">Closed</span>
        )}
      </div>

      {d.isAvailable && (
        <Button size="sm" variant="ghost" iconLeft={<Copy size={14} />} onClick={() => onCopyAll(key)} aria-label={`Copy ${day} hours to all open days`}>
          Copy to all
        </Button>
      )}
      {invalid && <p role="alert" className="text-sm text-danger sm:basis-full">Closing time must be after opening time.</p>}
    </li>
  );
});

/**
 * Weekly availability editor.
 * @prop schedule { responseTime, serviceAreaRadius, weeklySchedule }
 */
function ProfileHoursEditor({ schedule, onDayChange, onFieldChange, onCopyAll }) {
  const week = schedule.weeklySchedule || {};
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select label="Typical response time" value={schedule.responseTime || 'within-2-hours'} onChange={(e) => onFieldChange('responseTime', e.target.value)}>
          {RESPONSE_TIMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <Input
          label="Service area radius (km)"
          type="number"
          min="1"
          max="100"
          value={schedule.serviceAreaRadius ?? 10}
          onChange={(e) => onFieldChange('serviceAreaRadius', Math.min(100, Math.max(1, parseInt(e.target.value) || 1)))}
        />
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line">
        {DAYS.map((day) => (
          <DayRow key={day} day={day} value={week[day.toLowerCase()]} onChange={onDayChange} onCopyAll={onCopyAll} />
        ))}
      </ul>
    </div>
  );
}

export default memo(ProfileHoursEditor);
