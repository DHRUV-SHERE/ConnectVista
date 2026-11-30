import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Download, Laptop, RefreshCw, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { accountAPI, saveJson } from "../../services/accountAPI";
import { clearSession } from "../../services/api";
import { Badge, Button, EmptyState, Input, Modal, Skeleton } from "../ui";

const errMsg = (err, fallback) => err.response?.data?.message || err.message || fallback;

/** Short, readable device name from a user-agent string. */
const deviceName = (ua = "") => {
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
};

/** Signed-in devices with per-device sign out. */
export function SessionsList() {
  const [state, setState] = useState({ status: "loading", items: [] });
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading" }));
    try {
      const res = await accountAPI.listSessions();
      setState({ status: "ready", items: res.data || [] });
    } catch {
      setState({ status: "error", items: [] });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const revoke = async (id) => {
    setBusyId(id);
    try {
      await accountAPI.revokeSession(id);
      setState((s) => ({ ...s, items: s.items.filter((x) => x.id !== id) }));
      toast.success("Device signed out");
    } catch (err) {
      toast.error(errMsg(err, "Could not sign that device out"));
    } finally {
      setBusyId(null);
    }
  };

  if (state.status === "loading") return <div className="space-y-2" aria-busy="true"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>;
  if (state.status === "error") {
    return <EmptyState icon={AlertCircle} title="Could not load your devices" description="Check your connection and try again." action={<Button variant="secondary" iconLeft={<RefreshCw size={16} />} onClick={load}>Retry</Button>} />;
  }
  if (!state.items.length) return <p className="text-sm text-ink-3">No active sessions found.</p>;

  return (
    <ul className="divide-y divide-line rounded-control border border-line">
      {state.items.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <Laptop size={20} className="shrink-0 text-ink-3" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-ink">{deviceName(s.device)}{s.current && <Badge tone="success" dot className="ml-2">This device</Badge>}</p>
            <p className="text-xs text-ink-3">Signed in {new Date(s.createdAt).toLocaleString()}{s.ip && s.ip !== "unknown" ? ` · ${s.ip}` : ""}</p>
          </div>
          {!s.current && <Button size="sm" variant="secondary" loading={busyId === s.id} onClick={() => revoke(s.id)}>Sign out</Button>}
        </li>
      ))}
    </ul>
  );
}

/** Change login e-mail (re-authenticates with the password). */
export function ChangeEmailForm({ currentEmail, onChanged }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!/^\S+@\S+\.\S+$/.test(form.email)) return setError("Enter a valid e-mail address");
    if (!form.password) return setError("Enter your password to confirm");
    setSaving(true);
    try {
      const res = await accountAPI.changeEmail(form.email.trim(), form.password);
      setForm({ email: "", password: "" });
      if (res.data?.pendingEmail) {
        // A confirmation link was sent: the login e-mail only changes once it is opened.
        setPending(res.data.pendingEmail);
        toast.success("Check your inbox to confirm the new e-mail");
      } else {
        toast.success("E-mail updated");
        onChanged?.(res.data?.email);
      }
    } catch (err) {
      setError(errMsg(err, "Could not change e-mail"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid max-w-md gap-4">
      <p className="text-sm text-ink-2">Your login e-mail is <strong className="text-ink">{currentEmail || "not set"}</strong>.</p>
      {pending && (
        <p role="status" className="rounded-control border border-line bg-brand-soft px-3 py-2 text-sm text-ink">
          We sent a confirmation link to <strong>{pending}</strong>. Your login e-mail changes once you open it (valid for 24 hours).
        </p>
      )}
      <Input label="New e-mail" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
      <Input label="Current password" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} error={error || undefined} />
      <div><Button type="submit" variant="secondary" loading={saving}>Update e-mail</Button></div>
    </form>
  );
}

/** Export + delete account. */
export function DataAndDeletion() {
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const exportData = async () => {
    setExporting(true);
    try {
      const res = await accountAPI.downloadData();
      saveJson(res.data || res, `connectvista-data-${new Date().toISOString().slice(0, 10)}.json`);
      toast.success("Your data was downloaded");
    } catch (err) {
      toast.error(errMsg(err, "Could not export your data"));
    } finally {
      setExporting(false);
    }
  };

  const del = async () => {
    setError("");
    if (!password) return setError("Enter your password");
    setDeleting(true);
    try {
      await accountAPI.deleteAccount(password);
      clearSession();
      toast.success("Your account was deleted");
      window.location.assign("/");
    } catch (err) {
      setError(errMsg(err, "Could not delete your account"));
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-semibold text-ink">Download your data</h3>
        <p className="mt-1 text-sm text-ink-2">A JSON copy of your profile, bookings, reviews and support history.</p>
        <Button className="mt-3" variant="secondary" loading={exporting} iconLeft={<Download size={16} aria-hidden="true" />} onClick={exportData}>Download my data</Button>
      </div>
      <div className="border-t border-line pt-6">
        <h3 className="font-semibold text-danger">Delete account</h3>
        <p className="mt-1 text-sm text-ink-2">Bookings in progress (and, for providers, any wallet balance) must be settled first. Past bookings and invoices are kept for the other party's records.</p>
        <Button className="mt-3" variant="danger" iconLeft={<Trash2 size={16} aria-hidden="true" />} onClick={() => { setOpen(true); setError(""); setPassword(""); }}>Delete my account</Button>
      </div>
      <Modal
        open={open}
        onClose={() => !deleting && setOpen(false)}
        title="Delete your account?"
        description="Enter your password to continue."
        size="sm"
        footer={<><Button variant="secondary" onClick={() => setOpen(false)} disabled={deleting}>Keep account</Button><Button variant="danger" onClick={del} loading={deleting}>Delete</Button></>}
      >
        <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error || undefined} />
      </Modal>
    </div>
  );
}
