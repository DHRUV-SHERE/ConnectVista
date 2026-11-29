const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const monthName = (m) => MONTHS[(Number(m) - 1 + 12) % 12];

/** Last `n` calendar months (oldest first) as [{ key: 'YYYY-M', label }] */
export function lastMonths(n = 6) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    return { key: `${d.getFullYear()}-${d.getMonth()}`, label: MONTHS[d.getMonth()] };
  });
}

/** Count rows per month for the last n months. series: { name: (row) => date } */
export function monthlyCounts(rows, series, n = 6) {
  const months = lastMonths(n);
  const out = months.map((m) => ({ label: m.label, ...Object.fromEntries(Object.keys(series).map((k) => [k, 0])) }));
  const index = Object.fromEntries(months.map((m, i) => [m.key, i]));
  rows.forEach((row) => {
    Object.entries(series).forEach(([k, getDate]) => {
      const d = new Date(getDate(row));
      if (Number.isNaN(d.getTime())) return;
      const i = index[`${d.getFullYear()}-${d.getMonth()}`];
      if (i !== undefined) out[i][k] += 1;
    });
  });
  return out;
}

export function countBy(rows, getKey) {
  const map = new Map();
  rows.forEach((r) => {
    const k = getKey(r) || 'unknown';
    map.set(k, (map.get(k) || 0) + 1);
  });
  return [...map.entries()].map(([name, value]) => ({ name, value }));
}
