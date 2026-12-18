import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../../design-system';
import { getPlatformEntryOptions } from '../../api/client';

export default function PlatformOnboarding() {
  const navigate = useNavigate();
  const location = useLocation();
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;

    getPlatformEntryOptions()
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
          <section className="platform-onboarding__grid" aria-label="Ways to use Aliver">
            {options.map((option) => (
              <article className="platform-onboarding__option" key={option.option_key}>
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
          You can add another Aliver service to the same account later.
        </p>
      </div>
    </main>
  );
}
