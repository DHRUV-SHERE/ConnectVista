import { Suspense, lazy } from 'react';
import { BarChart3 } from 'lucide-react';
import { EmptyState, Skeleton } from '../ui';

// recharts lives in the "charts" manual chunk and loads only when a chart renders.
const LazyTrend = lazy(() => import('./Charts').then((m) => ({ default: m.TrendChart })));
const LazyDonut = lazy(() => import('./Charts').then((m) => ({ default: m.DonutChart })));

function Fallback({ height }) {
  return <Skeleton className="w-full" style={{ height }} />;
}

const hasData = (data) => Array.isArray(data) && data.length > 0;

export function TrendChart({ height = 240, loading, data, ...props }) {
  if (loading) return <Fallback height={height} />;
  if (!hasData(data)) return <EmptyState icon={BarChart3} title="No data for this period" className="py-8" />;
  return (
    <Suspense fallback={<Fallback height={height} />}>
      <LazyTrend height={height} data={data} {...props} />
    </Suspense>
  );
}

export function DonutChart({ height = 220, loading, data, ...props }) {
  if (loading) return <Fallback height={height} />;
  if (!hasData(data)) return <EmptyState icon={BarChart3} title="No data yet" className="py-8" />;
  return (
    <Suspense fallback={<Fallback height={height} />}>
      <LazyDonut height={height} data={data} {...props} />
    </Suspense>
  );
}
