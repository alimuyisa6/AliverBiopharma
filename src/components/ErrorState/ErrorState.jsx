import Icon from '../Icon/Icon';
import { UI } from '../../design-system';

export default function ErrorState({ message = 'Something went wrong', onRetry }) {
  return (
    <div className={UI.errorState} role="alert">
      <span className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-danger-soft text-danger-text">
        <Icon name="exclamation-triangle" className="h-6 w-6" />
      </span>
      <h3 className="text-lg font-bold leading-7 text-danger-text">Error</h3>
      <p className="mt-2 text-sm leading-6 text-danger-text">{message}</p>
      {onRetry && (
        <button
          type="button"
          className="mt-5 inline-flex min-h-10 items-center justify-center rounded-xl bg-danger px-4 py-2 text-sm font-bold text-white transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
          onClick={onRetry}
        >
          Try Again
        </button>
      )}
    </div>
  );
}