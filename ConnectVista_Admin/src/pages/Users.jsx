import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Eye, UserCheck, UserRound, UserX, Users as UsersIcon, Wrench } from 'lucide-react';
import { Badge, Modal, PageHeader, Tabs, Button } from '../components/ui';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import { EMPTY_RANGE } from '../lib/format';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import { useServerList } from '../hooks/useServerList';
import { bulkUserStatus, getErrorMessage, getProviders, getSeekers, updateUserStatus } from '../services/api';
import { formatCurrency, formatDate, formatNumber, initials } from '../lib/format';

const uid = (row) => row.userId?._id || row.userId;
const joined = (row) => row.userId?.createdAt || row.createdAt;

function Avatar({ name, tone = 'brand' }) {
  return (
    <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${tone === 'brand' ? 'bg-brand-soft text-brand-ink' : 'bg-surface-2 text-ink-2'}`}>
      {initials(name)}
    </span>
  );
}

function Detail({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2 text-sm last:border-0">
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0 break-words text-right text-ink">{children || '-'}</dd>
    </div>
  );
}

export default function Users() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tab = pathname.endsWith('/providers') ? 'providers' : 'seekers';
  const initialQuery = params.get('q') || '';

  const [status, setStatus] = useState('all');
  const [verification, setVerification] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selectedUser, setSelectedUser] = useState(null);
  const [confirm, setConfirm] = useState(null); // { rows, activate }

  // Server-side pagination, search and filters. Seekers filter by account status;
  // providers filter by verification status (the providers endpoint has no account-status filter).
  const list = useServerList(
    tab === 'providers' ? getProviders : getSeekers,
    {
      _tab: tab,
      status: tab === 'providers' ? (verification === 'all' ? undefined : verification) : (status === 'all' ? undefined : status),
      from: range.from, to: range.to,
    },
    { initialQuery }
  );

  const isActive = (row) => row.userId?.isActive !== false;

  const applyStatus = async (targets, activate, reason) => {
    const ids = [...new Set(targets.map(uid).filter(Boolean))];
    try {
      if (ids.length === 1) {
        await updateUserStatus(ids[0], { isActive: activate });
        toast.success(`Account ${activate ? 'activated' : 'suspended'}`);
      } else {
        const res = await bulkUserStatus({ ids, isActive: activate, ...(reason ? { reason } : {}) });
        const d = res.data?.data || {};
        toast.success(`${d.modified ?? ids.length} ${(d.modified ?? ids.length) === 1 ? 'account' : 'accounts'} ${activate ? 'activated' : 'suspended'}`);
        if (d.skipped?.length) toast.error(`${d.skipped.length} skipped (not found or admin accounts)`);
      }
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    setConfirm(null);
    setSelectedUser(null);
    list.reload();
  };

  const name = (r) => r.businessName || r.name || r.userId?.email || 'Unnamed';

  const seekerCols = [
    { key: 'name', header: 'User', accessor: name, primary: true,
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={name(r)} />
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">{name(r)}</p>
            <p className="truncate text-xs text-ink-3">{r.userId?.email || '-'}</p>
          </div>
        </div>
      ) },
    { key: 'phone', header: 'Phone', accessor: (r) => r.userId?.phone || r.phone },
    { key: 'bookings', header: 'Bookings', align: 'right', accessor: (r) => r.totalBookings || 0 },
    { key: 'joined', header: 'Joined', accessor: (r) => joined(r) ? new Date(joined(r)).getTime() : null,
      render: (r) => formatDate(joined(r)), csv: (r) => formatDate(joined(r)) },
    { key: 'status', header: 'Status', accessor: (r) => (isActive(r) ? 'Active' : 'Suspended'),
      render: (r) => <StatusBadge status={isActive(r) ? 'active' : 'suspended'} /> },
  ];

  const providerCols = [
    { key: 'name', header: 'Provider', accessor: name, primary: true,
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={name(r)} tone="neutral" />
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">{name(r)}</p>
            <p className="truncate text-xs text-ink-3">{r.userId?.email || '-'}</p>
          </div>
        </div>
      ) },
    { key: 'service', header: 'Service', accessor: (r) => (typeof r.service === 'string' ? r.service : r.service?.name) },
    { key: 'earnings', header: 'Earnings', align: 'right', accessor: (r) => r.totalEarnings || 0, render: (r) => formatCurrency(r.totalEarnings), csv: (r) => r.totalEarnings || 0 },
    { key: 'jobs', header: 'Jobs', align: 'right', accessor: (r) => r.totalJobsCompleted || 0 },
    { key: 'verification', header: 'Verification', accessor: (r) => r.verificationStatus || 'pending',
      render: (r) => <StatusBadge status={r.verificationStatus === 'verified' ? 'approved' : r.verificationStatus || 'pending'} /> },
    { key: 'joined', header: 'Joined', defaultHidden: true, accessor: (r) => joined(r) ? new Date(joined(r)).getTime() : null,
      render: (r) => formatDate(joined(r)), csv: (r) => formatDate(joined(r)) },
    { key: 'status', header: 'Account', accessor: (r) => (isActive(r) ? 'Active' : 'Suspended'),
      render: (r) => <StatusBadge status={isActive(r) ? 'active' : 'suspended'} /> },
  ];

  const rowActions = (r) => [
    { label: 'View details', icon: Eye, onClick: () => setSelectedUser(r) },
    isActive(r)
      ? { label: 'Suspend account', icon: UserX, tone: 'danger', onClick: () => setConfirm({ rows: [r], activate: false }) }
      : { label: 'Activate account', icon: UserCheck, onClick: () => setConfirm({ rows: [r], activate: true }) },
  ];

  const bulkActions = [
    { label: 'Activate', icon: UserCheck, onClick: (rs) => setConfirm({ rows: rs, activate: true }) },
    { label: 'Suspend', icon: UserX, tone: 'danger', onClick: (rs) => setConfirm({ rows: rs, activate: false }) },
  ];

  const setTab = (id) => navigate(`/admin/users/${id}`);

  return (
    <div>
      <PageHeader title="Users" description="Seekers and service providers. Suspending an account signs the user out everywhere and blocks sign-in." />

      <Tabs
        value={tab}
        onChange={setTab}
        aria-label="User type"
        className="mb-4"
        tabs={[
          { id: 'seekers', label: 'Seekers', icon: <UserRound size={15} aria-hidden="true" />, count: tab === 'seekers' ? list.total : undefined },
          { id: 'providers', label: 'Providers', icon: <Wrench size={15} aria-hidden="true" />, count: tab === 'providers' ? list.total : undefined },
        ]}
      />

      <DataTable
        key={tab}
        caption={tab === 'providers' ? 'Providers' : 'Seekers'}
        columns={tab === 'providers' ? providerCols : seekerCols}
        {...list.tableProps}
        rowKey="_id"
        searchPlaceholder={tab === 'providers' ? 'Search provider, email, phone' : 'Search name, email, phone'}
        exportName={tab}
        rowActions={rowActions}
        bulkActions={bulkActions}
        onRowClick={setSelectedUser}
        emptyIcon={UsersIcon}
        emptyTitle={`No ${tab} found`}
        emptyDescription="Try changing the filters."
        filters={
          <>
            {tab === 'seekers' && (
              <FilterSelect label="Account status" value={status} onChange={setStatus}
                options={[{ value: 'all', label: 'All accounts' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Suspended' }]} />
            )}
            {tab === 'providers' && (
              <FilterSelect label="Verification" value={verification} onChange={setVerification}
                options={[{ value: 'all', label: 'Any verification' }, { value: 'approved', label: 'Approved' }, { value: 'pending', label: 'Pending' }, { value: 'rejected', label: 'Rejected' }]} />
            )}
            <DateRange value={range} onChange={setRange} label="Joined" />
          </>
        }
      />

      <Modal
        open={!!selectedUser}
        onClose={() => setSelectedUser(null)}
        title={selectedUser ? name(selectedUser) : ''}
        description={tab === 'providers' ? 'Provider profile' : 'Seeker profile'}
        footer={selectedUser && (
          isActive(selectedUser)
            ? <Button variant="danger-soft" iconLeft={<UserX size={15} />} onClick={() => setConfirm({ rows: [selectedUser], activate: false })}>Suspend account</Button>
            : <Button iconLeft={<UserCheck size={15} />} onClick={() => setConfirm({ rows: [selectedUser], activate: true })}>Activate account</Button>
        )}
      >
        {selectedUser && (
          <dl>
            <Detail label="Email">{selectedUser.userId?.email}</Detail>
            <Detail label="Phone">{selectedUser.userId?.phone || selectedUser.phone}</Detail>
            <Detail label="Account"><StatusBadge status={isActive(selectedUser) ? 'active' : 'suspended'} /></Detail>
            <Detail label="Joined">{formatDate(joined(selectedUser))}</Detail>
            {tab === 'providers' ? (
              <>
                <Detail label="Service">{typeof selectedUser.service === 'string' ? selectedUser.service : selectedUser.service?.name}</Detail>
                <Detail label="Verification"><StatusBadge status={selectedUser.verificationStatus === 'verified' ? 'approved' : selectedUser.verificationStatus || 'pending'} /></Detail>
                <Detail label="Jobs completed">{formatNumber(selectedUser.totalJobsCompleted)}</Detail>
                <Detail label="Total earnings">{formatCurrency(selectedUser.totalEarnings)}</Detail>
                {selectedUser.city && <Detail label="City">{selectedUser.city}</Detail>}
              </>
            ) : (
              <Detail label="Total bookings">{formatNumber(selectedUser.totalBookings)}</Detail>
            )}
          </dl>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        tone={confirm?.activate ? 'primary' : 'danger'}
        title={confirm ? `${confirm.activate ? 'Activate' : 'Suspend'} ${confirm.rows.length === 1 ? 'account' : `${confirm.rows.length} accounts`}?` : ''}
        description={confirm?.activate
          ? 'They will be able to sign in and use the platform again.'
          : 'Suspending signs them out of every device immediately and blocks sign-in until the account is reactivated.'}
        reasonLabel={confirm?.activate ? undefined : 'Reason (optional, recorded with the change)'}
        confirmLabel={confirm?.activate ? 'Activate' : 'Suspend'}
        onConfirm={(reason) => applyStatus(confirm.rows, confirm.activate, reason)}
      >
        {confirm && confirm.rows.length === 1 && <Badge tone="neutral">{name(confirm.rows[0])}</Badge>}
      </ConfirmDialog>
    </div>
  );
}
