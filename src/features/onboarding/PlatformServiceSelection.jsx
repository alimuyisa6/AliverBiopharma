import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Icon } from '../../design-system';
import { getPlatformServiceOptions } from '../../api/client';
import { navigateToPlatformOption, usePlatformOptions } from './usePlatformOptions';
import PlatformOptionGrid from './PlatformOptionGrid';

export default function PlatformServiceSelection() {
  const navigate = useNavigate();
  const location = useLocation();
  const { options, loading, error } = usePlatformOptions(getPlatformServiceOptions);
  const { user, loading: authLoading } = useAuth();
  const [selectionError, setSelectionError] = useState('');
  const [selecting, setSelecting] = useState(false);

  async function navigateToOption(option) {
    setSelectionError('');
    setSelecting(true);
    try {
      await navigateToPlatformOption(option, location, navigate, user?.id);
    } catch (selectionError) {
      setSelectionError(selectionError?.message || 'We could not add that service. Please try again.');
    } finally {
      setSelecting(false);
    }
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
            Support learners one to one or promote relevant products and services.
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

        {selectionError && <div className="platform-onboarding__status platform-onboarding__status--error" role="alert">{selectionError}</div>}

        {!loading && !error && options.length === 0 && (
          <div className="platform-onboarding__status" role="status">
            There are no services to choose from right now.
          </div>
        )}

        {!loading && !error && options.length > 0 && (
          <PlatformOptionGrid options={options} onSelect={navigateToOption} className="platform-onboarding__grid--services" optionClassName="platform-onboarding__service-option" ariaLabel="Available Aliver services" disabled={selecting || authLoading} />
        )}
        <p className="platform-onboarding__footer">
          You can use more than one Aliver service with the same account. Access is managed separately for each service.
        </p>
      </div>
    </main>
  );
}
