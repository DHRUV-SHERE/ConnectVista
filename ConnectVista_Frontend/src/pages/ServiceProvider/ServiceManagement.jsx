import { memo, useState, useEffect, useMemo, useCallback } from 'react';
import { Save, Wrench, Check, ArrowLeft, Search, AlertCircle, RefreshCw, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { serviceAPI } from '../../services/serviceAPI';
import serviceCategoriesData from '../../data/services.json';
import {
  Button, Input, Textarea, Card, Badge, Skeleton, EmptyState, PageHeader, cx,
} from '../../components/ui';

function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

const CategoryOption = memo(function CategoryOption({ category, selected, onSelect }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={() => onSelect(category.id)}
      className={cx(
        'flex w-full items-start gap-3 rounded-card border p-4 text-left cursor-pointer transition-colors',
        selected ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2'
      )}
    >
      <span className={cx('grid size-9 shrink-0 place-items-center rounded-control', selected ? 'bg-brand-solid text-on-brand' : 'bg-surface-2 text-ink-3')}>
        {selected ? <Check size={18} aria-hidden="true" /> : <Wrench size={18} aria-hidden="true" />}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-ink break-words">{category.name}</span>
        <span className="block text-sm text-ink-2 tnum">{category.subServices.length} specializations</span>
      </span>
    </button>
  );
});

const SubServiceOption = memo(function SubServiceOption({ name, checked, onToggle }) {
  return (
    <label
      className={cx(
        'flex items-center gap-3 rounded-control border px-3 py-2.5 cursor-pointer transition-colors min-h-11',
        checked ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:bg-surface-2'
      )}
    >
      <input type="checkbox" checked={checked} onChange={() => onToggle(name)} className="size-4 shrink-0" />
      <span className="text-sm font-medium text-ink break-words">{name}</span>
    </label>
  );
});

function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading services" className="space-y-6">
      <Card>
        <Skeleton className="h-6 w-56" />
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[4.5rem] rounded-card!" />)}
        </div>
      </Card>
      <Skeleton className="h-40 rounded-card!" />
    </div>
  );
}

export default function ServiceManagement() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedService, setSelectedService] = useState('');
  const [selectedSubServices, setSelectedSubServices] = useState([]);
  const [customService, setCustomService] = useState('');
  const [customReview, setCustomReview] = useState(null); // { status, reviewNote } of a saved custom service
  const [hasCustomService, setHasCustomService] = useState(false);
  const [search, setSearch] = useState('');
  const query = useDebounced(search, 300);

  const serviceCategories = useMemo(() => serviceCategoriesData?.serviceCategories || [], []);

  const loadServiceData = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);
      const response = await serviceAPI.getProviderService();
      if (response.success && response.data) {
        const ps = response.data;
        if (ps.mainService) setSelectedService(ps.mainService.name);
        if (ps.subServices && ps.subServices.length > 0) {
          setSelectedSubServices(ps.subServices.map((sub) => sub.name));
        }
        if (ps.mainService?.name === 'other' && ps.customService) {
          setHasCustomService(true);
          setCustomService(ps.customService.name || '');
          setCustomReview({ status: ps.customService.status, note: ps.customService.reviewNote });
        }
      }
    } catch (error) {
      console.error('Failed to load service data:', error);
      toast.error('Failed to load service data');
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServiceData();
  }, [loadServiceData]);

  const handleServiceSelect = useCallback((serviceId) => {
    setSelectedService((prev) => {
      if (prev !== serviceId) setSelectedSubServices([]); // clear sub-services when changing main service
      return serviceId;
    });
  }, []);

  const handleSubServiceToggle = useCallback((sub) => {
    setSelectedSubServices((prev) => (prev.includes(sub) ? prev.filter((s) => s !== sub) : [...prev, sub]));
  }, []);

  const handleSave = async () => {
    if (!selectedService && !hasCustomService) {
      toast.error('Please select at least one service category');
      return;
    }
    if (hasCustomService && !customService.trim()) {
      toast.error('Please describe your custom service');
      return;
    }
    setSaving(true);
    try {
      const response = await serviceAPI.saveProviderService({
        categoryKey: hasCustomService ? 'other' : selectedService,
        subServiceKeys: hasCustomService ? [] : selectedSubServices,
        customServiceName: hasCustomService ? customService : null,
      });
      if (response.success) toast.success('Services updated successfully!');
    } catch (error) {
      console.error('Failed to save services:', error);
      toast.error(error.message || 'Failed to save services');
    } finally {
      setSaving(false);
    }
  };

  const filteredCategories = useMemo(() => {
    if (!query) return serviceCategories;
    const q = query.toLowerCase();
    return serviceCategories.filter(
      (c) => c.name.toLowerCase().includes(q) || c.subServices.some((s) => s.toLowerCase().includes(q))
    );
  }, [serviceCategories, query]);

  const selectedCategory = useMemo(
    () => serviceCategories.find((c) => c.id === selectedService),
    [serviceCategories, selectedService]
  );

  const header = (
    <PageHeader
      breadcrumb={
        <Link to="/service-provider/profile" className="inline-flex items-center gap-1.5 hover:text-ink">
          <ArrowLeft size={16} aria-hidden="true" /> Back to profile
        </Link>
      }
      title="Service management"
      description="Choose your primary category and the specializations you offer."
    />
  );

  if (loading) return <div>{header}<PageSkeleton /></div>;

  if (loadError) {
    return (
      <div>
        {header}
        <EmptyState
          icon={AlertCircle}
          title="Could not load your services"
          description="Check your connection and try again."
          action={<Button onClick={loadServiceData} iconLeft={<RefreshCw size={16} aria-hidden="true" />}>Retry</Button>}
        />
      </div>
    );
  }

  return (
    <div>
      {header}

      <div className="space-y-6 pb-4">
        <Card>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-h3 font-semibold text-ink">Primary category</h2>
              <p className="mt-1 text-sm text-ink-2">Pick the one category that best describes your business.</p>
            </div>
            <Input
              type="search"
              aria-label="Search categories"
              placeholder="Search categories"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              iconLeft={<Search size={18} aria-hidden="true" />}
              wrapperClassName="sm:w-64"
              disabled={hasCustomService}
            />
          </div>

          <div
            role="radiogroup"
            aria-label="Primary service category"
            className={cx('mt-5 grid gap-3 sm:grid-cols-2', hasCustomService && 'opacity-50 pointer-events-none')}
            aria-disabled={hasCustomService || undefined}
          >
            {filteredCategories.map((c) => (
              <CategoryOption key={c.id} category={c} selected={selectedService === c.id && !hasCustomService} onSelect={handleServiceSelect} />
            ))}
          </div>
          {filteredCategories.length === 0 && (
            <p className="mt-5 text-sm text-ink-2">No category matches &ldquo;{query}&rdquo;.</p>
          )}
        </Card>

        {selectedCategory && !hasCustomService && (
          <Card className="animate-rise">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-h3 font-semibold text-ink">{selectedCategory.name} specializations</h2>
                <p className="mt-1 text-sm text-ink-2">Select any that apply (optional).</p>
              </div>
              <Badge tone="brand" className="tnum">{selectedSubServices.length} selected</Badge>
            </div>
            <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {selectedCategory.subServices.map((s) => (
                <SubServiceOption key={s} name={s} checked={selectedSubServices.includes(s)} onToggle={handleSubServiceToggle} />
              ))}
            </div>
          </Card>
        )}

        <Card>
          <h2 className="text-h3 font-semibold text-ink">Custom service</h2>
          <p className="mt-1 text-sm text-ink-2">Offer something that is not in the list above.</p>
          <label className="mt-4 flex items-start gap-3 rounded-control border border-line p-3.5 cursor-pointer hover:bg-surface-2">
            <input
              type="checkbox"
              checked={hasCustomService}
              onChange={(e) => setHasCustomService(e.target.checked)}
              className="mt-1 size-4 shrink-0"
            />
            <span>
              <span className="block font-medium text-ink">Other (not listed)</span>
              <span className="block text-sm text-ink-2">This replaces the category selection above.</span>
            </span>
          </label>
          {hasCustomService && (
            <Textarea
              label="Service name"
              maxLength={100}
              placeholder="e.g. Drone repair"
              value={customService}
              onChange={(e) => setCustomService(e.target.value)}
              hint="Custom services are submitted for admin approval before customers can see them."
              wrapperClassName="mt-4"
              rows={2}
            />
          )}
          {hasCustomService && customReview && (
            <p className="mt-3 text-sm text-ink-2" role="status">
              Status: <strong className="text-ink">{customReview.status === 'approved' ? 'Approved' : customReview.status === 'rejected' ? 'Not approved' : 'Waiting for admin review'}</strong>
              {customReview.note ? ` - ${customReview.note}` : ''}
            </p>
          )}
        </Card>

        <Card tone="muted" padding="sm">
          <div className="flex items-start gap-3">
            <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-brand" />
            <ul className="space-y-1 text-sm text-ink-2">
              <li>You can have one primary category, with several specializations inside it.</li>
              <li>Custom services need admin approval before they go live.</li>
              <li>You can change your services at any time.</li>
            </ul>
          </div>
        </Card>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button as={Link} to="/service-provider/profile" variant="secondary">Cancel</Button>
          <Button onClick={handleSave} loading={saving} iconLeft={<Save size={18} aria-hidden="true" />}>
            {saving ? 'Saving' : 'Save services'}
          </Button>
        </div>
      </div>
    </div>
  );
}
