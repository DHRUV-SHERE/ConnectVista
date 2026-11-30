import { useCallback, useEffect, useState } from "react";
import { AlertCircle, MapPin, Plus, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { accountAPI } from "../../services/accountAPI";
import { Badge, Button, EmptyState, Input, Modal, Skeleton } from "../ui";

const EMPTY = { label: "Home", street: "", city: "", state: "", pinCode: "" };

/** Address book used to prefill bookings. */
export default function SavedAddresses() {
  const [state, setState] = useState({ status: "loading", items: [] });
  const [form, setForm] = useState(null); // null = closed, otherwise the draft ({_id?} when editing)
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading" }));
    try {
      const res = await accountAPI.listAddresses();
      setState({ status: "ready", items: res.data || [] });
    } catch {
      setState({ status: "error", items: [] });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((er) => ({ ...er, [k]: undefined })); };

  const save = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.street.trim()) next.street = "Enter the street address";
    if (!form.city.trim()) next.city = "Enter the city";
    if (!form.state.trim()) next.state = "Enter the state";
    if (!/^\d{6}$/.test(form.pinCode.trim())) next.pinCode = "Use a 6 digit PIN code";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const body = { label: form.label.trim() || "Home", street: form.street.trim(), city: form.city.trim(), state: form.state.trim(), pinCode: form.pinCode.trim() };
      const res = form._id ? await accountAPI.updateAddress(form._id, body) : await accountAPI.addAddress(body);
      setState({ status: "ready", items: res.data || [] });
      setForm(null);
      toast.success("Address saved");
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save the address");
    } finally {
      setSaving(false);
    }
  };

  const act = async (fn, okMsg) => {
    try {
      const res = await fn();
      setState({ status: "ready", items: res.data || [] });
      toast.success(okMsg);
    } catch (err) {
      toast.error(err.response?.data?.message || "Something went wrong");
    }
  };

  if (state.status === "loading") return <Skeleton className="h-20 w-full" />;
  if (state.status === "error") return <EmptyState icon={AlertCircle} title="Could not load addresses" description="Check your connection and try again." action={<Button onClick={load}>Retry</Button>} />;

  return (
    <div>
      {state.items.length === 0 && !form && <p className="text-sm text-ink-3">No saved addresses yet. Save one to fill in bookings faster.</p>}
      <ul className="space-y-2">
        {state.items.map((a) => (
          <li key={a._id} className="flex flex-wrap items-start gap-3 rounded-control border border-line p-3">
            <MapPin size={18} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink">{a.label} {a.isDefault && <Badge tone="brand" className="ml-1">Default</Badge>}</p>
              <p className="text-sm text-ink-2">{[a.street, a.city, a.state, a.pinCode].filter(Boolean).join(", ")}</p>
            </div>
            <div className="flex gap-1">
              {!a.isDefault && <Button size="sm" variant="ghost" onClick={() => act(() => accountAPI.updateAddress(a._id, { isDefault: true }), "Default address updated")}>Make default</Button>}
              <Button size="sm" variant="ghost" onClick={() => { setForm(a); setErrors({}); }}>Edit</Button>
              <Button size="sm" variant="ghost" className="text-danger" aria-label={`Delete ${a.label}`} onClick={() => setRemoving(a)}><Trash2 size={16} aria-hidden="true" /></Button>
            </div>
          </li>
        ))}
      </ul>

      {form ? (
        <form onSubmit={save} noValidate className="mt-4 grid gap-4 sm:grid-cols-2">
          <Input label="Label" placeholder="Home, Work..." maxLength={40} value={form.label} onChange={set("label")} />
          <Input label="PIN code" inputMode="numeric" maxLength={6} value={form.pinCode} onChange={set("pinCode")} error={errors.pinCode} />
          <Input wrapperClassName="sm:col-span-2" label="Street address" value={form.street} onChange={set("street")} error={errors.street} />
          <Input label="City" value={form.city} onChange={set("city")} error={errors.city} />
          <Input label="State" value={form.state} onChange={set("state")} error={errors.state} />
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" loading={saving}>{form._id ? "Save address" : "Add address"}</Button>
            <Button type="button" variant="ghost" onClick={() => setForm(null)} disabled={saving}>Cancel</Button>
          </div>
        </form>
      ) : (
        <Button className="mt-4" variant="secondary" size="sm" iconLeft={<Plus size={16} aria-hidden="true" />} onClick={() => { setForm({ ...EMPTY }); setErrors({}); }} disabled={state.items.length >= 10}>
          Add address
        </Button>
      )}
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        size="sm"
        title="Delete this address?"
        description={removing ? `${removing.label}: ${[removing.street, removing.city].filter(Boolean).join(", ")}` : undefined}
        footer={<><Button variant="secondary" onClick={() => setRemoving(null)}>Keep</Button><Button variant="danger" onClick={() => { const a = removing; setRemoving(null); act(() => accountAPI.deleteAddress(a._id), "Address removed"); }}>Delete</Button></>}
      />
    </div>
  );
}
