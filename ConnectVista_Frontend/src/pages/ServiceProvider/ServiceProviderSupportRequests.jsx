import { useState, useEffect, useCallback, memo } from 'react';
import { Eye, Trash2, Plus, AlertCircle, Clock, CheckCircle, Flag, LifeBuoy, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { supportService } from '../../services/supportService';
import { useModal } from '../../contexts/ModalContext';
import NeedSupportModal from '../../components/NeedSupportModal';
import { Button, Select, Badge, Modal, Skeleton, EmptyState, PageHeader, Card } from '../../components/ui';

const statusTone = { open: 'danger', 'in-progress': 'warning', resolved: 'success', closed: 'neutral' };
const priorityTone = { low: 'success', medium: 'warning', high: 'danger', urgent: 'danger' };
const statusIcons = { open: AlertCircle, 'in-progress': Clock, resolved: CheckCircle, closed: CheckCircle };
const cap = (s = '') => s.charAt(0).toUpperCase() + s.slice(1);

const StatusBadge = ({ status }) => {
  const Icon = statusIcons[status] || AlertCircle;
  return <Badge tone={statusTone[status] || 'neutral'} icon={<Icon size={12} aria-hidden="true" />}>{cap(status)}</Badge>;
};
const PriorityBadge = ({ priority }) => (
  <Badge tone={priorityTone[priority] || 'neutral'} icon={<Flag size={12} aria-hidden="true" />}>{cap(priority)}</Badge>
);

const RequestRow = memo(function RequestRow({ request, onView, onDelete }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:grid sm:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_1fr_auto] sm:items-center sm:gap-4 sm:px-5">
      <div className="min-w-0">
        <p className="truncate font-medium text-ink">{request.title}</p>
        <p className="mt-0.5 text-sm text-ink-3 sm:hidden">
          {cap(request.category)} · {new Date(request.createdAt).toLocaleDateString()}
        </p>
      </div>
      <p className="hidden text-sm text-ink-2 sm:block">{cap(request.category)}</p>
      <div><PriorityBadge priority={request.priority} /></div>
      <div><StatusBadge status={request.status} /></div>
      <p className="tnum hidden text-sm text-ink-2 sm:block">{new Date(request.createdAt).toLocaleDateString()}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" iconLeft={<Eye size={16} />} onClick={() => onView(request)} aria-label={`View ${request.title}`}>
          <span className="sm:sr-only">View</span>
        </Button>
        <Button size="sm" variant="ghost" className="text-danger" iconLeft={<Trash2 size={16} />} onClick={() => onDelete(request._id)} aria-label={`Delete ${request.title}`}>
          <span className="sm:sr-only">Delete</span>
        </Button>
      </div>
    </li>
  );
});

const Detail = ({ label, children }) => (
  <div>
    <dt className="text-sm font-medium text-ink-3">{label}</dt>
    <dd className="mt-1 text-ink">{children}</dd>
  </div>
);

const ProviderSupportRequests = () => {
  const { confirm } = useModal();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  const fetchRequests = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const filters = {};
      if (statusFilter) filters.status = statusFilter;
      if (priorityFilter) filters.priority = priorityFilter;

      const response = await supportService.getMyRequests(page, limit, filters);
      if (response.success) {
        setRequests(response.data);
        setTotal(response.pagination.total);
      }
    } catch (err) {
      toast.error('Failed to load support requests');
      console.error(err);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [page, limit, statusFilter, priorityFilter]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const handleViewRequest = useCallback((request) => {
    setSelectedRequest(request);
    setShowModal(true);
  }, []);

  const handleDelete = useCallback(async (id) => {
    const ok = await confirm('Delete support request', 'This withdraws your request. You cannot undo this.', 'danger', 'Delete');
    if (!ok) return;
    try {
      const response = await supportService.deleteMyRequest(id);
      if (response.success) {
        toast.success('Request deleted successfully');
        fetchRequests();
      }
    } catch {
      toast.error('This request can no longer be withdrawn');
    }
  }, [fetchRequests, confirm]);

  const totalPages = Math.ceil(total / limit);
  const filtered = statusFilter || priorityFilter;

  return (
    <div>
      <PageHeader
        title="Support requests"
        description="Track the help requests you have sent to our team."
        actions={<Button iconLeft={<Plus size={18} />} onClick={() => setShowSupportModal(true)}>New request</Button>}
      />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Select aria-label="Filter by status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
          <option value="">All Status</option>
          <option value="open">Open</option>
          <option value="in-progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </Select>
        <Select aria-label="Filter by priority" value={priorityFilter} onChange={(e) => { setPriorityFilter(e.target.value); setPage(1); }}>
          <option value="">All Priority</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
          <option value="urgent">Urgent</option>
        </Select>
        <Select aria-label="Requests per page" value={limit} onChange={(e) => { setLimit(parseInt(e.target.value)); setPage(1); }}>
          <option value={10}>10 per page</option>
          <option value={20}>20 per page</option>
          <option value={50}>50 per page</option>
        </Select>
      </div>

      {loading ? (
        <Card padding="none" aria-busy="true">
          <ul className="divide-y divide-line">
            {Array.from({ length: 5 }).map((_, i) => (
              <li key={i} className="flex items-center gap-4 px-5 py-4">
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-6 w-20" />
                <Skeleton className="h-6 w-20" />
              </li>
            ))}
          </ul>
        </Card>
      ) : error ? (
        <EmptyState
          icon={AlertCircle}
          title="Could not load requests"
          description="Something went wrong while fetching your support requests."
          action={<Button variant="secondary" iconLeft={<RefreshCw size={16} />} onClick={fetchRequests}>Retry</Button>}
        />
      ) : requests.length === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title={filtered ? 'No matching requests' : 'No support requests yet'}
          description={filtered ? 'Try changing or clearing the filters.' : 'When you need help, create a request and our team will respond.'}
          action={<Button onClick={() => setShowSupportModal(true)} iconLeft={<Plus size={16} />}>Create Your First Request</Button>}
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="hidden gap-4 border-b border-line bg-surface-2 px-5 py-3 text-sm font-semibold text-ink-2 sm:grid sm:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_1fr_auto]">
            <span>Title</span><span>Category</span><span>Priority</span><span>Status</span><span>Date</span>
            <span className="w-[5.5rem]">Actions</span>
          </div>
          <ul className="divide-y divide-line">
            {requests.map((r) => (
              <RequestRow key={r._id} request={r} onView={handleViewRequest} onDelete={handleDelete} />
            ))}
          </ul>
        </Card>
      )}

      {!loading && !error && requests.length > 0 && (
        <div className="mt-5 flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="tnum text-sm text-ink-2">
            Showing {(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total} requests
          </p>
          <nav aria-label="Pagination" className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" disabled={page === 1} onClick={() => setPage(Math.max(1, page - 1))}>Previous</Button>
            {Array.from({ length: Math.min(totalPages, 5) }).map((_, i) => (
              <Button
                key={i + 1}
                size="sm"
                variant={page === i + 1 ? 'primary' : 'secondary'}
                aria-current={page === i + 1 ? 'page' : undefined}
                onClick={() => setPage(i + 1)}
              >
                {i + 1}
              </Button>
            ))}
            <Button size="sm" variant="secondary" disabled={page === totalPages} onClick={() => setPage(Math.min(totalPages, page + 1))}>Next</Button>
          </nav>
        </div>
      )}

      <Modal
        open={showModal && !!selectedRequest}
        onClose={() => setShowModal(false)}
        title="Request Details"
        size="lg"
        footer={<Button variant="secondary" onClick={() => setShowModal(false)}>Close</Button>}
      >
        {selectedRequest && (
          <dl className="space-y-4 pt-1">
            <Detail label="Title">{selectedRequest.title}</Detail>
            <Detail label="Description">
              <p className="whitespace-pre-wrap rounded-control bg-surface-2 p-4">{selectedRequest.description}</p>
            </Detail>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Detail label="Category">{cap(selectedRequest.category)}</Detail>
              <Detail label="Priority"><PriorityBadge priority={selectedRequest.priority} /></Detail>
              <Detail label="Status"><StatusBadge status={selectedRequest.status} /></Detail>
            </div>
            {selectedRequest.adminNotes && (
              <Detail label="Admin Notes">
                <p className="whitespace-pre-wrap rounded-control bg-surface-2 p-4">{selectedRequest.adminNotes}</p>
              </Detail>
            )}
            <p className="border-t border-line pt-4 text-sm text-ink-3">
              Created: {new Date(selectedRequest.createdAt).toLocaleString()}
            </p>
          </dl>
        )}
      </Modal>

      <NeedSupportModal
        isOpen={showSupportModal}
        onClose={() => setShowSupportModal(false)}
        onSuccess={() => { fetchRequests(); }}
      />
    </div>
  );
};

export default ProviderSupportRequests;
