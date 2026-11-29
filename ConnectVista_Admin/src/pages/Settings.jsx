import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Moon, RotateCcw, Save, Sun } from 'lucide-react';
import { Button, Card, Input, PageHeader, Skeleton } from '../components/ui';
import { useAsync } from '../hooks/useData';
import { useTheme } from '../context/ThemeContext';
import { getErrorMessage, getPlatformSettings, updatePlatformSettings } from '../services/api';
import { formatDateTime } from '../lib/format';

const FIELDS = [
  { key: 'commissionPercentage', label: 'Commission', suffix: '%', min: 0, max: 100, step: 0.1, hint: 'Platform fee charged on each completed booking.' },
  { key: 'minPayoutAmount', label: 'Minimum payout', suffix: '₹', min: 0, max: 1000000, step: 1, hint: 'Smallest wallet balance a provider can withdraw.' },
  { key: 'visitingFee', label: 'Visiting fee', suffix: '₹', min: 0, max: 100000, step: 1, hint: 'Default charge for a provider visit.' },
];

function Section({ title, description, children }) {
  return (
    <Card padding="none">
      <div className="border-b border-line px-4 py-3 sm:px-5">
        <h2 className="text-h3 font-semibold text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-2">{description}</p>}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </Card>
  );
}

export default function Settings() {
  const { theme, setTheme } = useTheme();
  const res = useAsync(async () => (await getPlatformSettings()).data.data?.global || {}, []);
  const [form, setForm] = useState({});
  const [saved, setSaved] = useState({});
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (res.data) {
      const next = Object.fromEntries(FIELDS.map((f) => [f.key, String(res.data[f.key] ?? '')]));
      setForm(next);
      setSaved(next);
    }
  }, [res.data]);

  const dirty = FIELDS.some((f) => form[f.key] !== saved[f.key]);

  const validate = () => {
    const e = {};
    FIELDS.forEach((f) => {
      const v = form[f.key];
      if (v === '' || Number.isNaN(Number(v))) e[f.key] = 'Enter a number.';
      else if (Number(v) < f.min || Number(v) > f.max) e[f.key] = `Must be between ${f.min} and ${f.max.toLocaleString('en-IN')}.`;
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = Object.fromEntries(FIELDS.filter((f) => form[f.key] !== saved[f.key]).map((f) => [f.key, Number(form[f.key])]));
      await updatePlatformSettings(payload);
      setSaved(form);
      toast.success('Platform settings saved');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Settings" description="Platform-wide fees and your console preferences." />

      <Section title="Platform fees" description="Applies to new bookings and payouts across the marketplace.">
        {res.loading ? (
          <div className="grid gap-4 sm:grid-cols-3">{FIELDS.map((f) => <Skeleton key={f.key} className="h-16" />)}</div>
        ) : res.error ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">
            {res.error}
            <Button size="xs" variant="secondary" onClick={res.reload}>Retry</Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <div className="grid gap-4 sm:grid-cols-3">
              {FIELDS.map((f) => (
                <Input
                  key={f.key}
                  label={f.label}
                  type="number"
                  inputMode="decimal"
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  value={form[f.key] ?? ''}
                  error={errors[f.key]}
                  hint={f.hint}
                  onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                  iconRight={<span className="pr-2 text-sm text-ink-3" aria-hidden="true">{f.suffix}</span>}
                />
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button type="submit" loading={saving} disabled={!dirty} iconLeft={<Save size={15} />}>Save changes</Button>
              <Button variant="ghost" disabled={!dirty || saving} onClick={() => { setForm(saved); setErrors({}); }} iconLeft={<RotateCcw size={15} />}>Discard</Button>
              {res.data?.updatedAt && <span className="text-xs text-ink-3">Last changed {formatDateTime(res.data.updatedAt)}</span>}
            </div>
          </form>
        )}
      </Section>

      <Section title="Appearance" description="Saved in this browser only.">
        <div role="radiogroup" aria-label="Theme" className="inline-flex gap-1 rounded-control bg-surface-2 p-1">
          {[{ id: 'light', label: 'Light', icon: Sun }, { id: 'dark', label: 'Dark', icon: Moon }].map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={theme === t.id}
              onClick={() => setTheme(t.id)}
              className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${theme === t.id ? 'bg-surface text-ink shadow-xs' : 'text-ink-3 hover:text-ink'}`}
            >
              <t.icon size={15} aria-hidden="true" />{t.label}
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}
