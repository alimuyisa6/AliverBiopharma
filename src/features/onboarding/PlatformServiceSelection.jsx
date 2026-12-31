import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../../design-system';
import { getPlatformServiceOptions } from '../../api/client';
import { navigateToPlatformOption, usePlatformOptions } from './usePlatformOptions';
import PlatformOptionGrid from './PlatformOptionGrid';

export default function PlatformServiceSelection() {
  const navigate = useNavigate();
  const location = useLocation();
  const { options, loading, error } = usePlatformOptions(getPlatformServiceOptions);

  function navigateToOption(option) {
    navigateToPlatformOption(option, location, navigate);
  }

  return (
    <main className="platform-onboarding" aria-labelledby="platform-service-title">
      <div className="platform-onboarding__inner">
        <header className="platform-onboarding__intro">
          <button
            className="platform-onboarding__back"
            type="button"
            onClick={() => navigate('/onboarding', { state: location.state })}
          >
            <Icon name="arrow-left" size="sm" />
            Back
          </button>
          <h1 className="platform-onboarding__title" id="platform-service-title">
            What would you like to offer?
          </h1>
          <p className="platform-onboarding__description">
            Choose how you would like to work with Aliver. You can teach, offer one-to-one tutoring or advertise relevant services.
          </p>
        </header>

        {loading && (
          <div className="platform-onboarding__status" role="status">
            Getting services ready…
          </div>
        )}

        {!loading && error && (
          <div className="platform-onboarding__status platform-onboarding__status--error" role="alert">
            We could not load these services. Please try again in a moment.
          </div>
        )}

        {!loading && !error && options.length === 0 && (
          <div className="platform-onboarding__status" role="status">
            There are no services to choose from right now.
          </div>
        )}

        {!loading && !error && options.length > 0 && (
          <PlatformOptionGrid options={options} onSelect={navigateToOption} className="platform-onboarding__grid--services" optionClassName="platform-onboarding__service-option" ariaLabel="Available Aliver services" />
        )}
        <p className="platform-onboarding__footer">
          You can use more than one Aliver service with the same account. Access is managed separately for each service.
        </p>
      </div>
    </main>
  );
}
