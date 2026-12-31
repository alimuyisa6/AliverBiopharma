import { useLocation, useNavigate } from 'react-router-dom';
import { getPlatformEntryOptions } from '../../api/client';
import { navigateToPlatformOption, usePlatformOptions } from './usePlatformOptions';
import PlatformOptionGrid from './PlatformOptionGrid';

export default function PlatformOnboarding() {
  const navigate = useNavigate();
  const location = useLocation();
  const { options, loading, error } = usePlatformOptions(getPlatformEntryOptions);

  function navigateToOption(option) {
    navigateToPlatformOption(option, location, navigate);
  }

  return (
    <main className="platform-onboarding" aria-labelledby="platform-onboarding-title">
      <div className="platform-onboarding__inner">
        <header className="platform-onboarding__intro">
          <h1 className="platform-onboarding__title" id="platform-onboarding-title">
            How can Aliver help you today?
          </h1>
          <p className="platform-onboarding__description">
            Choose what you came to do. You can explore, study, find scientific work, connect with employers or offer a service.
          </p>
        </header>

        {loading && (
          <div className="platform-onboarding__status" role="status">
            Getting things ready…
          </div>
        )}

        {!loading && error && (
          <div className="platform-onboarding__status platform-onboarding__status--error" role="alert">
            We could not load these options. Please try again in a moment.
          </div>
        )}

        {!loading && !error && options.length === 0 && (
          <div className="platform-onboarding__status" role="status">
            There is nothing to choose from right now. Please check back shortly.
          </div>
        )}

        {!loading && !error && options.length > 0 && (
          <PlatformOptionGrid options={options} onSelect={navigateToOption} className="" optionClassName="" ariaLabel="Ways to use Aliver" />
        )}

        <p className="platform-onboarding__footer">
          You can add another Aliver service to the same account later.
        </p>
      </div>
    </main>
  );
}
