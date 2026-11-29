import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import ChartTooltip from './ChartTooltip';

const inr = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;
const compact = (v) => (v >= 100000 ? `₹${+(v / 100000).toFixed(1)}L` : v >= 1000 ? `₹${+(v / 1000).toFixed(1)}k` : `₹${v}`);

const RevenueChart = ({ data, height = 280 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
      <CartesianGrid vertical={false} stroke="var(--line)" />
      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: 'var(--ink-3)', fontSize: 12 }} interval="preserveStartEnd" minTickGap={16} />
      <YAxis tickLine={false} axisLine={false} width={48} tick={{ fill: 'var(--ink-3)', fontSize: 12 }} tickFormatter={compact} />
      <Tooltip content={<ChartTooltip format={inr} />} cursor={{ stroke: 'var(--line-strong)' }} />
      <Area type="monotone" dataKey="revenue" name="Revenue" stroke="var(--brand)" strokeWidth={2.5} fill="var(--brand)" fillOpacity={0.12} />
    </AreaChart>
  </ResponsiveContainer>
);

export default RevenueChart;
