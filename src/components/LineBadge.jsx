import { ModeIcon } from './Icons.jsx';

export default function LineBadge({ route, size = 'md', icon = true }) {
  if (!route) return null;
  const label = route.short || route.long.split(/[–-]/)[0].trim().slice(0, 8) || '?';
  return (
    <span className={`badge badge-${size}`} style={{ background: `#${route.color}`, color: `#${route.text}` }}>
      {icon && <ModeIcon mode={route.mode} size={size === 'sm' ? 12 : 14} sw={2.4} />}
      {label}
    </span>
  );
}
