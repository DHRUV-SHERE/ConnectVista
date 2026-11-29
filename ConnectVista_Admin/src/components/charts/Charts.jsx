import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';

// Recharts is heavy: this module is only ever loaded through ./index.jsx (React.lazy).
const SERIES = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
const axis = { fill: 'var(--ink-3)', fontSize: 12 };

function Tip({ active, payload, label, valueFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-control border border-line bg-surface px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold text-ink">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey ?? p.name} className="flex items-center gap-2 text-ink-2">
          <span className="size-2 rounded-full" style={{ background: p.color || p.payload?.fill }} aria-hidden="true" />
          {p.name}: <span className="tnum font-semibold text-ink">{valueFormatter ? valueFormatter(p.value) : p.value}</span>
        </p>
      ))}
    </div>
  );
}

/** series: [{ key, name }], data: rows with `label` + series keys */
export function TrendChart({ data, series, stacked = false, kind = 'area', valueFormatter, height = 240 }) {
  const common = { data, margin: { top: 8, right: 8, left: 0, bottom: 0 } };
  return (
    <ResponsiveContainer width="100%" height={height}>
      {kind === 'bar' ? (
        <BarChart {...common}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: 'var(--line)' }} />
          <YAxis tick={axis} tickLine={false} axisLine={false} width={48} allowDecimals={false} tickFormatter={valueFormatter} />
          <Tooltip content={<Tip valueFormatter={valueFormatter} />} cursor={{ fill: 'var(--surface-2)' }} />
          {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: 'var(--ink-2)' }} />}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId={stacked ? 'a' : undefined} fill={SERIES[i % SERIES.length]} radius={stacked ? 0 : [3, 3, 0, 0]} maxBarSize={36} />
          ))}
        </BarChart>
      ) : (
        <AreaChart {...common}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES[i % SERIES.length]} stopOpacity={0.22} />
                <stop offset="100%" stopColor={SERIES[i % SERIES.length]} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: 'var(--line)' }} />
          <YAxis tick={axis} tickLine={false} axisLine={false} width={48} allowDecimals={false} tickFormatter={valueFormatter} />
          <Tooltip content={<Tip valueFormatter={valueFormatter} />} />
          {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: 'var(--ink-2)' }} />}
          {series.map((s, i) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={SERIES[i % SERIES.length]} strokeWidth={2} fill={`url(#g-${s.key})`} />
          ))}
        </AreaChart>
      )}
    </ResponsiveContainer>
  );
}

/** data: [{ name, value }] */
export function DonutChart({ data, height = 220 }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="85%" paddingAngle={2} stroke="var(--surface)" strokeWidth={2}>
          {data.map((d, i) => <Cell key={d.name} fill={SERIES[i % SERIES.length]} />)}
        </Pie>
        <Tooltip content={<Tip />} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: 'var(--ink-2)' }} />
      </PieChart>
    </ResponsiveContainer>
  );
}
