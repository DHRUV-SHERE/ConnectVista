import { useState } from 'react';
import toast from 'react-hot-toast';
import { Eye, EyeOff, Flag, FlagOff, Star, Trash2 } from 'lucide-react';
import { Badge, Button, Modal, PageHeader } from '../components/ui';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import FilterSelect from '../components/FilterSelect';
import ConfirmDialog from '../components/ConfirmDialog';
import { useServerList } from '../hooks/useServerList';
import {
  deleteReview, flagReview, getAdminReviews, getErrorMessage, hideReview, unflagReview, unhideReview,
} from '../services/api';
import { EMPTY_RANGE, formatDate, formatDateTime } from '../lib/format';

const provider = (r) => r.providerId?.businessName || r.providerId?.name || 'Unknown provider';
const seeker = (r) => r.seekerId?.name || 'Unknown seeker';

function Stars({ value }) {
  return (
    <span className="inline-flex items-center gap-1 text-ink" aria-label={`${value} out of 5 stars`}>
      <Star size={14} aria-hidden="true" className="fill-warning text-warning" />
      <span className="tnum font-medium">{value}</span>
    </span>
  );
}

function State({ r }) {
  return (
    <span className="flex flex-wrap gap-1">
      {r.isHidden && <Badge tone="danger" dot>Hidden</Badge>}
      {r.isFlagged && <Badge tone="warning" dot>Flagged</Badge>}
      {!r.isHidden && !r.isFlagged && <Badge tone="success" dot>Visible</Badge>}
    </span>
  );
}

export default function Reviews() {
  const [rating, setRating] = useState('all');
  const [flagged, setFlagged] = useState('all');
  const [hidden, setHidden] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selected, setSelected] = useState(null);
  const [action, setAction] = useState(null); // { kind: 'flag'|'hide'|'delete', review }

  const list = useServerList(getAdminReviews, { rating, flagged, hidden, from: range.from, to: range.to });

  const run = async (fn, okMsg) => {
    try {
      await fn();
      toast.success(okMsg);
      setSelected(null);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    setAction(null);
  };

  const unflag = (r) => run(() => unflagReview(r._id), 'Flag removed');
  const unhide = (r) => run(() => unhideReview(r._id), 'Review is visible again');

  const rowActions = (r) => [
    r.isFlagged
      ? { label: 'Remove flag', icon: FlagOff, onClick: () => unflag(r) }
      : { label: 'Flag', icon: Flag, onClick: () => setAction({ kind: 'flag', review: r }) },
    r.isHidden
      ? { label: 'Unhide', icon: Eye, onClick: () => unhide(r) }
      : { label: 'Hide', icon: EyeOff, onClick: () => setAction({ kind: 'hide', review: r }) },
    { label: 'Delete', icon: Trash2, tone: 'danger', onClick: () => setAction({ kind: 'delete', review: r }) },
  ];

  const columns = [
    { key: 'review', header: 'Review', primary: true, accessor: (r) => r.reviewText,
      render: (r) => (
        <div className="min-w-0 max-w-md">
          <p className="line-clamp-2 text-ink">{r.reviewText || <span className="text-ink-3">No written comment</span>}</p>
          <p className="truncate text-xs text-ink-3">{seeker(r)} on {provider(r)}</p>
        </div>
      ) },
    { key: 'rating', header: 'Rating', accessor: (r) => r.rating, render: (r) => <Stars value={r.rating} /> },
    { key: 'date', header: 'Posted', accessor: (r) => formatDate(r.createdAt) },
    { key: 'state', header: 'State', accessor: (r) => [r.isHidden && 'Hidden', r.isFlagged && 'Flagged'].filter(Boolean).join(', ') || 'Visible', render: (r) => <State r={r} /> },
  ];

  const kind = action?.kind;
  const target = action?.review;

  return (
    <div>
      <PageHeader title="Reviews" description="Moderate seeker reviews. Hidden reviews disappear from public pages and no longer count toward a provider's rating." />
      <DataTable
        caption="Reviews"
        exportName="reviews"
        columns={columns}
        {...list.tableProps}
        rowKey="_id"
        searchPlaceholder="Search review text, seeker or provider"
        exportName="reviews"
        onRowClick={setSelected}
        rowActions={rowActions}
        emptyIcon={Star}
        emptyTitle="No reviews"
        emptyDescription="No reviews match these filters."
        filters={
          <>
            <FilterSelect label="Rating" value={rating} onChange={setRating}
              options={[{ value: 'all', label: 'Any rating' }, ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} star${n === 1 ? '' : 's'}` }))]} />
            <FilterSelect label="Flagged" value={flagged} onChange={setFlagged}
              options={[{ value: 'all', label: 'Flagged or not' }, { value: 'true', label: 'Flagged only' }, { value: 'false', label: 'Not flagged' }]} />
            <FilterSelect label="Visibility" value={hidden} onChange={setHidden}
              options={[{ value: 'all', label: 'Hidden or visible' }, { value: 'true', label: 'Hidden only' }, { value: 'false', label: 'Visible only' }]} />
            <DateRange value={range} onChange={setRange} label="Posted" />
          </>
        }
      />

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        size="lg"
        title={selected ? `Review of ${provider(selected)}` : ''}
        description={selected ? `${seeker(selected)} - ${formatDateTime(selected.createdAt)}` : ''}
        footer={selected && (
          <>
            <Button variant="danger-soft" iconLeft={<Trash2 size={15} />} onClick={() => setAction({ kind: 'delete', review: selected })}>Delete</Button>
            {selected.isFlagged
              ? <Button variant="secondary" iconLeft={<FlagOff size={15} />} onClick={() => unflag(selected)}>Remove flag</Button>
              : <Button variant="secondary" iconLeft={<Flag size={15} />} onClick={() => setAction({ kind: 'flag', review: selected })}>Flag</Button>}
            {selected.isHidden
              ? <Button iconLeft={<Eye size={15} />} onClick={() => unhide(selected)}>Unhide</Button>
              : <Button iconLeft={<EyeOff size={15} />} onClick={() => setAction({ kind: 'hide', review: selected })}>Hide</Button>}
          </>
        )}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Stars value={selected.rating} />
              <State r={selected} />
            </div>
            <p className="whitespace-pre-wrap rounded-control bg-surface-2 p-3 text-sm text-ink">{selected.reviewText || 'No written comment.'}</p>
            {selected.providerReply?.text && (
              <div className="rounded-control border border-line p-3 text-sm">
                <p className="text-xs font-semibold text-ink-3">Provider reply</p>
                <p className="mt-1 whitespace-pre-wrap text-ink">{selected.providerReply.text}</p>
              </div>
            )}
            {selected.isFlagged && <p className="text-sm text-warning">Flagged{selected.flagReason ? `: ${selected.flagReason}` : '.'}</p>}
            {selected.isHidden && <p className="text-sm text-danger">Hidden{selected.hiddenReason ? `: ${selected.hiddenReason}` : '.'}</p>}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!action}
        onClose={() => setAction(null)}
        tone={kind === 'delete' ? 'danger' : 'primary'}
        title={kind === 'flag' ? 'Flag this review?' : kind === 'hide' ? 'Hide this review?' : 'Delete this review?'}
        description={
          kind === 'flag' ? 'Flagged reviews stay visible but are marked for follow-up.'
            : kind === 'hide' ? 'It disappears from public and provider pages, and the provider rating is recalculated without it. You can unhide it later.'
              : 'Deleting hides the review everywhere and recalculates the provider rating. It is a soft delete: you can unhide it later from the Hidden filter.'
        }
        confirmLabel={kind === 'flag' ? 'Flag' : kind === 'hide' ? 'Hide' : 'Delete'}
        reasonLabel={kind === 'delete' ? undefined : 'Reason (optional)'}
        onConfirm={(reason) => {
          if (kind === 'flag') return run(() => flagReview(target._id, reason), 'Review flagged');
          if (kind === 'hide') return run(() => hideReview(target._id, reason), 'Review hidden');
          return run(() => deleteReview(target._id), 'Review deleted');
        }}
      />
    </div>
  );
}
