import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import ChartTooltip from './ChartTooltip';

const PerformanceChart = ({ data, height = 280 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={3}>
      <CartesianGrid vertical={false} stroke="var(--line)" />
      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: 'var(--ink-3)', fontSize: 12 }} />
      <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} tick={{ fill: 'var(--ink-3)', fontSize: 12 }} />
      <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--surface-2)' }} />
      <Bar dataKey="completed" name="Completed" fill="var(--success)" radius={[4, 4, 0, 0]} maxBarSize={22} />
      <Bar dataKey="booked" name="Requests" fill="var(--brand)" radius={[4, 4, 0, 0]} maxBarSize={22} />
    </BarChart>
  </ResponsiveContainer>
);

export default PerformanceChart;
