import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CalendarOff, Plus, X } from "lucide-react";
import toast from "react-hot-toast";
import { accountAPI } from "../../services/accountAPI";
import { Button, Card, EmptyState, Input, Skeleton } from "../ui";

const fmt = (d) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Holiday / leave calendar: customers cannot book these days. Saved independently of the profile form. */
export default function TimeOffEditor() {
  const [state, setState] = useState({ status: "loading", saved: [], draft: [] });
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading" }));
    try {
      const res = await accountAPI.getTimeOff();
      const days = (res.data || []).map((d) => ({ date: d.date, reason: d.reason || "" }));
      setState({ status: "ready", saved: days, draft: days });
    } catch {
      setState({ status: "error", saved: [], draft: [] });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const dirty = JSON.stringify(state.saved) !== JSON.stringify(state.draft);

  const add = () => {
    if (!date) return toast.error("Pick a date");
    if (date < todayKey()) return toast.error("Choose today or a future date");
    if (state.draft.some((d) => d.date === date)) return toast.error("That day is already on the list");
    setState((s) => ({ ...s, draft: [...s.draft, { date, reason: reason.trim() }].sort((a, b) => a.date.localeCompare(b.date)) }));
    setDate("");
    setReason("");
  };
  const remove = (d) => setState((s) => ({ ...s, draft: s.draft.filter((x) => x.date !== d) }));

  const save = async () => {
    setSaving(true);
    try {
      const res = await accountAPI.setTimeOff(state.draft.map((d) => ({ date: d.date, reason: d.reason })));
      const days = (res.data || []).map((d) => ({ date: d.date, reason: d.reason || "" }));
      setState({ status: "ready", saved: days, draft: days });
      toast.success("Days off saved");
      if (res.conflicts?.length) toast(`${res.conflicts.length} existing booking(s) fall on these days. Reschedule or cancel them from Bookings.`, { icon: "!", duration: 7000 });
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save your days off");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card as="section" className="mt-6" aria-label="Days off">
      <h2 className="flex items-center gap-2 font-display text-h3 font-semibold text-ink"><CalendarOff size={18} aria-hidden="true" />Days off</h2>
      <p className="mt-1 text-sm text-ink-2">Block holidays or leave. Customers cannot book you on these dates. Existing bookings are not cancelled.</p>

      {state.status === "loading" && <Skeleton className="mt-4 h-16 w-full" />}
      {state.status === "error" && (
        <EmptyState icon={AlertCircle} title="Could not load your days off" description="Check your connection and try again." action={<Button variant="secondary" onClick={load}>Retry</Button>} />
      )}
      {state.status === "ready" && (
        <>
          <div className="mt-4 grid items-end gap-3 sm:grid-cols-[10rem_1fr_auto]">
            <Input label="Date" type="date" min={todayKey()} value={date} onChange={(e) => setDate(e.target.value)} />
            <Input label="Reason" hint="Optional" maxLength={120} placeholder="Festival, vacation..." value={reason} onChange={(e) => setReason(e.target.value)} />
            <Button variant="secondary" iconLeft={<Plus size={16} aria-hidden="true" />} onClick={add}>Add</Button>
          </div>
          {state.draft.length === 0 ? (
            <p className="mt-4 text-sm text-ink-3">No days off scheduled.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line rounded-control border border-line">
              {state.draft.map((d) => (
                <li key={d.date} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="tnum font-medium text-ink">{fmt(d.date)}</span>
                  {d.reason && <span className="truncate text-ink-3">{d.reason}</span>}
                  <button type="button" onClick={() => remove(d.date)} aria-label={`Remove ${fmt(d.date)}`} className="ml-auto grid size-8 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-danger"><X size={16} /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex gap-2">
            <Button onClick={save} loading={saving} disabled={!dirty}>Save days off</Button>
            {dirty && <Button variant="ghost" onClick={() => setState((s) => ({ ...s, draft: s.saved }))} disabled={saving}>Discard</Button>}
          </div>
        </>
      )}
    </Card>
  );
}
