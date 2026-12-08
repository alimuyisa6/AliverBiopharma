import Icon from '../Icon/Icon';
import { UI } from '../../design-system';

export default function EmptyState({ icon, image, title, description, action }) {
  return (
    <div className={UI.emptyState}>
      {image ? (
        <img src={image} alt={title || 'Empty state'} className="mb-5 max-h-40 max-w-full bg-white object-contain" loading="lazy" />
      ) : icon ? (
        <span className="mb-5 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-primary-700">
          <Icon name={icon} className="h-7 w-7" />
        </span>
      ) : null}
      {title && <h3 className="text-lg font-bold leading-7 text-slate-900">{title}</h3>}
      {description && <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">{description}</p>}
      {action && <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{action}</div>}
    </div>
  );
}