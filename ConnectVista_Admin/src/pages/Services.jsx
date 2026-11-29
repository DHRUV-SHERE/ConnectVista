import { useState } from 'react';
import toast from 'react-hot-toast';
import { Pencil, Plus, Power, Trash2, Wrench } from 'lucide-react';
import { Button, Input, Modal, PageHeader, Textarea } from '../components/ui';
import DataTable from '../components/DataTable';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import { useServerList } from '../hooks/useServerList';
import {
  createAdminService, deleteAdminService, getAdminServices, getErrorMessage, updateAdminService,
} from '../services/api';
import { formatDate } from '../lib/format';

const EMPTY = { name: '', category: '', description: '', icon: '', isActive: true };

const validate = (f) => {
  const e = {};
  const name = f.name.trim();
  const category = f.category.trim();
  if (name.length < 2 || name.length > 150) e.name = 'Name must be 2-150 characters.';
  if (category.length < 2 || category.length > 100) e.category = 'Category must be 2-100 characters.';
  if (f.description.length > 500) e.description = 'Description can be at most 500 characters.';
  if (f.icon.length > 200) e.icon = 'Icon can be at most 200 characters.';
  return e;
};

function ServiceForm({ service, onClose, onSaved }) {
  const editing = !!service;
  const [form, setForm] = useState(() => (service ? {
    name: service.name || '', category: service.category || '', description: service.description || '',
    icon: service.icon || '', isActive: service.isActive !== false,
  } : EMPTY));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      description: form.description.trim(),
      isActive: form.isActive,
      ...(form.icon.trim() ? { icon: form.icon.trim() } : {}),
    };
    setSaving(true);
    try {
      if (editing) await updateAdminService(service._id, payload);
      else await createAdminService(payload);
      toast.success(editing ? 'Service updated' : 'Service created');
      onSaved();
    } catch (err) {
      if (err?.response?.status === 409) setErrors({ name: 'A service with this name already exists.' });
      else toast.error(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={saving ? undefined : onClose}
      dismissible={!saving}
      title={editing ? 'Edit service' : 'Add service'}
      description="Active services appear in the public catalog that providers and seekers see."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="service-form" loading={saving}>{editing ? 'Save changes' : 'Create service'}</Button>
        </>
      }
    >
      <form id="service-form" onSubmit={submit} noValidate className="space-y-4">
        <Input label="Name" required value={form.name} onChange={set('name')} error={errors.name} maxLength={150} autoComplete="off" />
        <Input label="Category" required value={form.category} onChange={set('category')} error={errors.category} maxLength={100} autoComplete="off"
          hint="Free text. A new name creates a new category." />
        <Textarea label="Description" rows={3} value={form.description} onChange={set('description')} error={errors.description} maxLength={500} />
        <Input label="Icon" value={form.icon} onChange={set('icon')} error={errors.icon} maxLength={200} hint="Optional icon name or URL." />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="size-4" checked={form.isActive} onChange={set('isActive')} />
          Active (visible in the catalog)
        </label>
      </form>
    </Modal>
  );
}

export default function Services() {
  const [active, setActive] = useState('all');
  const [form, setForm] = useState(null); // null | { service? }
  const [removing, setRemoving] = useState(null);

  const list = useServerList(getAdminServices, { isActive: active });

  const toggle = async (s) => {
    try {
      await updateAdminService(s._id, { isActive: s.isActive === false });
      toast.success(`${s.name} ${s.isActive === false ? 'activated' : 'deactivated'}`);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const remove = async (s) => {
    try {
      const res = await deleteAdminService(s._id);
      const d = res.data?.data || {};
      toast.success(d.softDeleted
        ? `${s.name} is used by ${d.providersUsing} provider${d.providersUsing === 1 ? '' : 's'}, so it was deactivated instead of deleted`
        : `${s.name} deleted`);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    setRemoving(null);
  };

  const columns = [
    { key: 'name', header: 'Service', primary: true, render: (s) => <span className="font-medium text-ink">{s.name}</span> },
    { key: 'category', header: 'Category' },
    { key: 'description', header: 'Description', className: 'max-w-md truncate', hideOnMobile: true },
    { key: 'created', header: 'Added', defaultHidden: true, accessor: (s) => formatDate(s.createdAt) },
    { key: 'status', header: 'Status', accessor: (s) => (s.isActive === false ? 'Inactive' : 'Active'),
      render: (s) => <StatusBadge status={s.isActive === false ? 'inactive' : 'active'} /> },
  ];

  return (
    <div>
      <PageHeader
        title="Services"
        description="Manage the service catalog. Services in use by providers are deactivated instead of deleted."
        actions={<Button iconLeft={<Plus size={16} />} onClick={() => setForm({})}>Add service</Button>}
      />
      <DataTable
        caption="Service catalog"
        exportName="service-catalog"
        columns={columns}
        {...list.tableProps}
        rowKey="_id"
        searchPlaceholder="Search name or description"
        exportName="services"
        onRowClick={(s) => setForm({ service: s })}
        rowActions={(s) => [
          { label: 'Edit', icon: Pencil, onClick: () => setForm({ service: s }) },
          { label: s.isActive === false ? 'Activate' : 'Deactivate', icon: Power, onClick: () => toggle(s) },
          { label: 'Delete', icon: Trash2, tone: 'danger', onClick: () => setRemoving(s) },
        ]}
        emptyIcon={Wrench}
        emptyTitle="No services"
        emptyDescription="Add a service to make it available in the catalog."
        emptyAction={<Button size="sm" iconLeft={<Plus size={15} />} onClick={() => setForm({})}>Add service</Button>}
        filters={
          <FilterSelect label="Status" value={active} onChange={setActive}
            options={[{ value: 'all', label: 'All services' }, { value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} />
        }
      />

      {form && (
        <ServiceForm
          key={form.service?._id || 'new'}
          service={form.service}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); list.reload(); }}
        />
      )}

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        tone="danger"
        title={removing ? `Delete ${removing.name}?` : ''}
        description="If any provider offers this service it is deactivated (hidden from the catalog) instead of deleted. Otherwise it is removed permanently."
        confirmLabel="Delete"
        onConfirm={() => remove(removing)}
      />
    </div>
  );
}
