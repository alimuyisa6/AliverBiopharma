import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../../design-system';
import { getPlatformServiceOptions } from '../../api/client';

export default function PlatformServiceSelection() {
  const navigate = useNavigate();
  const location = useLocation();
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;

    getPlatformServiceOptions()
      .then((result) => {
        if (active) setOptions(Array.isArray(result?.options) ? result.options : []);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function navigateToOption(option) {
    const target = new URL(option.destination, window.location.origin);
    const referralCode = new URLSearchParams(location.search).get('ref') || location.state?.referralCode;
    if (referralCode && (target.pathname === '/register' || target.pathname.startsWith('/onboarding'))) target.searchParams.set('ref', referralCode);
    navigate(`${target.pathname}${target.search}${target.hash}`, {
      state: { ...(location.state || {}), referralCode }
    });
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
            Back to ways to use Aliver
          </button>
          <h1 className="platform-onboarding__title" id="platform-service-title">
            Which service would you like to use?
          </h1>
          <p className="platform-onboarding__description">
            Choose the service that best describes what you want to do. Each has its own application and access process.
          </p>
        </header>

        {loading && (
          <div className="platform-onboarding__status" role="status">
            Loading available services…
          </div>
        )}

        {!loading && error && (
          <div className="platform-onboarding__status platform-onboarding__status--error" role="alert">
            We could not load the available services. Please try again.
          </div>
        )}

        {!loading && !error && options.length === 0 && (
          <div className="platform-onboarding__status" role="status">
            There are no services available at the moment.
          </div>
        )}

        {!loading && !error && options.length > 0 && (
          <section className="platform-onboarding__grid platform-onboarding__grid--services" aria-label="Available Aliver services">
            {options.map((option) => (
              <article className="platform-onboarding__option platform-onboarding__service-option" key={option.option_key}>
                <img
                  className="platform-onboarding__art"
                  src={option.illustration_path}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  decoding="async"
                />
                <div className="platform-onboarding__copy">
                  <h2 className="platform-onboarding__option-title">{option.title}</h2>
                  <p className="platform-onboarding__option-description">{option.description}</p>
                  <button
                    className="platform-onboarding__action"
                    type="button"
                    onClick={() => navigateToOption(option)}
                  >
                    {option.action_label}
                    <Icon name="arrow-right" size="sm" />
                  </button>
                </div>
              </article>
            ))}
          </section>
        )}
        <p className="platform-onboarding__footer">
          You can use more than one Aliver service with the same account. Access is managed separately for each service.
        </p>
      </div>
    </main>
  );
}
