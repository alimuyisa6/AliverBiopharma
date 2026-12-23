 /* pages/Auth.jsx */

import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { signup, getCurriculumLevels, getPasswordStrength, getPlatformRegistrationContext, selectPlatformLearningPath } from '../api/client';
import Input from '../components/Input/Input';
import Button from '../components/Button/Button';
import Icon from '../components/Icon/Icon';
import Spinner from '../components/Spinner/Spinner';
import { useI18n } from '../contexts/I18nContext';
import { LoginPage } from '../components/ui/sign-in-page';
import { loadTurnstile } from '../utils/turnstile';

const TURNSTILE_SITE_KEY = '0x4AAAAAADknPpI_XcH1KfPe';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateFullNameRules(fullName) {
  const trimmed = fullName.trim();

  if (trimmed.length < 2 || trimmed.length > 100) return 'Enter a name between 2 and 100 characters.';
  if (/[<>]/.test(trimmed)) return 'Remove invalid characters from your name.';

  return null;
}

function OnboardingIllustration({ step }) {
  const illustration = step === 1
    ? {
        src: '/images/onboarding/create-account.svg',
        alt: 'Illustration representing account creation'
      }
    : {
        src: '/images/onboarding/complete-profile.svg',
        alt: 'Illustration representing profile completion and learning preferences'
      };

  return (
    <img
      className="auth-onboarding-art"
      src={illustration.src}
      alt={illustration.alt}
      width="960"
      height="547"
      loading="eager"
      decoding="async"
    />
  );
}

export default function Auth() {
  const location = useLocation();
  const navigate = useNavigate();
  const mode = location.pathname === '/register' ? 'register' : 'login';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordStrength, setPasswordStrength] = useState(null);
  const [confirm, setConfirm] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [role, setRole] = useState(null);
  const [track, setTrack] = useState(null);
  const [levels, setLevels] = useState([]);
  const [levelsLoading, setLevelsLoading] = useState(false);
  const [levelsError, setLevelsError] = useState('');
  const [mfaStep, setMfaStep] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaError, setMfaError] = useState('');
  const [deviceApprovalCode, setDeviceApprovalCode] = useState('');
  const [deviceApprovalRequired, setDeviceApprovalRequired] = useState(false);
  const [verificationPending, setVerificationPending] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [passkeyMfaToken, setPasskeyMfaToken] = useState('');
  const [passkeySubmitting, setPasskeySubmitting] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [introVisible, setIntroVisible] = useState(false);

  useLayoutEffect(() => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return undefined;

    setIntroVisible(true);
    const timer = window.setTimeout(() => setIntroVisible(false), 2800);
    return () => window.clearTimeout(timer);
  }, []);

  const { login, loginWithPasskey, refresh } = useAuth();
  const { t } = useI18n();
  const widgetIdRef = useRef(null);
  const widgetReadyRef = useRef(false);
  const [captchaSlot, setCaptchaSlot] = useState(null);
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [captchaError, setCaptchaError] = useState('');
  const [registrationContext, setRegistrationContext] = useState(null);
  const [registrationContextLoading, setRegistrationContextLoading] = useState(false);
  const [registrationContextError, setRegistrationContextError] = useState('');

  const onboardingParams = new URLSearchParams(location.search);
  const journey = onboardingParams.get('journey') || '';
  const isLearningJourney = registrationContext?.mode === 'learning';
  const isTeacherJourney = registrationContext?.mode === 'teacher';
  const isIndependentServiceJourney = registrationContext?.mode === 'service';
  const learningSelection = {
    levelId: registrationContext?.learning_selection?.level_id || '',
    groupId: registrationContext?.learning_selection?.group_id || '',
    unitId: registrationContext?.learning_selection?.unit_id || '',
    studySlug: registrationContext?.learning_selection?.study_slug || '',
    levelLabel: registrationContext?.learning_selection?.level_label || '',
    groupLabel: registrationContext?.learning_selection?.group_label || '',
    studyLabel: registrationContext?.learning_selection?.study_label || ''
  };

  const returnTo = location.state?.from
    ? `${location.state.from.pathname}${location.state.from.search || ''}${location.state.from.hash || ''}`
    : null;

  const redirectTo = isLearningJourney && returnTo
    ? returnTo
    : registrationContext?.destination || returnTo || '/dashboard';
  const referralCode = onboardingParams.get('ref')?.trim().toUpperCase() || '';

  async function resolvePostLoginDestination() {
    if (!isLearningJourney) return redirectTo;

    const result = await selectPlatformLearningPath({
      level_id: learningSelection.levelId,
      group_id: learningSelection.groupId,
      unit_id: learningSelection.unitId,
      study_slug: learningSelection.studySlug
    });

    return returnTo || result.destination;
  }

  useEffect(() => {
    if (!journey) {
      setRegistrationContext({ mode: 'standard', default_role: null, destination: '/dashboard' });
      setRegistrationContextLoading(false);
      setRegistrationContextError('');
      return undefined;
    }

    let active = true;
    setRegistrationContextLoading(true);
    setRegistrationContextError('');
    setRegistrationContext(null);

    getPlatformRegistrationContext(journey, {
      level_id: onboardingParams.get('level_id') || '',
      group_id: onboardingParams.get('group_id') || '',
      unit_id: onboardingParams.get('unit_id') || '',
      study_slug: onboardingParams.get('study_slug') || ''
    })
      .then((context) => {
        if (active) setRegistrationContext(context);
      })
      .catch((contextError) => {
        if (active) {
          const message = contextError?.message || 'The selected registration pathway could not be loaded.';
          setRegistrationContextError(message);
          setError(message);
        }
      })
      .finally(() => {
        if (active) setRegistrationContextLoading(false);
      });

    return () => {
      active = false;
    };
  }, [journey, location.search]);

  useEffect(() => {
    if (mode !== 'register' || !password) {
      setPasswordStrength(null);
      return undefined;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      getPasswordStrength(password)
        .then((result) => {
          if (active) setPasswordStrength(result);
        })
        .catch(() => {
          if (active) setPasswordStrength(null);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [mode, password]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('admin_device_reapproval') === '1') {
      setError('Your administrator device needs verification again. Sign in and enter the 48-digit device approval code if prompted.');
      params.delete('admin_device_reapproval');
      const nextSearch = params.toString();
      window.history.replaceState(null, '', `${location.pathname}${nextSearch ? `?${nextSearch}` : ''}`);
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (isLearningJourney || isIndependentServiceJourney || onboardingStep !== 2 || levels.length || levelsLoading) return;

    setLevelsLoading(true);
    setLevelsError('');

    getCurriculumLevels()
      .then((data) => setLevels(data || []))
      .catch(() => setLevelsError("We couldn't load the available study levels. Please try again."))
      .finally(() => setLevelsLoading(false));
  }, [isLearningJourney, isIndependentServiceJourney, onboardingStep, levels.length, levelsLoading]);

  const renderWidget = useCallback((container, turnstileApi) => {
    if (!turnstileApi?.render || !container || widgetIdRef.current) return;
    try {
      widgetIdRef.current = turnstileApi.render(container, {
        sitekey: TURNSTILE_SITE_KEY,
        retry: 'auto',
        'retry-interval': 8000,
        'refresh-expired': 'auto',
        callback: () => {
          widgetReadyRef.current = true;
          setCaptchaError('');
        },
        'expired-callback': () => {
          widgetReadyRef.current = false;
        },
        'timeout-callback': () => {
          widgetReadyRef.current = false;
        },
        'error-callback': () => {
          widgetReadyRef.current = false;
          setCaptchaError('The security check encountered a temporary problem. Please retry it.');
          return true;
        }
      });
      widgetReadyRef.current = false;
      setCaptchaError('');
    } catch {
      widgetIdRef.current = null;
      widgetReadyRef.current = false;
      setCaptchaError('The security check could not be started. Please retry.');
    }
  }, []);

  const retryTurnstile = useCallback(async () => {
    setCaptchaError('');
    setCaptchaLoading(true);
    if (window.turnstile && widgetIdRef.current) {
      try { window.turnstile.remove(widgetIdRef.current); } catch {}
    }
    widgetIdRef.current = null;
    widgetReadyRef.current = false;
    try {
      const api = await loadTurnstile();
      if (captchaSlot) renderWidget(captchaSlot, api);
    } catch (loadError) {
      setCaptchaError(loadError.message || 'Security verification could not load. Please refresh the page.');
    } finally {
      setCaptchaLoading(false);
    }
  }, [captchaSlot, renderWidget]);

  useEffect(() => {
    if (!captchaSlot) return undefined;
    let cancelled = false;
    setCaptchaLoading(true);
    setCaptchaError('');
    loadTurnstile()
      .then((api) => {
        if (!cancelled) renderWidget(captchaSlot, api);
      })
      .catch((loadError) => {
        if (!cancelled) setCaptchaError(loadError.message || 'Security verification could not load. Please retry.');
      })
      .finally(() => {
        if (!cancelled) setCaptchaLoading(false);
      });
    return () => {
      cancelled = true;
      if (window.turnstile && widgetIdRef.current) {
        try { window.turnstile.remove(widgetIdRef.current); } catch {}
      }
      widgetIdRef.current = null;
      widgetReadyRef.current = false;
    };
  }, [captchaSlot, renderWidget]);

  function getTurnstileToken() {
    if (!window.turnstile || !widgetIdRef.current || !widgetReadyRef.current) {
      return '';
    }

    try {
      return window.turnstile.getResponse(widgetIdRef.current) || '';
    } catch {
      return '';
    }
  }

  function resetTurnstile() {
    if (!window.turnstile || !widgetIdRef.current) return;

    widgetReadyRef.current = false;
    try {
      window.turnstile.reset(widgetIdRef.current);
    } catch {
      retryTurnstile();
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    setError('');

    if (journey && (registrationContextLoading || registrationContextError || !registrationContext)) {
      setError(registrationContextError || 'Loading your selected pathway. Please wait.');
      return;
    }

    const token = getTurnstileToken();

    if (!token) {
      setError('Please complete the security check.');
      return;
    }

    setSubmitting(true);

    try {
      const result = await login(email, password, token);

      if (result?.passkey_required) {
        setError('This administrator account requires passkey verification. Choose passkey sign-in to continue.');
        resetTurnstile();
        return;
      }

      if (result?.mfa_required) {
        setMfaRequired(true);
        setMfaStep(true);
        resetTurnstile();
        return;
      }

      if (result?.device_approval_required) {
        setDeviceApprovalRequired(true);
        setMfaStep(true);
        setMfaCode('');
        setMfaError(result.error || 'This device is awaiting verification. Enter the fixed 48-digit device approval code to continue.');
        resetTurnstile();
        return;
      }

      navigate(await resolvePostLoginDestination(), { replace: true });
    } catch (err) {
      setError(err.message || 'We couldn’t sign you in. Check your details and try again.');
      resetTurnstile();
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasskeyLogin() {
    setError('');

    if (journey && (registrationContextLoading || registrationContextError || !registrationContext)) {
      setError(registrationContextError || 'Loading your selected pathway. Please wait.');
      return;
    }

    if (typeof window === 'undefined' || !window.isSecureContext || !window.PublicKeyCredential) {
      setError('Passkey sign-in isn’t available in this browser.');
      return;
    }

    const captchaToken = getTurnstileToken();

    if (!captchaToken) {
      setError('Please complete the security check before using your passkey.');
      return;
    }

    setPasskeySubmitting(true);

    try {
      const result = await loginWithPasskey(null, null, captchaToken);

      if (result?.mfa_required || result?.device_approval_required) {
        setPasskeyMfaToken(result.passkey_access_token || '');
        setMfaRequired(!!result.mfa_required);
        setDeviceApprovalRequired(!!result.device_approval_required);
        setMfaStep(true);
        setMfaCode('');
        setMfaError(result.error || '');
        return;
      }

      navigate(await resolvePostLoginDestination(), { replace: true });
    } catch (err) {
      setError(err.message || 'We couldn’t sign you in with your passkey. Please try again.');
      resetTurnstile();
    } finally {
      setPasskeySubmitting(false);
    }
  }

  async function handleMfaSubmit(event) {
    event.preventDefault();
    setMfaError('');

    if (mfaRequired && !/^\d{6}$/.test(mfaCode.trim())) {
      setMfaError('Enter the 6-digit code from your authenticator app.');
      return;
    }

    if (deviceApprovalRequired && !/^\d{48}$/.test(deviceApprovalCode.trim())) {
      setMfaError('Enter the 48-digit device approval code.');
      return;
    }

    if (!passkeyMfaToken) {
      const token = getTurnstileToken();

      if (!token) {
        setMfaError('Please complete the security check again.');
        return;
      }
    }

    setSubmitting(true);
    setVerificationPending(true);

    try {
      const result = passkeyMfaToken
        ? await loginWithPasskey(
            passkeyMfaToken,
            mfaCode.trim() || null,
            null,
            deviceApprovalCode.trim() || null
          )
        : await login(
            email,
            password,
            getTurnstileToken(),
            mfaCode.trim() || null,
            deviceApprovalCode.trim() || null
          );

      setVerificationPending(false);

      if (result?.mfa_required) {
        setMfaRequired(true);
        setMfaError("That code doesn't look right. Try again.");
        if (!passkeyMfaToken) resetTurnstile();
        return;
      }

      if (result?.device_approval_required) {
        setDeviceApprovalRequired(true);
        setMfaError(result.error || 'This is a new device. Enter the 48-digit device approval code configured for your administrator account.');
        setDeviceApprovalCode('');
        if (!passkeyMfaToken) resetTurnstile();
        return;
      }

      navigate(await resolvePostLoginDestination(), { replace: true });
    } catch (err) {
      setMfaError(err.message || 'We couldn’t verify your code. Please try again.');
      if (!passkeyMfaToken) resetTurnstile();
    } finally {
      setVerificationPending(false);
      setSubmitting(false);
    }
  }

  async function handleRegister(event) {
    event.preventDefault();
    setError('');

    const nameError = validateFullNameRules(fullName);

    if (nameError) {
      setError(nameError);
      return;
    }

    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }

    if (password !== confirm) {
      setError('Your passwords don’t match.');
      return;
    }

    if (!termsAccepted) {
      setError('Please accept the Terms of Service and Privacy Policy to continue.');
      return;
    }

    if (journey && (registrationContextLoading || registrationContextError || !registrationContext)) {
      setError(registrationContextError || 'Loading your selected pathway. Please wait.');
      return;
    }

    if (isLearningJourney) {
      if (!learningSelection.levelId || !learningSelection.groupId || !learningSelection.unitId || !learningSelection.studySlug) {
        navigate('/onboarding/learn', { replace: true, state: location.state });
        return;
      }
      setRole(registrationContext.default_role);
      setOnboardingStep(2);
      return;
    }

    if (isTeacherJourney) {
      setRole(registrationContext.default_role);
      setOnboardingStep(2);
      return;
    }

    if (isIndependentServiceJourney) {
      setRole(registrationContext.default_role);
      setOnboardingStep(2);
      return;
    }

    setOnboardingStep(1);
  }

  async function handleOnboardingFinish(selectedRole, selectedLevel) {
    setError('');

    if (!selectedRole || (!selectedLevel && !isIndependentServiceJourney)) {
      setError('Complete each step before continuing.');
      return;
    }

    const token = getTurnstileToken();

    if (!token) {
      setError('Your security check expired. Please complete it again.');
      return;
    }

    setSubmitting(true);

    try {
      const result = await signup(email, password, token, {
        full_name: fullName.trim(),
        role: selectedRole || registrationContext?.default_role,
        level: selectedLevel || null,
        journey,
        ...(isLearningJourney ? {
          level_id: learningSelection.levelId,
          group_id: learningSelection.groupId,
          unit_id: learningSelection.unitId,
          study_slug: learningSelection.studySlug
        } : {}),
        referral_code: referralCode
      });

      if (result?.user) {
        await refresh();
        setSuccess(true);
        const postSignupDestination = isLearningJourney && returnTo ? returnTo : result.next_path || redirectTo;

        setTimeout(() => {
          navigate(postSignupDestination, { replace: true });
        }, 1500);
      } else {
        throw new Error('Account creation did not establish a signed-in session. Please sign in or try again.');
      }
    } catch (err) {
      setError(err.message || 'We couldn’t create your account. Please try again.');
      resetTurnstile();
    } finally {
      setSubmitting(false);
    }
  }

  function progressPct() {
    if (onboardingStep === 1) return 50;
    if (onboardingStep === 2) return 100;
    return 0;
  }

  function switchMode(nextMode) {
    navigate(
      (nextMode === 'register' ? '/register' : '/login') + location.search,
      {
        state: location.state,
        replace: true
      }
    );
  }

  return (
    <div className="auth-page auth-page-shell grid min-h-screen w-full bg-background lg:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.1fr)]">
      {introVisible && (
        <div className="auth-intro-overlay" aria-hidden="true">
          <div className="auth-intro-logo-wrap">
            <img
              className="auth-intro-logo"
              src="/images/logo.svg"
              alt="AliverBiopharm"
              width="320"
              height="111"
              fetchPriority="high"
              decoding="async"
            />
            <span className="auth-intro-logo-sheen" />
          </div>
        </div>
      )}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary-900 px-10 py-12 text-white lg:flex xl:px-16">
        <div className="auth-brand-top">
          <div className="auth-brand-logo" aria-label="AliverBiopharm">
            <span className="auth-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </span>
            <span>AliverBiopharm</span>
          </div>
        </div>

        <div className="relative z-10 my-auto max-w-xl py-16">
          <h1 className="text-4xl font-extrabold leading-tight text-white xl:text-5xl">Let's get learning.</h1>
          <p>
            Study Biology or Pharmacy with clear notes, useful tools and plenty of practice.
          </p>

          <ul className="auth-feature-list">
            <li>
              <Icon name="book-open-reader" />
              Biology and Pharmacy, made easier to study.
            </li>
            <li>
              <Icon name="clipboard-check" />
              Notes, flashcards, quizzes and revision.
            </li>
            <li>
              <Icon name="chart-line" />
              See how you're getting on.
            </li>
          </ul>
        </div>

        <div className="auth-brand-footer">
          Learn a little. Improve a lot.
        </div>
      </aside>

      <main className="flex min-w-0 items-center justify-center px-4 py-10 sm:px-8 lg:px-12">
        <div className="w-full max-w-xl">
          {success ? (
            <div className="mx-auto w-full max-w-md rounded-3xl border border-border bg-white p-8 text-center shadow-xl shadow-slate-900/5">
              <div className="auth-state-icon-wrap auth-state-icon-wrap-success">
                <Icon name="circle-check" className="auth-state-icon" />
              </div>
              <h2 className="mt-5 text-2xl font-bold text-primary-900">
                {t('auth.accountCreated')}
              </h2>
              <p className="mt-3 leading-7 text-muted">
                {isIndependentServiceJourney ? 'Your Aliver account is ready. Continue to complete the service setup.' : isLearningJourney ? 'Your account is ready. Your selected learning pathway is active.' : 'Your account is ready. You’ve been assigned to the first class or programme in your selected pathway.'} You can change your selection whenever you need to.
              </p>
              <Spinner context="brand" />
            </div>
          ) : mfaStep && verificationPending ? (
            <div className="mx-auto w-full max-w-md rounded-3xl border border-border bg-white p-8 text-center shadow-xl shadow-slate-900/5" role="status" aria-live="polite">
              <div className="auth-state-icon-wrap">
                <Spinner context="brand" />
              </div>
              <h2 className="mt-5 text-2xl font-bold text-primary-900">Just a moment. We're checking your sign-in.</h2>
              <p className="mt-3 leading-7 text-muted">
                We're checking your account and registered device. You'll be signed in automatically when the check is complete.
              </p>
            </div>
          ) : mfaStep ? (
            <div className="mx-auto w-full max-w-md rounded-3xl border border-border bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-9">
              <div className="mb-7 space-y-3">
                <h2 className="text-3xl font-bold text-primary-900 sm:text-4xl">
                  {deviceApprovalRequired ? 'Confirm it’s you' : t('auth.twoFactor')}
                </h2>
                <p className="text-base leading-7 text-muted">
                  {deviceApprovalRequired
                    ? 'For your security, confirm your identity before continuing.'
                    : passkeyMfaToken
                      ? t('auth.confirmPasskeyMfa')
                      : t('auth.enterMfaCode')}
                </p>
              </div>

              {mfaError && (
                <div className="mb-5 flex items-start gap-3 rounded-xl border border-[color:color-mix(in_srgb,var(--color-danger)_35%,white)] bg-[color:color-mix(in_srgb,var(--color-danger)_10%,white)] p-4 text-sm text-[color:var(--color-danger)]">
                  <Icon name="exclamation-triangle" />
                  <span>{mfaError}</span>
                </div>
              )}

              <form onSubmit={handleMfaSubmit}>
                {mfaRequired && (
                  <Input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder={t('auth.enterMfaCode')}
                    value={mfaCode}
                    onChange={(event) =>
                      setMfaCode(
                        event.target.value.replace(/\D/g, '').slice(0, 6)
                      )
                    }
                    disabled={submitting}
                    className="auth-field auth-mfa-field"
                  />
                )}

                {deviceApprovalRequired && (
                  <Input
                    type="password"
                    autoComplete="off"
                    inputMode="numeric"
                    maxLength={48}
                    placeholder="48-digit device approval code"
                    value={deviceApprovalCode}
                    onChange={(event) => setDeviceApprovalCode(event.target.value.replace(/\D/g, '').slice(0, 48))}
                    disabled={submitting}
                    className="auth-field auth-mfa-field"
                  />
                )}

                {deviceApprovalRequired && (
                  <p className="auth-form-hint">
                    This code is verified on the server and is never stored in your browser.
                  </p>
                )}

                {!passkeyMfaToken && (
                  <>
                    <div ref={setCaptchaSlot} className="my-5 flex min-h-16 items-center justify-center overflow-x-auto rounded-xl border border-border bg-background p-3" />
                    {(captchaLoading || captchaError) && <div className="mt-2 text-center text-xs text-muted" role="status">{captchaError || 'Loading security verification…'}{captchaError && <button type="button" onClick={retryTurnstile} className="ml-2 font-bold text-primary-700 underline" disabled={captchaLoading}>{captchaLoading ? 'Retrying…' : 'Retry'}</button>}</div>}
                  </>
                )}

                <Button
                  type="submit"
                  loading={submitting}
                  loadingContext="brand"
                  className="auth-submit"
                  variant="primary"
                >
                  {t('auth.verifyAndSignIn')}
                </Button>
              </form>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-2 border-t border-border pt-6 text-sm text-muted">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setMfaStep(false);
                    setMfaCode('');
                    setMfaError('');
                    setPasskeyMfaToken('');
                    setDeviceApprovalCode('');
                    setDeviceApprovalRequired(false);
                    setMfaRequired(false);
                  }}
                >
                  Back to sign in
                </Button>
              </div>
            </div>
          ) : onboardingStep > 0 ? (
            <div className="auth-onboarding-shell">
              <div className="auth-onboarding-heading">
                <h2>{t('auth.completeProfile')}</h2>
                <p>{t('auth.personaliseLearning')}</p>
              </div>
              <OnboardingIllustration step={onboardingStep} />
              <div className="auth-onboarding-card">
              <div className="auth-progress">
                <div className="auth-progress-track">
                  <progress className="auth-progress-fill" value={progressPct()} max="100" aria-label="Onboarding progress" />
                </div>
              </div>

              {error && (
                <div className="mb-5 flex items-start gap-3 rounded-xl border border-[color:color-mix(in_srgb,var(--color-danger)_35%,white)] bg-[color:color-mix(in_srgb,var(--color-danger)_10%,white)] p-4 text-sm text-[color:var(--color-danger)]">
                  <Icon name="exclamation-triangle" />
                  <span>{error}</span>
                </div>
              )}

              {onboardingStep === 1 && (
                <div className="auth-onboarding-step">
                  <h3 className="auth-step-title">{t('auth.iAmA')}</h3>
                  <p className="auth-step-description">How will you use Aliver?</p>
                  <div className="auth-options auth-role-options">
                    <Button
                      variant={role === 'student' ? 'primary' : 'secondary'}
                      onClick={() => {
                        setRole('student');
                        setOnboardingStep(2);
                      }}
                    >
                          {t('auth.student')}
                    </Button>

                    <Button
                      variant={role === 'teacher' ? 'primary' : 'secondary'}
                      onClick={() => {
                        setRole('teacher');
                        setOnboardingStep(2);
                      }}
                    >
                          {t('auth.teacher')}
                    </Button>
                  </div>
                </div>
              )}

              {onboardingStep === 2 && (
                isLearningJourney ? (
                  <div className="auth-onboarding-step">
                    <h3 className="auth-step-title">Check your study choices</h3>
                    <p className="auth-step-description">We'll set up your account for this programme.</p>
                    <div className="auth-learning-selection-summary">
                      <strong>{learningSelection.levelLabel || learningSelection.levelId}</strong>
                      <span>{learningSelection.groupLabel}</span>
                      <span>{learningSelection.studyLabel}</span>
                    </div>
                    <div ref={setCaptchaSlot} className="my-5 flex min-h-16 items-center justify-center overflow-x-auto rounded-xl border border-border bg-background p-3" />
                    {(captchaLoading || captchaError) && <div className="mt-2 text-center text-xs text-muted" role="status">{captchaError || 'Loading security verification…'}{captchaError && <button type="button" onClick={retryTurnstile} className="ml-2 font-bold text-primary-700 underline" disabled={captchaLoading}>{captchaLoading ? 'Retrying…' : 'Retry'}</button>}</div>}
                    <Button
                      type="button"
                      variant="primary"
                      className="auth-submit"
                      loading={submitting}
                      loadingContext="brand"
                      disabled={submitting}
                      onClick={() => handleOnboardingFinish(registrationContext.default_role, learningSelection.levelId)}
                    >
                      Create my account
                    </Button>
                  </div>
                ) : isIndependentServiceJourney ? (
                  <div className="auth-onboarding-step">
                    <h3 className="auth-step-title">Create your Aliver account</h3>
                    <p className="auth-step-description">
                      Your account is ready for the service you chose. Some services may need extra checks.
                    </p>
                    <div ref={setCaptchaSlot} className="my-5 flex min-h-16 items-center justify-center overflow-x-auto rounded-xl border border-border bg-background p-3" />
                    {(captchaLoading || captchaError) && <div className="mt-2 text-center text-xs text-muted" role="status">{captchaError || 'Loading security verification…'}{captchaError && <button type="button" onClick={retryTurnstile} className="ml-2 font-bold text-primary-700 underline" disabled={captchaLoading}>{captchaLoading ? 'Retrying…' : 'Retry'}</button>}</div>}
                    <Button
                      type="button"
                      variant="primary"
                      className="auth-submit"
                      loading={submitting}
                      loadingContext="brand"
                      disabled={submitting}
                      onClick={() => handleOnboardingFinish(registrationContext.default_role, null)}
                    >
                      Create my account
                    </Button>
                  </div>
                ) : (
                  <div className="auth-onboarding-step">
                                    <h3 className="auth-step-title">{t('auth.selectLevel')}</h3>
                                    <p className="auth-step-description">Choose your programme and class.</p>
                  
                                    {levelsLoading && (
                                      <div className="auth-levels-loading">
                                        <Spinner context="data" size="sm" />
                                      </div>
                                    )}
                  
                                    {levelsError && (
                                      <p className="auth-form-error">{levelsError}</p>
                                    )}
                  
                                    {!levelsLoading && !levelsError && (
                                      <>
                                        <div ref={setCaptchaSlot} className="my-5 flex min-h-16 items-center justify-center overflow-x-auto rounded-xl border border-border bg-background p-3" />
                                    {(captchaLoading || captchaError) && <div className="mt-2 text-center text-xs text-muted" role="status">{captchaError || 'Loading security verification…'}{captchaError && <button type="button" onClick={retryTurnstile} className="ml-2 font-bold text-primary-700 underline" disabled={captchaLoading}>{captchaLoading ? 'Retrying…' : 'Retry'}</button>}</div>}
                                        <div className="auth-options auth-level-options">
                                        {levels.map((lvl) => {
                                          const value = lvl.display_name;
                                          const rowKey = lvl.key || lvl.id || value;
                  
                                          return (
                                            <Button
                                              key={rowKey}
                                              variant={track === value ? 'primary' : 'secondary'}
                                              onClick={() => {
                                                setTrack(value);
                                                handleOnboardingFinish(role, value);
                                              }}
                                              loading={submitting && track === value}
                                              loadingContext="conic"
                                              disabled={submitting}
                                            >
                                              <Icon
                                                name={
                                                  lvl.icon === 'dna'
                                                    ? 'microscope'
                                                    : lvl.icon || 'graduation-cap'
                                                }
                                              />
                                              {lvl.display_name}
                                            </Button>
                                          );
                                        })}
                                        </div>
                                      </>
                                    )}
                                  </div>
                )
              )}
            </div>
              </div>
          ) : mode === 'login' ? (
              <LoginPage
                email={email}
                setEmail={setEmail}
                password={password}
                setPassword={setPassword}
                error={error}
                setCaptchaSlot={setCaptchaSlot}
                handleLogin={handleLogin}
                handlePasskeyLogin={handlePasskeyLogin}
                submitting={submitting}
                passkeySubmitting={passkeySubmitting}
                onSignUp={() => switchMode('register')}
                t={t}
                captchaLoading={captchaLoading}
                captchaError={captchaError}
                onRetryCaptcha={retryTurnstile}
              />
            ) : (
              <div className="mx-auto w-full max-w-md rounded-3xl border border-border bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-9">
  
                <div className="mb-7 space-y-3">
                  <h2 className="text-3xl font-bold text-primary-900 sm:text-4xl">
                    {mode === 'login'
                      ? t('auth.loginTitle')
                      : t('auth.registerTitle')}
                  </h2>
                  <p className="text-base leading-7 text-muted">
                    {mode === 'login'
                      ? t('auth.accessAccount')
                      : t('auth.joinLearners')}
                  </p>
                </div>
  
                {error && (
                  <div className="mb-5 flex items-start gap-3 rounded-xl border border-[color:color-mix(in_srgb,var(--color-danger)_35%,white)] bg-[color:color-mix(in_srgb,var(--color-danger)_10%,white)] p-4 text-sm text-[color:var(--color-danger)]">
                    <Icon name="exclamation-triangle" />
                    <span>{error}</span>
                  </div>
                )}
  
                <form
                  className="auth-form"
                  onSubmit={mode === 'login' ? handleLogin : handleRegister}
                >
                  {mode === 'register' && (
                    <Input
                      label={t('auth.fullNameLabel')}
                      placeholder={t('auth.enterFullName')}
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      required
                      disabled={submitting}
                      className="auth-field"
                    />
                  )}
  
                  <Input
                    label={t('auth.emailAddress')}
                    type="email"
                    placeholder={t('auth.enterEmail')}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    disabled={submitting}
                    className="auth-field"
                  />
  
                  <div className="auth-password-field">
                    <Input
                      label={t('auth.password')}
                      type="password"
                      placeholder={
                        mode === 'register'
                          ? t('auth.createPassword')
                          : t('auth.enterPassword')
                      }
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                      disabled={submitting}
                      hint={
                        mode === 'register'
                          ? t('auth.passwordHint')
                          : undefined
                      }
                      className="auth-field"
                    />
                    {mode === 'register' && password.length > 0 && (
                      <div className="mt-3 space-y-3" aria-live="polite">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-semibold text-primary-900">Password strength</span>
                          <span className="font-semibold capitalize text-muted">{passwordStrength?.strength || 'Checking…'}</span>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
                          {[1, 2, 3, 4, 5].map((level) => (
                            <span key={level} className={`h-1.5 rounded-full ${passwordStrength?.score >= level ? 'bg-primary-500' : 'bg-border'}`} />
                          ))}
                        </div>
                        <ul className="grid grid-cols-1 gap-1 text-xs text-muted sm:grid-cols-2">
                          {[
                            ['minimumLength', 'At least 10 characters'],
                            ['maximumLength', 'No more than 128 characters'],
                            ['uppercase', 'An uppercase letter'],
                            ['lowercase', 'A lowercase letter'],
                            ['number', 'A number'],
                            ['symbol', 'A special character'],
                            ['characterVariety', 'At least 3 character types']
                          ].map(([key, label]) => (
                            <li key={key} className="flex items-center gap-2">
                              <span className={passwordStrength?.checks?.[key] ? 'font-bold text-secondary-700' : 'text-muted'} aria-hidden="true">{passwordStrength?.checks?.[key] ? '✓' : '○'}</span>
                              {label}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
  
                  {mode === 'register' && (
                    <Input
                      label={t('auth.confirmPasswordLabel')}
                      type="password"
                      placeholder={t('auth.confirmPasswordInput')}
                      value={confirm}
                      onChange={(event) => setConfirm(event.target.value)}
                      required
                      disabled={submitting}
                      className="auth-field"
                    />
                  )}
  
                  {onboardingStep === 0 && (
                    <>
                      <div ref={setCaptchaSlot} className="my-5 flex min-h-16 items-center justify-center overflow-x-auto rounded-xl border border-border bg-background p-3" />
                      {(captchaLoading || captchaError) && <div className="mt-2 text-center text-xs text-muted" role="status">{captchaError || 'Loading security verification…'}{captchaError && <button type="button" onClick={retryTurnstile} className="ml-2 font-bold text-primary-700 underline" disabled={captchaLoading}>{captchaLoading ? 'Retrying…' : 'Retry'}</button>}</div>}
                    </>
                  )}
  
                  {mode === 'register' && (
                    <label className="auth-check-row">
                      <input
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(event) => setTermsAccepted(event.target.checked)}
                        disabled={submitting}
                       className="h-4 w-4 shrink-0 accent-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700" />
                      <span className="!text-foreground text-sm font-semibold leading-6">
                        I agree to the{' '}
                        <a href="/terms" className="!text-primary-800 font-bold underline decoration-2 underline-offset-2">Terms of Service</a>{' '}
                        and{' '}
                        <a href="/privacy" className="!text-primary-800 font-bold underline decoration-2 underline-offset-2">Privacy Policy</a>.
                      </span>
                    </label>
                  )}
  
                  <Button
                    type="submit"
                    loading={submitting}
                    loadingContext="brand"
                    variant="primary"
                    className="auth-submit"
                  >
                    {mode === 'login' ? (
                      <>
                        {t('common.signIn')}
                      </>
                    ) : (
                      <>
                        {t('auth.createAccount')}
                      </>
                    )}
                  </Button>
                </form>
  
                {mode === 'login' && (
                  <Button
                    type="button"
                    variant="secondary"
                    loading={passkeySubmitting}
                    loadingContext="brand"
                    onClick={handlePasskeyLogin}
                    className="auth-submit auth-passkey"
                  >
                    Sign in with a Passkey
                  </Button>
                )}
  
                <div className="mt-7 flex flex-wrap items-center justify-center gap-2 border-t border-border pt-6 text-sm text-muted">
                  <span>
                    {mode === 'login'
                      ? t('auth.noAccount')
                      : t('auth.haveAccount')}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                  >
                    {mode === 'login' ? 'Sign Up' : t('common.signIn')}
                  </Button>
                </div>
  
              </div>
          )}
        </div>
      </main>
    </div>
  );
}
