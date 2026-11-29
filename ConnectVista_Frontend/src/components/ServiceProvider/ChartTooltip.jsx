export default function ChartTooltip({ active, payload, label, format }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-control border border-line bg-surface px-3 py-2 text-sm text-ink shadow-md">
      <p className="mb-1 font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-ink-2">
          <span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.color || p.fill || p.stroke }} />
          {p.name}: <span className="tnum font-semibold text-ink">{format ? format(p.value, p.dataKey) : p.value}</span>
        </p>
      ))}
    </div>
  );
}
