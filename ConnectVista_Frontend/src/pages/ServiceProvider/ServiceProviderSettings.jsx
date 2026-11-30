import { User, Lock, Bell, CreditCard, Shield, Mail, Phone, Globe, Download, Eye, EyeOff, Key, LogOut, Smartphone, Landmark, FileText, RefreshCw, AlertCircle } from 'lucide-react';
import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { settingsAPI } from '../../services/settingsAPI';
import { walletAPI } from '../../services/walletAPI';
import { clearSession } from '../../services/api';
import { SessionsList, ChangeEmailForm, DataAndDeletion } from '../../components/Common/AccountSections';
import { validateBank } from '../../components/ServiceProvider/providerUtils';
import { useModal } from '../../contexts/ModalContext';
import { Button, Input, Select, Card, Badge, Tabs, PageHeader, Skeleton, EmptyState, cx } from '../../components/ui';

const SectionCard = ({ icon, title, description, children }) => { const Icon = icon; return (
  <Card padding="none" as="section">
    <div className="flex items-start gap-3 border-b border-line px-5 py-4 sm:px-6">
      <span className="grid size-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
        <Icon size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h2 className="text-h3 font-semibold text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-3">{description}</p>}
      </div>
    </div>
    <div className="space-y-5 p-5 sm:p-6">{children}</div>
  </Card>
);};

const Switch = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onChange}
    className={cx(
      'relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
      checked ? 'bg-brand-solid' : 'bg-line-strong'
    )}
  >
    <span className={cx('absolute left-0.5 top-0.5 size-5 rounded-full bg-surface shadow-sm transition-transform', checked && 'translate-x-5')} />
  </button>
);

const PasswordField = ({ label, value, onChange, placeholder, autoComplete }) => {
  const [show, setShow] = useState(false);
  return (
    <Input
      label={label}
      type={show ? 'text' : 'password'}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      autoComplete={autoComplete}
      iconRight={
        <button
          type="button"
          onClick={() => setShow(!show)}
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={show}
          className="grid size-9 cursor-pointer place-items-center rounded-control text-ink-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      }
    />
  );
};

const NotifRow = ({ title, desc, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4">
    <div className="min-w-0">
      <p className="font-medium text-ink">{title}</p>
      <p className="text-sm text-ink-3">{desc}</p>
    </div>
    <Switch checked={checked} onChange={onChange} label={title} />
  </div>
);

const SettingsSkeleton = () => (
  <div aria-busy="true" className="space-y-4">
    <Skeleton className="h-11 w-full max-w-xl" />
    <Card padding="none">
      <div className="space-y-5 p-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
      </div>
    </Card>
  </div>
);

const CHANNELS = [
  ['inApp', 'In-app notifications', 'Alerts inside ConnectVista. Turning this off hides all non-essential alerts.'],
  ['email', 'Email', 'Booking confirmations and reminders'],
  ['push', 'Push', 'Real-time updates and new messages'],
  ['sms', 'SMS', 'Urgent alerts and codes'],
];
const CATEGORIES = [
  ['booking', 'Bookings', 'New requests, reschedules and cancellations'],
  ['payment', 'Payments', 'Invoices paid, payouts and wallet activity'],
  ['review', 'Reviews', 'New reviews from customers'],
  ['promotion', 'Promotions', 'Offers and product news'],
];

const TABS = [
  { id: 'account', label: 'Account', icon: <User size={16} aria-hidden="true" /> },
  { id: 'security', label: 'Security', icon: <Lock size={16} aria-hidden="true" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell size={16} aria-hidden="true" /> },
  { id: 'payout', label: 'Payout', icon: <Landmark size={16} aria-hidden="true" /> },
  { id: 'privacy', label: 'Privacy', icon: <Shield size={16} aria-hidden="true" /> },
  { id: 'billing', label: 'Billing', icon: <CreditCard size={16} aria-hidden="true" /> },
];

const Settings = () => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [tab, setTab] = useState('account');
  const { confirm } = useModal();
  const [prefs, setPrefs] = useState(null); // { channels, categories, locked }
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [prefsError, setPrefsError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [bankErrors, setBankErrors] = useState({});

  const [profileData, setProfileData] = useState({
    name: '',
    email: '',
    phone: '',
    businessName: '',
    businessLocation: '',
    businessRegistration: '',
  });

  const [passwordData, setPasswordData] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const [billingInfo, setBillingInfo] = useState({ currentPlan: null, paymentMethod: null, recentInvoices: [] });

  const [bankDetails, setBankDetails] = useState({ accountHolder: '', accountNumber: '', bankName: '', ifscCode: '' });

  const loadBankDetails = useCallback(async () => {
    try {
      const response = await walletAPI.getWalletDetails();
      if (response.success && response.data.bankDetails) {
        setBankDetails(response.data.bankDetails);
      }
    } catch (error) {
      console.error('Load bank details error:', error);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);
      const response = await settingsAPI.getSettings();
      if (response.success) {
        const { user = {}, provider = {}, billing = {} } = response.data;
        setProfileData({
          name: provider?.name || '',
          email: user?.email || '',
          phone: user?.phone || '',
          businessName: provider?.businessName || '',
          businessLocation: provider?.businessAddress?.street || '',
          businessRegistration: provider?.businessRegistration || '',
        });
        setBillingInfo({
          currentPlan: billing?.currentPlan || null,
          paymentMethod: billing?.paymentMethod || null,
          recentInvoices: billing?.recentInvoices || [],
        });
      }
    } catch (error) {
      console.error('Load settings error:', error);
      toast.error('Failed to load settings');
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
    loadBankDetails();
  }, [loadSettings, loadBankDetails]);

  const handleBankSave = async () => {
    const errs = validateBank(bankDetails);
    setBankErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      setSaveLoading(true);
      const response = await walletAPI.updateBankDetails(bankDetails);
      if (response.success) {
        toast.success('Bank details saved');
      }
    } catch (error) {
      toast.error(error.message || 'Failed to update bank details');
    } finally {
      setSaveLoading(false);
    }
  };

  const handleSave = async () => {
    if ((profileData.name || '').trim().length < 2) { toast.error('Enter the business owner name (at least 2 characters).'); return; }
    if (profileData.phone && !/^[0-9+\-\s]{10,15}$/.test(profileData.phone.trim())) { toast.error('Enter a valid phone number.'); return; }
    try {
      setProfileSaving(true);
      const response = await settingsAPI.updateProfile(profileData);
      if (response.success) {
        toast.success('Profile updated');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update profile');
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordChange = async () => {
    if (!passwordData.currentPassword) { toast.error('Enter your current password.'); return; }
    if (passwordData.newPassword.length < 6) { toast.error('The new password must be at least 6 characters.'); return; }
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast.error('New passwords do not match');
      return;
    }
    try {
      setPasswordSaving(true);
      const response = await settingsAPI.changePassword({
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });
      if (response.success) {
        toast.success('Password updated');
        setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to change password');
    } finally {
      setPasswordSaving(false);
    }
  };

  const loadPrefs = useCallback(async () => {
    try {
      setPrefsLoading(true);
      setPrefsError(false);
      const res = await settingsAPI.getNotificationPreferences();
      if (res.success) setPrefs(res.data);
      else setPrefsError(true);
    } catch {
      setPrefsError(true);
    } finally {
      setPrefsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'notifications' && !prefs && !prefsLoading && !prefsError) loadPrefs();
  }, [tab, prefs, prefsLoading, prefsError, loadPrefs]);

  // optimistic toggle, rolled back if the save fails
  const togglePref = async (group, key) => {
    const previous = prefs;
    const next = { ...prefs, [group]: { ...prefs[group], [key]: !prefs[group][key] } };
    setPrefs(next);
    try {
      const res = await settingsAPI.updateNotificationPreferences({ [group]: { [key]: next[group][key] } });
      if (res.success) setPrefs(res.data);
      toast.success('Notification preferences saved');
    } catch (error) {
      setPrefs(previous);
      toast.error(error.response?.data?.message || 'Could not save preferences');
    }
  };

  const handleLogoutAllDevices = async () => {
    const ok = await confirm('Log out of all devices', 'You will be signed out everywhere, including this device, and will need to log in again.');
    if (!ok) return;
    try {
      setLoggingOut(true);
      await settingsAPI.logoutAll();
    } catch (error) {
      // an expired session is already logged out; anything else we surface
      if (error.response?.status !== 401) {
        toast.error(error.response?.data?.message || 'Could not log out of all devices');
        setLoggingOut(false);
        return;
      }
    }
    clearSession();
    window.location.assign('/login');
  };

  const setProfile = (k) => (e) => setProfileData({ ...profileData, [k]: e.target.value });
  const setPassword = (k) => (e) => setPasswordData({ ...passwordData, [k]: e.target.value });
  const setBank = (k, fn) => (e) => { setBankDetails({ ...bankDetails, [k]: fn ? fn(e.target.value) : e.target.value }); setBankErrors((er) => ({ ...er, [k]: undefined })); };

  return (
    <div>
      <PageHeader title="Settings" description="Manage your account, security, notifications and payouts." />

      {loading ? (
        <SettingsSkeleton />
      ) : loadError ? (
        <EmptyState
          icon={AlertCircle}
          title="Could not load settings"
          description="Something went wrong while fetching your settings."
          action={<Button variant="secondary" iconLeft={<RefreshCw size={16} />} onClick={() => { loadSettings(); loadBankDetails(); }}>Retry</Button>}
        />
      ) : (
        <>
          <Tabs tabs={TABS} value={tab} onChange={setTab} aria-label="Settings sections" className="mb-6" />

          <div className="max-w-3xl">
            {tab === 'account' && (
              <SectionCard icon={User} title="Profile information" description="How you appear to customers.">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input label="Business owner" iconLeft={<User size={16} />} value={profileData.name} onChange={setProfile('name')} autoComplete="name" />
                  <Input label="Phone number" type="tel" iconLeft={<Phone size={16} />} value={profileData.phone} onChange={setProfile('phone')} autoComplete="tel" />
                </div>
                <Input label="Email address" type="email" iconLeft={<Mail size={16} />} value={profileData.email} readOnly aria-readonly="true" hint="Change your login e-mail in the Security tab." className="cursor-not-allowed bg-surface-2 text-ink-2" />
                <Input label="Business location" iconLeft={<Globe size={16} />} value={profileData.businessLocation} onChange={setProfile('businessLocation')} />
                <Input label="Business registration" iconLeft={<FileText size={16} />} value={profileData.businessRegistration} placeholder="Not provided" readOnly aria-readonly="true" className="cursor-not-allowed bg-surface-2 text-ink-2" />
                <Button onClick={handleSave} loading={profileSaving}>Save changes</Button>
              </SectionCard>
            )}

            {tab === 'security' && (
              <div className="space-y-6">
                <SectionCard icon={Key} title="Change password">
                  <form
                    className="space-y-4"
                    onSubmit={(e) => { e.preventDefault(); handlePasswordChange(); }}
                  >
                    <PasswordField label="Current password" placeholder="Enter current password" value={passwordData.currentPassword} onChange={setPassword('currentPassword')} autoComplete="current-password" />
                    <PasswordField label="New password" placeholder="Enter new password" value={passwordData.newPassword} onChange={setPassword('newPassword')} autoComplete="new-password" />
                    <PasswordField label="Confirm new password" placeholder="Confirm new password" value={passwordData.confirmPassword} onChange={setPassword('confirmPassword')} autoComplete="new-password" />
                    <Button type="submit" loading={passwordSaving}>Update password</Button>
                  </form>
                </SectionCard>

                <SectionCard icon={Mail} title="Login e-mail">
                  <ChangeEmailForm currentEmail={profileData.email} onChanged={(email) => setProfileData((p) => ({ ...p, email: email || p.email }))} />
                </SectionCard>

                <SectionCard icon={Smartphone} title="Active sessions" description="Devices currently signed in to your account.">
                  <SessionsList />
                  <Button variant="secondary" className="border-danger text-danger" iconLeft={<LogOut size={16} />} onClick={handleLogoutAllDevices} loading={loggingOut}>
                    Log out of all devices
                  </Button>
                </SectionCard>
              </div>
            )}

            {tab === 'notifications' && (
              <div className="space-y-6">
                {prefsLoading || (!prefs && !prefsError) ? (
                  <Card><div className="space-y-4" aria-busy="true">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div></Card>
                ) : prefsError || !prefs ? (
                  <EmptyState icon={AlertCircle} title="Could not load preferences" description="Check your connection and try again."
                    action={<Button variant="secondary" iconLeft={<RefreshCw size={16} />} onClick={loadPrefs}>Retry</Button>} />
                ) : (
                  <>
                    <SectionCard icon={Bell} title="Channels" description="Where we reach you.">
                      {CHANNELS.map(([key, title, desc], i) => (
                        <div key={key} className="space-y-5">
                          {i > 0 && <div className="border-t border-line" />}
                          <NotifRow title={title} desc={desc} checked={!!prefs.channels?.[key]} onChange={() => togglePref('channels', key)} />
                        </div>
                      ))}
                    </SectionCard>
                    <SectionCard icon={Bell} title="What to notify me about">
                      {CATEGORIES.map(([key, title, desc], i) => (
                        <div key={key} className="space-y-5">
                          {i > 0 && <div className="border-t border-line" />}
                          <NotifRow title={title} desc={desc} checked={!!prefs.categories?.[key]} onChange={() => togglePref('categories', key)} />
                        </div>
                      ))}
                      <p className="text-sm text-ink-3">System and verification updates are always delivered.</p>
                    </SectionCard>
                  </>
                )}
              </div>
            )}

            {tab === 'payout' && (
              <SectionCard icon={Landmark} title="Payout & bank details" description="Where your earnings are sent.">
                <Input label="Account holder name" placeholder="Full name as per bank records" value={bankDetails.accountHolder} error={bankErrors.accountHolder} onChange={setBank('accountHolder')} />
                <Input label="Account number" placeholder="Enter your account number" inputMode="numeric" value={bankDetails.accountNumber} error={bankErrors.accountNumber} onChange={setBank('accountNumber')} />
                <Input label="Bank name" placeholder="e.g. HDFC Bank" value={bankDetails.bankName} error={bankErrors.bankName} onChange={setBank('bankName')} />
                <Input label="IFSC code" placeholder="Enter 11-digit IFSC code" value={bankDetails.ifscCode} error={bankErrors.ifscCode} onChange={setBank('ifscCode', (v) => v.toUpperCase())} />
                <Button onClick={handleBankSave} loading={saveLoading}>Update bank details</Button>
              </SectionCard>
            )}

            {tab === 'privacy' && (
              <SectionCard icon={Shield} title="Privacy & data" description="Export your data or close your account.">
                <DataAndDeletion />
              </SectionCard>
            )}

            {tab === 'billing' && (
              <SectionCard icon={CreditCard} title="Billing & subscription">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-surface-2 p-4">
                  <div>
                    <p className="text-sm font-medium text-ink-2">Current Plan</p>
                    <p className="font-display text-xl font-semibold text-brand">
                      {billingInfo.currentPlan ? billingInfo.currentPlan.plan : 'No Active Plan'}
                    </p>
                    <p className="text-sm text-ink-3">
                      {billingInfo.currentPlan ? `₹${billingInfo.currentPlan.amount} / ${billingInfo.currentPlan.duration}` : 'Subscribe to a plan to start'}
                    </p>
                  </div>
                  {!billingInfo.currentPlan && (
                    <Button as={Link} to="/service-provider/subscription" variant="secondary" size="sm">View Plans</Button>
                  )}
                </div>

                {billingInfo.paymentMethod && (
                  <div>
                    <h3 className="mb-2 font-semibold text-ink">Payment Method</h3>
                    <div className="flex items-center gap-4 rounded-control border border-line p-4">
                      <span className="grid size-11 place-items-center rounded-control bg-surface-2 text-ink-2">
                        <CreditCard size={22} aria-hidden="true" />
                      </span>
                      <div>
                        <p className="tnum font-medium text-ink">•••• •••• •••• {billingInfo.paymentMethod.cardLast4}</p>
                        <p className="text-sm text-ink-3">{billingInfo.paymentMethod.cardType}</p>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="mb-2 font-semibold text-ink">Recent Invoices</h3>
                  {billingInfo.recentInvoices.length > 0 ? (
                    <ul className="divide-y divide-line rounded-control border border-line">
                      {billingInfo.recentInvoices.map((invoice, index) => (
                        <li key={index} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                          <div className="min-w-0">
                            <span className="tnum font-medium text-ink">{new Date(invoice.createdAt).toLocaleDateString()}</span>
                            <span className="ml-2 text-ink-3">{invoice.plan}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="tnum font-semibold text-ink">₹{invoice.amount}</span>
                            <Badge tone={invoice.status === 'success' ? 'success' : 'warning'} className="capitalize">
                              {invoice.status === 'success' ? 'Paid' : invoice.status}
                            </Badge>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-ink-3">No invoices found</p>
                  )}
                </div>
              </SectionCard>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default Settings;
