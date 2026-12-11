import { useEffect, useRef, useState } from 'react';
import { getRequest, apiCall, trackPageView } from '../../api/client';
import { useLayout } from '../../contexts/LayoutContext';
import { useAuth } from '../../contexts/AuthContext';

const EMPTY_CHOICES = {
  preferences: false,
  analytics: false,
  marketing: false
};

export default function CookieConsent() {
  const { logo, siteName } = useLayout();
  const { user, loading: authLoading } = useAuth();

  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [choices, setChoices] = useState(EMPTY_CHOICES);
  const [visible, setVisible] = useState(false);

  const authInitialized = useRef(false);
  const previousUserId = useRef(null);

  useEffect(() => {
    if (authLoading) return;

    const userId = user?.id || null;

    // Do not treat the initial auth hydration as a sign-in.
    // A real null -> user transition is a sign-in/sign-up and must reopen
    // the notice, even when the account has an older valid consent record.
    if (!authInitialized.current) {
      authInitialized.current = true;
      previousUserId.current = userId;
      return;
    }

    const signedIn = !previousUserId.current && userId;
    previousUserId.current = userId;

    if (signedIn) {
      setShowSettings(false);
      setChoices(EMPTY_CHOICES);
      setVisible(false);
      setStatus((prev) => ({
        ...(prev || {}),
        show_notice: true,
        force_auth_notice: true
      }));
      requestAnimationFrame(() => setVisible(true));
    }
  }, [user?.id, authLoading]);

  useEffect(() => {
    if (authLoading || !user?.id) {
      if (!user?.id && !authLoading) {
        setStatus(null);
        setVisible(false);
      }
      return undefined;
    }

    let active = true;

    getRequest('cookie-consent', 'status')
      .then((data) => {
        if (!active) return;

        setStatus(data);

        if (data?.consent) {
          setChoices({
            preferences: data.consent.preferences === true,
            analytics: data.consent.analytics === true,
            marketing: data.consent.marketing === true
          });
        } else {
          setChoices(EMPTY_CHOICES);
        }

        if (data?.show_notice) {
          requestAnimationFrame(() => {
            if (active) setVisible(true);
          });
        }
      })
      .catch(() => {
        if (active) setStatus({ show_notice: false });
      });

    return () => {
      active = false;
    };
  }, [user?.id, authLoading]);

  const close = () => {
    setVisible(false);
  };

  const save = async (next) => {
    if (saving || !user?.id) return;

    setSaving(true);

    try {
      const data = await apiCall('cookie-consent', 'consent', {
        preferences: next.preferences === true,
        analytics: next.analytics === true,
        marketing: next.marketing === true
      }, 'POST');

      if (data?.saved) {
        setChoices({
          preferences: data.consent.preferences === true,
          analytics: data.consent.analytics === true,
          marketing: data.consent.marketing === true
        });
        if (data.consent.analytics === true) {
          trackPageView(window.location.pathname).catch(() => {});
        }
        setShowSettings(false);
        setVisible(false);

        window.setTimeout(() => {
          setStatus((prev) => ({
            ...(prev || {}),
            show_notice: false,
            force_auth_notice: false,
            consent: data.consent
          }));
        }, 520);
      }
    } catch {
      // Keep the notice open so the user can retry if persistence fails.
    } finally {
      setSaving(false);
    }
  };

  if (!user?.id || !status?.show_notice) return null;

  return (
    <div
      className={`ab-cookie-consent ${visible ? 'is-visible' : 'is-hidden'}`}
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-consent-title"
    >
      <div className="ab-cookie-panel">
        <button
          type="button"
          className="ab-cookie-close"
          aria-label="Close cookie notice"
          onClick={close}
          disabled={saving}
        >
          ×
        </button>

        <div className="ab-cookie-brand">
          {logo ? (
            <img src={logo} alt={siteName} className="ab-cookie-logo" />
          ) : (
            <span className="ab-cookie-site-name">{siteName}</span>
          )}
        </div>

        <div className="ab-cookie-content">
          <h2 id="cookie-consent-title" className="ab-cookie-title">Your cookie preferences</h2>
          <p>
            AliverBiopharm uses essential cookies for secure account sessions.
            You can accept all cookies, reject all optional cookies, or choose
            exactly which optional categories you want to allow.
          </p>

          {showSettings && (
            <div className="ab-cookie-settings">
              <div className="ab-cookie-essential">
                <div>
                  <strong>Essential</strong>
                  <span>Always active for secure sign-in and core site functions.</span>
                </div>
                <input type="checkbox" checked disabled aria-label="Essential cookies always active"  className="ab-cookie-checkbox" />
              </div>

              {[
                ['preferences', 'Preferences', 'Remember choices such as interface and accessibility preferences.'],
                ['analytics', 'Analytics', 'Allow anonymous usage measurement where enabled by the platform.'],
                ['marketing', 'Marketing', 'Allow advertising and campaign measurement cookies where enabled.']
              ].map(([key, label, description]) => (
                <label key={key} className="ab-cookie-option">
                  <div>
                    <strong>{label}</strong>
                    <span>{description}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={choices[key]}
                    onChange={(event) => setChoices((prev) => ({
                      ...prev,
                      [key]: event.target.checked
                    }))}
                   className="h-4 w-4 shrink-0 accent-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700" />
                </label>
              ))}
            </div>
          )}

          <div className="ab-cookie-actions">
            <button
              type="button"
              className="ab-cookie-button ab-cookie-button-primary"
              disabled={saving}
              onClick={() => save({ preferences: true, analytics: true, marketing: true })}
            >
              Accept all
            </button>

            <button
              type="button"
              className="ab-cookie-button ab-cookie-button-secondary"
              disabled={saving}
              onClick={() => save({ preferences: false, analytics: false, marketing: false })}
            >
              Reject all
            </button>

            {showSettings ? (
              <button
                type="button"
                className="ab-cookie-button ab-cookie-button-quiet"
                disabled={saving}
                onClick={() => save(choices)}
              >
                Save preferences
              </button>
            ) : (
              <button
                type="button"
                className="inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-wait disabled:opacity-60"
                disabled={saving}
                onClick={() => setShowSettings(true)}
              >
                Manage cookies
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
