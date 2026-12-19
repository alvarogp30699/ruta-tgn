import { ModeIcon } from './Icons.jsx';
import { lineLabel, isInternalCode } from '../lines.js';

export default function LineBadge({ route, size = 'md', icon = true }) {
  if (!route) return null;
  const long = isInternalCode(route);
  return (
    <span className={`badge badge-${size} ${long ? 'badge-long' : ''}`} style={{ background: `#${route.color}`, color: `#${route.text}` }}
      title={route.long}>
      {icon && <ModeIcon mode={route.mode} size={size === 'sm' ? 12 : 14} sw={2.4} />}
      <span className="badge-txt">{lineLabel(route)}</span>
    </span>
  );
}
