import SEO from "../../components/SEO";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, CalendarCheck, CircleCheck, Heart, LogOut, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../../contexts/AuthContext";
import { serviceAPI } from "../../services/serviceAPI";
import { seekerAccountAPI } from "../../services/seekerAccountAPI";
import { clearSession } from "../../services/api";
import { Badge, Button, Card, EmptyState, Input, Modal, Skeleton, StatCard, Tabs, cx } from "../../components/ui";
import ThemeToggle from "../../components/Common/ThemeToggle";
import ProviderProfileModal from "../../components/User/ProviderProfileModal";
import BookingModal from "./UserBookingModel";
import { ACTIVE_STATUSES, inr } from "../../components/User/bookingStatus";
import Stars from "../../components/User/Stars";
import SavedAddresses from "../../components/User/SavedAddresses";
import { SessionsList, ChangeEmailForm, DataAndDeletion } from "../../components/Common/AccountSections";
import { accountAPI } from "../../services/accountAPI";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "favorites", label: "Favourites" },
  { id: "settings", label: "Settings" },
];

function EditProfileForm({ profile, user, onSaved }) {
  const { refreshProfile } = useAuth();
  const a = profile?.address || {};
  const [form, setForm] = useState({
    name: user?.name || profile?.name || "",
    address: a.street || "",
    city: a.city || "",
    state: a.state || "",
    pinCode: a.pinCode || "",
    phone: user?.phone || "",
  });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((er) => ({ ...er, [k]: undefined })); };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.name.trim()) next.name = "Enter your name";
    if (form.pinCode && !/^\d{6}$/.test(form.pinCode)) next.pinCode = "Use a 6 digit PIN code";
    if (form.phone && !/^[+\d][\d\s-]{6,17}$/.test(form.phone.trim())) next.phone = "Enter a valid phone number";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const { phone, ...profileFields } = form;
      if (phone.trim() && phone.trim() !== (user?.phone || "")) await accountAPI.updateProfile({ phone: phone.trim() });
      const res = await serviceAPI.updateSeekerProfile({ ...profileFields, name: form.name.trim() });
      if (res.success) {
        await refreshProfile();
        toast.success("Profile updated");
        onSaved?.();
      } else toast.error(res.message || "Could not update profile");
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not update profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Input wrapperClassName="sm:col-span-2" label="Full name" required autoComplete="name" value={form.name} onChange={set("name")} error={errors.name} />
      <Input wrapperClassName="sm:col-span-2" label="Phone number" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} error={errors.phone} />
      <Input wrapperClassName="sm:col-span-2" label="Street address" autoComplete="street-address" value={form.address} onChange={set("address")} />
      <Input label="City" autoComplete="address-level2" value={form.city} onChange={set("city")} />
      <Input label="State" autoComplete="address-level1" value={form.state} onChange={set("state")} />
      <Input label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={form.pinCode} onChange={set("pinCode")} error={errors.pinCode} />
      <div className="flex items-end sm:col-span-2"><Button type="submit" loading={saving}>Save changes</Button></div>
    </form>
  );
}

function PasswordForm() {
  const { changePassword } = useAuth();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((er) => ({ ...er, [k]: undefined })); };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.current) next.current = "Enter your current password";
    if (form.next.length < 8) next.next = "Use at least 8 characters";
    if (form.confirm !== form.next) next.confirm = "Passwords do not match";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      await changePassword(form.current, form.next);
      toast.success("Password changed");
      setForm({ current: "", next: "", confirm: "" });
    } catch (err) {
      toast.error(err.message || "Could not change password");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid max-w-md gap-4">
      <Input label="Current password" type="password" autoComplete="current-password" value={form.current} onChange={set("current")} error={errors.current} />
      <Input label="New password" type="password" autoComplete="new-password" value={form.next} onChange={set("next")} error={errors.next} />
      <Input label="Confirm new password" type="password" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} error={errors.confirm} />
      <div><Button type="submit" variant="secondary" loading={saving}>Change password</Button></div>
    </form>
  );
}

const CHANNELS = [
  { key: "inApp", label: "In-app", hint: "Alerts inside ConnectVista" },
  { key: "email", label: "Email", hint: "Saved now, email delivery is coming soon" },
  { key: "push", label: "Push", hint: "Saved now, push delivery is coming soon" },
  { key: "sms", label: "SMS", hint: "Saved now, SMS delivery is coming soon" },
];
const CATEGORIES = [
  { key: "booking", label: "Bookings", hint: "Accepted, rejected, rescheduled, started, completed" },
  { key: "payment", label: "Payments", hint: "Invoices and payment receipts" },
  { key: "review", label: "Reviews", hint: "Provider replies to your reviews" },
  { key: "promotion", label: "Offers and promotions", hint: "Deals and product news" },
];

function Switch({ checked, onChange, label, hint, disabled }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{label}</p>
        {hint && <p className="text-xs text-ink-3">{hint}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx("relative h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", checked ? "border-brand-solid bg-brand-solid" : "border-line-strong bg-surface-2")}
      >
        <span aria-hidden="true" className={cx("absolute top-0.5 rounded-full bg-white shadow-xs transition-[left]", checked ? "left-[1.35rem]" : "left-0.5")} style={{ width: "1.125rem", height: "1.125rem" }} />
      </button>
    </div>
  );
}

function NotificationPreferences() {
  const [state, setState] = useState({ status: "loading", saved: null, draft: null });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setState({ status: "loading", saved: null, draft: null });
    try {
      const res = await seekerAccountAPI.getNotificationPreferences();
      if (!res.success) throw new Error(res.message);
      const prefs = { channels: res.data.channels, categories: res.data.categories };
      setState({ status: "ready", saved: prefs, draft: prefs });
    } catch {
      setState({ status: "error", saved: null, draft: null });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (group, key) => (value) => setState((s) => ({ ...s, draft: { ...s.draft, [group]: { ...s.draft[group], [key]: value } } }));
  const dirty = state.status === "ready" && JSON.stringify(state.draft) !== JSON.stringify(state.saved);

  const save = async () => {
    setSaving(true);
    try {
      const res = await seekerAccountAPI.updateNotificationPreferences(state.draft);
      if (!res.success) throw new Error(res.message);
      const prefs = { channels: res.data.channels, categories: res.data.categories };
      setState({ status: "ready", saved: prefs, draft: prefs });
      toast.success("Notification preferences saved");
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || "Could not save preferences");
    } finally {
      setSaving(false);
    }
  };

  if (state.status === "loading") return <div className="space-y-3" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>;
  if (state.status === "error") return <EmptyState icon={AlertCircle} title="Could not load preferences" description="Check your connection and try again." action={<Button onClick={load}>Retry</Button>} />;

  return (
    <div>
      <div className="grid gap-x-10 md:grid-cols-2">
        <fieldset>
          <legend className="text-xs font-semibold uppercase tracking-wide text-ink-3">Channels</legend>
          <div className="divide-y divide-line">
            {CHANNELS.map((c) => <Switch key={c.key} label={c.label} hint={c.hint} checked={!!state.draft.channels[c.key]} onChange={set("channels", c.key)} />)}
          </div>
        </fieldset>
        <fieldset className="mt-5 md:mt-0">
          <legend className="text-xs font-semibold uppercase tracking-wide text-ink-3">What to notify me about</legend>
          <div className="divide-y divide-line">
            {CATEGORIES.map((c) => <Switch key={c.key} label={c.label} hint={c.hint} checked={!!state.draft.categories[c.key]} onChange={set("categories", c.key)} />)}
          </div>
        </fieldset>
      </div>
      <p className="mt-3 text-xs text-ink-3">Account, security and verification messages are always delivered.</p>
      <div className="mt-4 flex gap-2">
        <Button onClick={save} loading={saving} disabled={!dirty}>Save preferences</Button>
        {dirty && <Button variant="ghost" onClick={() => setState((s) => ({ ...s, draft: s.saved }))}>Discard</Button>}
      </div>
    </div>
  );
}

function LogoutAllDevices() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [confirming, setConfirming] = useState(false);

  const run = async () => {
    setConfirming(false);
    setBusy(true);
    setError("");
    try {
      const res = await seekerAccountAPI.logoutAll();
      if (!res.success) throw new Error(res.message);
      clearSession();
      window.location.assign("/login");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Could not log out of all devices. You are still signed in here, please try again.");
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="text-sm text-ink-2">Ends every active session on phones, tablets and browsers, including this one. Use it if you lost a device or suspect someone else has access.</p>
      {error && <p role="alert" className="mt-3 flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger"><AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{error}</p>}
      <Button className="mt-4" variant="danger" loading={busy} onClick={() => setConfirming(true)} iconLeft={<ShieldCheck size={16} aria-hidden="true" />}>Log out of all devices</Button>
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        size="sm"
        title="Log out of all devices?"
        description="This ends every active session, including this one. You will need to log in again."
        footer={<><Button variant="secondary" onClick={() => setConfirming(false)}>Cancel</Button><Button variant="danger" onClick={run}>Log out everywhere</Button></>}
      />
    </div>
  );
}

const Section = ({ title, description, children }) => (
  <Card as="section" aria-label={title}>
    <h2 className="font-display text-h3 font-semibold text-ink">{title}</h2>
    {description && <p className="mt-1 text-sm text-ink-2">{description}</p>}
    <div className="mt-5">{children}</div>
  </Card>
);

const UserProfile = () => {
  const { user, profile, logout, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("overview");
  const [bookings, setBookings] = useState({ status: "loading", items: [] });
  const [favs, setFavs] = useState({ status: "idle", items: [] });
  const [viewing, setViewing] = useState(null);
  const [booking, setBooking] = useState(null);

  const name = user?.name || profile?.name || "Your account";
  const addr = profile?.address;
  const address = addr && (addr.street || addr.city) ? [addr.street, addr.city, addr.state, addr.pinCode].filter(Boolean).join(", ") : null;
  const memberSince = user?.createdAt ? new Date(user.createdAt).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : null;

  useEffect(() => {
    serviceAPI
      .getSeekerBookings({ limit: 50 })
      .then((r) => setBookings({ status: "ready", items: r.data?.bookings || [] }))
      .catch(() => setBookings({ status: "error", items: [] }));
  }, []);

  const loadFavs = useCallback(async () => {
    setFavs((f) => ({ ...f, status: "loading" }));
    try {
      const res = await serviceAPI.getFavoriteProviders();
      setFavs({ status: res.success ? "ready" : "error", items: res.data || [] });
    } catch {
      setFavs({ status: "error", items: [] });
    }
  }, []);
  useEffect(() => { if (tab === "favorites" && favs.status === "idle") loadFavs(); }, [tab, favs.status, loadFavs]);

  const stats = useMemo(() => ({
    total: bookings.items.length,
    active: bookings.items.filter((b) => ACTIVE_STATUSES.includes(b.status)).length,
    done: bookings.items.filter((b) => b.status === "completed").length,
  }), [bookings.items]);

  const removeFav = async (id) => {
    try {
      const res = await serviceAPI.removeFavoriteProvider(id);
      if (res.success) {
        setFavs((f) => ({ ...f, items: f.items.filter((x) => x.provider.id !== id) }));
        toast.success("Removed from favourites");
      }
    } catch {
      toast.error("Could not remove favourite");
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      toast.success("Logged out");
      navigate("/login");
    } catch {
      toast.error("Could not log out");
    }
  };

  const asProvider = (f) => ({
    _id: f.provider.id,
    businessName: f.provider.businessName,
    name: f.provider.name,
    businessAddress: f.provider.businessAddress,
    isVerified: f.provider.isVerified,
    category: f.provider.category,
    startingPrice: f.provider.startingPrice,
    rating: { average: f.provider.rating, count: f.provider.ratingCount },
  });

  return (
    <div className="container-page max-w-4xl py-6 sm:py-10">
      <SEO title="My profile" noindex />
      <header className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <span className="grid size-16 shrink-0 place-items-center rounded-panel bg-brand-solid font-display text-2xl font-semibold text-on-brand" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
          <div className="min-w-0">
            <h1 className="truncate text-h2 font-semibold text-ink">{name}</h1>
            <p className="text-sm text-ink-2">Service seeker{memberSince && <> · member since {memberSince}</>}</p>
          </div>
        </div>
        <Button variant="secondary" onClick={handleLogout} iconLeft={<LogOut size={16} aria-hidden="true" />}>Log out</Button>
      </header>

      <Tabs tabs={TABS} value={tab} onChange={setTab} aria-label="Profile sections" className="mb-6" />

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-3">
            <StatCard label="Bookings" value={bookings.status === "error" ? "-" : stats.total} icon={CalendarCheck} loading={bookings.status === "loading"} />
            <StatCard label="Active" value={bookings.status === "error" ? "-" : stats.active} loading={bookings.status === "loading"} />
            <StatCard label="Completed" value={bookings.status === "error" ? "-" : stats.done} icon={CircleCheck} loading={bookings.status === "loading"} />
          </div>
          <Section title="Contact details">
            <dl className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-start gap-3"><Mail size={18} className="mt-0.5 text-ink-3" aria-hidden="true" /><div className="min-w-0"><dt className="text-xs text-ink-3">Email</dt><dd className="break-words text-ink">{user?.email || "Not provided"}</dd></div></div>
              <div className="flex items-start gap-3"><Phone size={18} className="mt-0.5 text-ink-3" aria-hidden="true" /><div><dt className="text-xs text-ink-3">Phone</dt><dd className="text-ink">{user?.phone || profile?.user?.phone || "Not provided"}</dd></div></div>
              <div className="flex items-start gap-3 sm:col-span-2"><MapPin size={18} className="mt-0.5 text-ink-3" aria-hidden="true" /><div><dt className="text-xs text-ink-3">Address</dt><dd className="text-ink">{address || "No address saved yet"}</dd></div></div>
            </dl>
            <Button className="mt-5" variant="secondary" size="sm" onClick={() => setTab("settings")}>Edit details</Button>
          </Section>
        </div>
      )}

      {tab === "favorites" && (
        <>
          {favs.status === "loading" && <div className="grid gap-4 sm:grid-cols-2" aria-busy="true">{[0, 1].map((i) => <Skeleton key={i} className="h-36 w-full !rounded-card" />)}</div>}
          {favs.status === "error" && <EmptyState icon={AlertCircle} title="Could not load favourites" description="Check your connection and try again." action={<Button onClick={loadFavs}>Retry</Button>} />}
          {favs.status === "ready" && favs.items.length === 0 && (
            <EmptyState icon={Heart} title="No favourites yet" description="Tap the heart on a provider to keep them handy for next time." action={<Button as={Link} to="/user/services">Browse providers</Button>} />
          )}
          {favs.status === "ready" && favs.items.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2">
              {favs.items.map((f) => (
                <li key={f.favoriteId} className="flex flex-col rounded-card border border-line bg-surface p-4 shadow-xs">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="font-display text-lg font-semibold text-ink">{f.provider.businessName || f.provider.name}</h3>
                    {f.provider.isVerified && <Badge tone="success" icon={<ShieldCheck size={12} aria-hidden="true" />}>Verified</Badge>}
                  </div>
                  {f.provider.category && <p className="mt-0.5 text-sm text-ink-2">{f.provider.category}</p>}
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-ink-2">
                    <span className="inline-flex items-center gap-1.5"><Stars value={f.provider.rating} /><span className="tnum">{(f.provider.rating || 0).toFixed(1)} ({f.provider.ratingCount || 0})</span></span>
                    {f.provider.businessAddress?.city && <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden="true" />{f.provider.businessAddress.city}</span>}
                  </p>
                  {f.provider.startingPrice != null && <p className="mt-2"><Badge tone="brand" className="tnum">from {inr(f.provider.startingPrice)}</Badge></p>}
                  <div className="mt-4 flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setViewing(asProvider(f))}>View</Button>
                    <Button size="sm" variant="ghost" className="ml-auto text-danger hover:!bg-danger-soft" onClick={() => removeFav(f.provider.id)}>Remove</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "settings" && (
        <div className="space-y-6">
          <Section title="Personal details" description="Used on your bookings and to find providers near you.">
            <EditProfileForm profile={profile} user={user} />
          </Section>
          <Section title="Saved addresses" description="Used to fill in your bookings faster.">
            <SavedAddresses />
          </Section>
          <Section title="Login e-mail">
            <ChangeEmailForm currentEmail={user?.email} onChanged={() => refreshProfile()} />
          </Section>
          <Section title="Password">
            <PasswordForm />
          </Section>
          <Section title="Notifications" description="Choose how and when we get in touch.">
            <NotificationPreferences />
          </Section>
          <Section title="Security" description="Devices signed in to your account.">
            <div className="space-y-5">
              <SessionsList />
              <LogoutAllDevices />
            </div>
          </Section>
          <Section title="Privacy and account">
            <DataAndDeletion />
          </Section>
          <Section title="Appearance">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm text-ink-2">Switch between the light and dark theme.</p>
              <ThemeToggle className="border border-line-strong" />
            </div>
          </Section>
        </div>
      )}

      {viewing && (
        <ProviderProfileModal
          provider={viewing}
          onClose={() => setViewing(null)}
          onBook={(p) => { setViewing(null); setBooking(p); }}
          isFavorite
          onToggleFavorite={(id) => { setViewing(null); removeFav(id); }}
        />
      )}
      {booking && <BookingModal provider={booking} onClose={() => setBooking(null)} />}
    </div>
  );
};

export default UserProfile;
