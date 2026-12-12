import { UI } from '../../../design-system';

/* components/Grid/Grid.jsx */
const COLUMN_CLASSES = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5',
  6: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6'
};

const GAP_CLASSES = { 0: 'gap-0', 1: 'gap-1', 2: 'gap-2', 3: 'gap-3', 4: 'gap-4', 5: 'gap-5', 6: 'gap-6', 7: 'gap-7', 8: 'gap-8', 9: 'gap-9', 10: 'gap-10', 11: 'gap-11', 12: 'gap-12' };

export default function Grid({ children, cols = 3, gap, className = '' }) {
  return (
    <div
      className={`${UI.grid} ${COLUMN_CLASSES[cols] || COLUMN_CLASSES[3]} ${GAP_CLASSES[gap] || ""} ${className}`.trim()}
    >
      {children}
    </div>
  );
}