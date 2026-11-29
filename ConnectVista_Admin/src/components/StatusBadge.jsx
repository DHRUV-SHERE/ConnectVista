import { Badge } from './ui';
import { titleCase, toneForStatus } from '../lib/format';

export default function StatusBadge({ status, tone, children }) {
  return (
    <Badge tone={tone || toneForStatus(status)} dot>
      {children || titleCase(status || 'unknown')}
    </Badge>
  );
}
