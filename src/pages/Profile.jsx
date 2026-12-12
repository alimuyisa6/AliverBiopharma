 import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { getSafeReturnPath } from '../utils/subscriptionNavigation';
import { useAuth } from '../contexts/AuthContext';
import { useLayout } from '../contexts/LayoutContext';
import { useI18n } from '../contexts/I18nContext';
import { SUPPORTED_LOCALES } from '../i18n/locales';
import {
  updateProfile,
  changePassword,
  requestLevelChange,
  getProfile,
  getCurriculumLevels,
  updateDisplayName,
  getSettingsBundle,
  getProfileNotificationPreferences,
  updateProfileNotificationPreference,
  getDevices,
  updateDeviceMetadata,
  revokeDevice,
  getBillingSummary,
  createSubscriptionCryptoInvoice,
  getReferralStats,
  requestReferralPayout,
  getCertificates,
  getApiKeys,
  createApiKey,
  revokeApiKey,
  getWebhooks,
  createWebhook,
  deleteWebhook,
  updateWebhook,
  testWebhook,
  updateBio,
  updatePreferences,
  saveParentGuardian,
  requestDataExport,
  requestAccountDeletion,
  getPasskeys,
  deletePasskey,
  getPasswordStrength
} from '../api/client';

import PageHeader from '../components/PageHeader/PageHeader';
import Container from '../components/Container/Container';
import Input from '../components/Input/Input';
import Button from '../components/Button/Button';
import ProfilePictureUpload from '../components/ProfilePictureUpload/ProfilePictureUpload';
import Spinner from '../components/Spinner/Spinner';
import TurnstileWidget from '../components/TurnstileWidget';
import Skeleton from '../components/Skeleton/Skeleton';
import Card from '../components/Card/Card';
import Icon from '../components/Icon/Icon';
import { useToast } from '../components/Toast/Toast';

import SlideToConfirmButton from '../components/buttons/slide-to-confirm-button';
import { UI } from '../design-system';



function collectBrowserDeviceMetadata() {
  if (typeof window === 'undefined') return null;

  const uaData = navigator.userAgentData;
  let deviceId = null;

  try {
    deviceId = localStorage.getItem('aliver_device_id');

    if (!deviceId) {
      const randomId =
        globalThis.crypto?.randomUUID?.() ||
        `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

      deviceId = `ALV-${randomId}`;
      localStorage.setItem('aliver_device_id', deviceId);
    }
  } catch {
    deviceId = null;
  }

  const uaString = navigator.userAgent || '';
  const manufacturerMatch = uaString.match(
    /(?:Linux;\\s*Android[^;]*;\\s*)([A-Za-z][A-Za-z0-9._-]*)\\s+([A-Za-z0-9._-]+)/i
  );
  const legacyDeviceName = manufacturerMatch
    ? `${manufacturerMatch[1]} ${manufacturerMatch[2]}`
    : null;

  const fallback = {
    deviceId,
    model: legacyDeviceName,

    platform: uaData?.platform || null,
    platformVersion: null,
    browser: null,
    browserVersion: null
  };

  if (!uaData?.getHighEntropyValues) {
    return Promise.resolve(fallback);
  }

  return uaData.getHighEntropyValues([
    'model',
    'platform',
    'platformVersion',
    'fullVersionList'
  ]).then((high) => {
    const browser = Array.isArray(high.fullVersionList)
      ? high.fullVersionList.find(
          (item) => !/Chromium|Not.?A.?Brand/i.test(item.brand)
        ) || high.fullVersionList[0]
      : null;

    return {
      ...fallback,
      model: high.model || null,
      platform: high.platform || fallback.platform,
      platformVersion: high.platformVersion || null,
      browser: browser?.brand || null,
      browserVersion: browser?.version || null
    };
  }).catch(() => fallback);
}

const SECTIONS = [
  { id: 'overview', key: 'profileOverview' },
  { id: 'curriculum', key: 'learningCurriculum' },
  { id: 'notifications', key: 'notifications' },
  { id: 'security', key: 'securityLogin' },
  { id: 'devices', key: 'connectedDevices' },
  { id: 'preferences', key: 'preferencesTheme' },
  { id: 'referral', key: 'referralProgram' },
  { id: 'parent', key: 'parentGuardian' },
  { id: 'billing', key: 'billingPayments' },
  { id: 'certificates', key: 'certificates' },
  { id: 'api', key: 'apiAccess' },
  { id: 'webhooks', key: 'webhooks' },
  { id: 'account', key: 'accountData' }
];

function Toggle({ active, onClick, label }) {
  return (
    <button
      type="button"
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 ${active ? 'bg-primary-700' : 'bg-slate-300'}`}
      onClick={onClick}
      role="switch"
      aria-checked={active}
      aria-label={label}
    ><span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${active ? 'translate-x-6' : 'translate-x-1'}`} /></button>
  );
}

function getExactErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  if (typeof error === 'string') return error;
  if (error instanceof Error && error.message) return error.message;
  if (typeof error.message === 'string' && error.message.trim()) return error.message.trim();
  if (typeof error.error === 'string' && error.error.trim()) return error.error.trim();
  if (typeof error.error?.message === 'string' && error.error.message.trim()) return error.error.message.trim();
  if (typeof error.details === 'string' && error.details.trim()) return error.details.trim();
  if (typeof error.hint === 'string' && error.hint.trim()) return error.hint.trim();
  if (typeof error.data?.message === 'string' && error.data.message.trim()) return error.data.message.trim();
  if (typeof error.data?.error === 'string' && error.data.error.trim()) return error.data.error.trim();
  try {
    const serialized = JSON.stringify(error);
    if (serialized && serialized !== '{}') return serialized;
  } catch {
    return fallback;
  }
  return fallback;
}

function logProfileError(context, error) {
  console.error(`[PROFILE] ${context}`, error);
}
function AliverProfileGlyph({ name, className = '' }) {
  const common = {
    viewBox: '0 0 40 40',
    width: '1em',
    height: '1em',
    fill: 'none',
    'aria-hidden': true,
    focusable: 'false',
    className: `shrink-0 overflow-visible ${className}`,
  };
  const blue = 'currentColor';
  const mint = 'currentColor';
  const stroke = { stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  switch (name) {
    case 'alert-circle':
      return <svg {...common}><path d="M20 4.5 34 12v16L20 35.5 6 28V12L20 4.5Z" {...stroke}/><path d="M20 12v10" stroke={blue} strokeWidth="2.4" strokeLinecap="round"/><circle cx="20" cy="27" r="1.6" fill={mint}/><path d="M10 14.5 20 9l10 5.5" stroke={mint} strokeWidth="1.3" strokeLinecap="round"/></svg>;
    case 'user':
      return <svg {...common}><path d="M7 31c2.2-6 6.5-9 13-9s10.8 3 13 9" {...stroke}/><path d="M20 19.5c4.1 0 7.1-3.2 7.1-7.2S24.1 5 20 5s-7.1 3.3-7.1 7.3 3 7.2 7.1 7.2Z" {...stroke}/><path d="M5 17V9l3-2.5m27 10.5V9L32 6.5" stroke={mint} strokeWidth="1.5" strokeLinecap="round"/><circle cx="20" cy="12.5" r="2" fill={blue}/></svg>;
    case 'graduation-cap':
      return <svg {...common}><path d="m3.5 13.5 16.5-8 16.5 8L20 22l-16.5-8.5Z" {...stroke}/><path d="M10 17v8.2c5.8 5 14.2 5 20 0V17M36.5 14v10" {...stroke}/><circle cx="36.5" cy="26.5" r="2" fill={mint}/><path d="M14 11.5 20 8.7l6 2.8" stroke={blue} strokeWidth="1.5" strokeLinecap="round"/></svg>;
    case 'id-card':
      return <svg {...common}><rect x="4.5" y="7" width="31" height="26" rx="4" {...stroke}/><circle cx="13.5" cy="17" r="4" stroke={blue} strokeWidth="1.7"/><path d="M7.5 27c1.2-3 3.2-4.4 6-4.4s4.8 1.4 6 4.4M23 15h7m-7 5h7m-7 5h4" {...stroke}/><path d="m28 7 3 3" stroke={mint} strokeWidth="2" strokeLinecap="round"/></svg>;
    case 'pen':
      return <svg {...common}><path d="m8 28-1.5 6.5L13 33l19-19-5-5L8 28Z" {...stroke}/><path d="m23.5 12.5 5 5M7 34.5l6-1.5" stroke={blue} strokeWidth="1.7" strokeLinecap="round"/><path d="m25 7 3-3 8 8-3 3" stroke={mint} strokeWidth="1.7" strokeLinejoin="round"/><path d="M6 7h11M6 12h7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity=".6"/></svg>;
    case 'route':
      return <svg {...common}><path d="M8 31c0-6 8-6 8-12S8 14 8 9m24 22c0-6-8-6-8-12s8-5 8-10" {...stroke}/><circle cx="8" cy="7" r="3" stroke={mint} strokeWidth="1.8"/><circle cx="32" cy="7" r="3" stroke={blue} strokeWidth="1.8"/><path d="M16 20h8m-4-4 4 4-4 4" stroke={mint} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/><circle cx="20" cy="32" r="2" fill={blue}/></svg>;
    case 'bell':
      return <svg {...common}><path d="M10 27h20l-3-4v-7c0-5-2.7-8-7-8s-7 3-7 8v7l-3 4Z" {...stroke}/><path d="M16 31c1.5 3 6.5 3 8 0" stroke={blue} strokeWidth="1.8" strokeLinecap="round"/><path d="M7 15c0-4 2-7 5-9m21 9c0-4-2-7-5-9" stroke={mint} strokeWidth="1.6" strokeLinecap="round"/><circle cx="29" cy="8" r="3" fill={mint} stroke="var(--color-surface)" strokeWidth="1.2"/></svg>;
    case 'key':
      return <svg {...common}><circle cx="14" cy="17" r="8" {...stroke}/><circle cx="14" cy="17" r="2.5" stroke={mint} strokeWidth="1.6"/><path d="m20 22 12 12m-4-4 4-4m-8 0 4-4" {...stroke}/><path d="M9 8.5 12 5" stroke={blue} strokeWidth="2" strokeLinecap="round"/></svg>;
    case 'fingerprint':
      return <svg {...common}><path d="M9 18c0-7 4-11 11-11s11 4 11 11m-26 1c0-9 5-15 15-15s15 6 15 15M14 20c0-4 2-6 6-6s6 2 6 6c0 7-2 11-5 14m-12-8c1-3 1-5 1-7m19 0c0 5-1 10-4 14M18 21c0 5-1 8-3 11" {...stroke}/><path d="M20 19v5" stroke={mint} strokeWidth="2.2" strokeLinecap="round"/><circle cx="20" cy="16" r="2" fill={blue}/></svg>;
    case 'laptop':
      return <svg {...common}><rect x="7" y="6" width="26" height="21" rx="2.5" {...stroke}/><path d="M3.5 31h33l-3-4H6.5l-3 4Z" {...stroke}/><path d="M12 12h10m-10 4h7" stroke={blue} strokeWidth="1.5" strokeLinecap="round"/><circle cx="27.5" cy="18.5" r="2.5" stroke={mint} strokeWidth="1.6"/><path d="M25 22h5" stroke={mint} strokeWidth="1.5" strokeLinecap="round"/></svg>;
    case 'sliders':
      return <svg {...common}><path d="M7 8h26M7 20h26M7 32h26" {...stroke}/><circle cx="15" cy="8" r="3.5" fill="var(--color-surface)" stroke={blue} strokeWidth="2"/><circle cx="25" cy="20" r="3.5" fill="var(--color-surface)" stroke={mint} strokeWidth="2"/><circle cx="13" cy="32" r="3.5" fill="var(--color-surface)" stroke="currentColor" strokeWidth="1.8"/></svg>;
    case 'gift':
      return <svg {...common}><rect x="6" y="17" width="28" height="18" rx="2" {...stroke}/><path d="M4 12h32v6H4zM20 12v23" {...stroke}/><path d="M20 12c-9 0-12-3-9-6 3-3 7 1 9 6Zm0 0c9 0 12-3 9-6-3-3-7 1-9 6Z" stroke={blue} strokeWidth="1.7" strokeLinejoin="round"/><path d="M8 23h8m8 0h8" stroke={mint} strokeWidth="1.4" strokeLinecap="round"/></svg>;
    case 'user-group':
      return <svg {...common}><circle cx="15" cy="13" r="5" {...stroke}/><circle cx="28" cy="15" r="4" stroke={blue} strokeWidth="1.7"/><path d="M4.5 31c.8-5.2 4.3-8 10.5-8s9.7 2.8 10.5 8m-1.5-7c5.8-.8 9.4 1.6 10.5 6.2" {...stroke}/><path d="M20 5v4m-2-2h4" stroke={mint} strokeWidth="1.5" strokeLinecap="round"/></svg>;
    case 'credit-card':
      return <svg {...common}><rect x="4" y="8" width="32" height="24" rx="4" {...stroke}/><path d="M4.5 15h31" stroke={blue} strokeWidth="3"/><path d="M9 24h8m-8 4h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><circle cx="29" cy="25" r="3.5" stroke={mint} strokeWidth="1.8"/><path d="m27.5 25 1 1 2-2" stroke={mint} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>;
    case 'award':
      return <svg {...common}><path d="m11 22-2 13 11-5 11 5-2-13" stroke={blue} strokeWidth="1.8" strokeLinejoin="round"/><circle cx="20" cy="15" r="10" {...stroke}/><path d="m20 8 2.1 4.4 4.9.7-3.5 3.4.8 4.9-4.3-2.3-4.3 2.3.8-4.9-3.5-3.4 4.9-.7L20 8Z" stroke={mint} strokeWidth="1.5" strokeLinejoin="round"/></svg>;
    case 'terminal':
      return <svg {...common}><rect x="4.5" y="6" width="31" height="28" rx="3" {...stroke}/><path d="M5 12h30" stroke={blue} strokeWidth="2"/><path d="m10 18 5 4-5 4m9 0h8" stroke={mint} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"/><circle cx="9" cy="9" r="1" fill={mint}/><circle cx="13" cy="9" r="1" fill={blue}/></svg>;
    case 'webhook':
      return <svg {...common}><path d="M15 10a7 7 0 0 1 13 2m-1 9a7 7 0 0 1-12 5m-7-4a7 7 0 0 1 0-12" {...stroke}/><circle cx="13" cy="10" r="4" stroke={blue} strokeWidth="1.8"/><circle cx="28" cy="13" r="4" stroke={mint} strokeWidth="1.8"/><circle cx="18" cy="27" r="4" stroke="currentColor" strokeWidth="1.8"/><path d="m16 13 5 8m4-4-4 6" stroke={blue} strokeWidth="1.5" strokeLinecap="round"/><circle cx="13" cy="10" r="1.2" fill={mint}/></svg>;
    case 'shield':
      return <svg {...common}><path d="M20 4 33 9v9c0 8-5.3 13.8-13 18-7.7-4.2-13-10-13-18V9l13-5Z" {...stroke}/><path d="M20 10v18" stroke={blue} strokeWidth="1.4" strokeDasharray="2.5 3"/><path d="m13.5 19.5 4.2 4 8.8-9" stroke={mint} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/><circle cx="29" cy="9.5" r="2" fill={blue}/></svg>;
    default:
      return <svg {...common}><circle cx="20" cy="20" r="13" {...stroke}/><path d="m13 20 5 5 9-11" stroke={mint} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  }
}

function ProfileError({ error, title = "We couldn't load this section", onRetry, t }) {
  if (!error) return null;

  return (
    <div className={UI.profile.error} role="alert" aria-live="assertive">
      <div className={UI.profile.errorIcon}>
        <AliverProfileGlyph name="alert-circle" />
      </div>
      <div className={UI.profile.errorBody}>
        <h4 className="text-sm font-bold text-red-800">{title}</h4>
        <p className="mb-3 mt-1 text-sm leading-6 text-slate-700">{error}</p>
        {onRetry && (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            {t('common.retry')}
          </Button>
        )}
      </div>
    </div>
  );
}

export default function Profile() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, refresh, logout } = useAuth();
  const { theme, toggleTheme, uiPreferences } = useLayout();
  const { locale, setLocale, t } = useI18n();
  const addToast = useToast();

  const [activeSection, setActiveSection] = useState(() => searchParams.get('section') || 'overview');
  const returnToAfterPayment = getSafeReturnPath(searchParams.get('return_to'));
  const requestedPlanId = searchParams.get('plan_id');
  const paymentStatus = searchParams.get('payment');

  useEffect(() => {
    if (requestedPlanId) setActiveSection('billing');
  }, [requestedPlanId]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingBio, setSavingBio] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [passwordCaptchaToken, setPasswordCaptchaToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passkeys, setPasskeys] = useState([]);
  const [passkeyPassword, setPasskeyPassword] = useState('');
  const [passkeyCaptchaToken, setPasskeyCaptchaToken] = useState('');
  const [registeringPasskey, setRegisteringPasskey] = useState(false);
  const [deletingPasskeyId, setDeletingPasskeyId] = useState(null);

  const [levelReqTrack, setLevelReqTrack] = useState('');
  const [levelReqReason, setLevelReqReason] = useState('');
  const [levelReqLoading, setLevelReqLoading] = useState(false);

  const [profileMeta, setProfileMeta] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);

  const [availableLevels, setAvailableLevels] = useState([]);
  const [availableLevelsLoading, setAvailableLevelsLoading] = useState(false);

  const [bundle, setBundle] = useState(null);
  const [bundleLoading, setBundleLoading] = useState(true);

  const [notifPrefs, setNotifPrefs] = useState([]);
  const [devices, setDevices] = useState([]);
  const [billing, setBilling] = useState(null);
  const [creatingCryptoPlanId, setCreatingCryptoPlanId] = useState(null);
  const [billingPaymentMessage, setBillingPaymentMessage] = useState(() => {
    const paymentState = searchParams.get('payment');
    if (paymentState === 'success') return 'Payment submitted. Your premium access will activate after NOWPayments confirms the transaction. Refresh this page if your plan does not update shortly.';
    if (paymentState === 'cancelled') return 'Checkout was cancelled. You can choose a plan and try again whenever you are ready.';
    return '';
  });
  const [referral, setReferral] = useState(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutCurrency, setPayoutCurrency] = useState('USD');
  const [payoutMethod, setPayoutMethod] = useState('mobile_money');
  const [payoutAccountName, setPayoutAccountName] = useState('');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [payoutNetwork, setPayoutNetwork] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);
  const [certificates, setCertificates] = useState([]);
  const [apiKeys, setApiKeys] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [sectionLoading, setSectionLoading] = useState(false);
  const [revokingDeviceId, setRevokingDeviceId] = useState(null);
  const [revokingKeyId, setRevokingKeyId] = useState(null);
  const [deletingWebhookId, setDeletingWebhookId] = useState(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [deletionLoading, setDeletionLoading] = useState(false);
  const [savingUIPreference, setSavingUIPreference] = useState(null);
  const [saveStatus, setSaveStatus] = useState({});


  const [guardianName, setGuardianName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianRelationship, setGuardianRelationship] = useState('Parent');
  const [savingGuardian, setSavingGuardian] = useState(false);

  const [newWebhookUrl, setNewWebhookUrl] = useState('');
  const [creatingWebhook, setCreatingWebhook] = useState(false);
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState(null);
  const [webhookEvents, setWebhookEvents] = useState(['quiz.completed', 'webhook.test']);
  const [webhookSecret, setWebhookSecret] = useState(null);
  const [testingWebhookId, setTestingWebhookId] = useState(null);
  const [updatingWebhookId, setUpdatingWebhookId] = useState(null);

  const [profileError, setProfileError] = useState('');
  const [bundleError, setBundleError] = useState('');
  const [curriculumError, setCurriculumError] = useState('');
  const [sectionError, setSectionError] = useState('');

  useEffect(() => {
    if (!newPassword) {
      setPasswordStrength(null);
      return undefined;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      getPasswordStrength(newPassword)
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
  }, [newPassword]);

  useEffect(() => {
    if (user?.full_name) setFullName(user.full_name);
    if (user?.profile?.display_name) setDisplayName(user.profile.display_name);
  }, [user]);

  const loadProfile = useCallback(async () => {
    setProfileLoading(true);
    setProfileError('');
    try {
      const data = await getProfile();
      if (!data || typeof data !== 'object') {
        throw new Error(`Profile request succeeded but returned invalid data: ${JSON.stringify(data)}`);
      }
      setProfileMeta(data);
      setBio(data?.bio || '');
      const loadedFullName = String(
        data?.full_name ?? data?.name ?? user?.full_name ?? ''
      );
      const loadedDisplayName = String(
        data?.display_name ?? data?.profile?.display_name ?? user?.profile?.display_name ?? ''
      );
      setFullName(loadedFullName);
      setDisplayName(loadedDisplayName);
      console.info('[PROFILE] Profile loaded successfully', data);
    } catch (error) {
      const message = getExactErrorMessage(error, 'Failed to load your profile.');
      logProfileError('getProfile failed', error);
      setProfileError(message);
      addToast(message, 'error');
    } finally {
      setProfileLoading(false);
    }
  }, [addToast]);

  const loadBundle = useCallback(async () => {
    setBundleLoading(true);
    setBundleError('');
    try {
      const data = await getSettingsBundle();
      if (!data || typeof data !== 'object') {
        throw new Error(`Settings bundle request succeeded but returned invalid data: ${JSON.stringify(data)}`);
      }
      setBundle(data);
      console.info('[PROFILE] Settings bundle loaded successfully', data);
    } catch (error) {
      const message = getExactErrorMessage(error, 'Failed to load profile settings.');
      logProfileError('getSettingsBundle failed', error);
      setBundleError(message);
      addToast(message, 'error');
    } finally {
      setBundleLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    if (!user) {
      setProfileLoading(false);
      setBundleLoading(false);
      setProfileMeta(null);
      setBundle(null);
      return;
    }
    loadProfile();
    loadBundle();
  }, [user, loadProfile, loadBundle]);

  const loadCurriculumLevels = useCallback(async () => {
    setAvailableLevelsLoading(true);
    setCurriculumError('');
    try {
      const data = await getCurriculumLevels();
      if (!Array.isArray(data)) {
        throw new Error(`Curriculum levels request returned invalid data: ${JSON.stringify(data)}`);
      }
      setAvailableLevels(data);
      console.info('[PROFILE] Curriculum levels loaded successfully', data);
    } catch (error) {
      const message = getExactErrorMessage(error, 'Failed to load curriculum levels.');
      logProfileError('getCurriculumLevels failed', error);
      setCurriculumError(message);
      addToast(message, 'error');
    } finally {
      setAvailableLevelsLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    if (!profileMeta || profileMeta.role === 'teacher' || availableLevels.length || availableLevelsLoading) {
      return;
    }
    loadCurriculumLevels();
  }, [profileMeta, availableLevels.length, availableLevelsLoading, loadCurriculumLevels]);


  const handleReferralPayout = async (event) => {
    event.preventDefault();
    if (submittingPayout) return;
    setSubmittingPayout(true);
    try {
      const payout_details = payoutMethod === 'crypto'
        ? { wallet_address: payoutAccount, network: payoutNetwork, account_name: payoutAccountName }
        : { account_name: payoutAccountName, ...(payoutMethod === 'mobile_money' ? { phone_number: payoutAccount, provider: payoutNetwork } : { account_number: payoutAccount, provider: payoutNetwork }) };
      await requestReferralPayout({ amount: Number(payoutAmount), currency: payoutCurrency, payout_method: payoutMethod, payout_details });
      const refreshed = await getReferralStats();
      setReferral(refreshed);
      setPayoutAmount('');
      addToast('Payout request submitted for review.', 'success');
    } catch (error) {
      addToast(error.message || 'Unable to submit payout request.', 'error');
    } finally {
      setSubmittingPayout(false);
    }
  };

  const loadSection = useCallback(
    async (id) => {
      setSectionLoading(true);
      setSectionError('');
      try {
        let data;
        if (id === 'security') {
          data = await getPasskeys();
          if (!Array.isArray(data)) throw new Error(`Passkeys request returned invalid data: ${JSON.stringify(data)}`);
          setPasskeys(data);
        } else if (id === 'notifications') {
          data = await getProfileNotificationPreferences();
          if (!Array.isArray(data)) throw new Error(`Notifications request returned invalid data: ${JSON.stringify(data)}`);
          setNotifPrefs(data);
        } else if (id === 'devices') {
          const device = await collectBrowserDeviceMetadata();
          if (device) await updateDeviceMetadata(device);
          data = await getDevices();
          if (!Array.isArray(data)) throw new Error(`Devices request returned invalid data: ${JSON.stringify(data)}`);
          setDevices(data);
        } else if (id === 'billing') {
          data = await getBillingSummary();
          if (!data || typeof data !== 'object') throw new Error(`Billing request returned invalid data: ${JSON.stringify(data)}`);
          setBilling(data);
        } else if (id === 'referral') {
          data = await getReferralStats();
          if (!data || typeof data !== 'object') throw new Error(`Referral request returned invalid data: ${JSON.stringify(data)}`);
          setReferral(data);
        } else if (id === 'certificates') {
          data = await getCertificates();
          if (!Array.isArray(data)) throw new Error(`Certificates request returned invalid data: ${JSON.stringify(data)}`);
          setCertificates(data);
        } else if (id === 'api') {
          data = await getApiKeys();
          if (!Array.isArray(data)) throw new Error(`API keys request returned invalid data: ${JSON.stringify(data)}`);
          setApiKeys(data);
        } else if (id === 'webhooks') {
          data = await getWebhooks();
          if (!Array.isArray(data)) throw new Error(`Webhooks request returned invalid data: ${JSON.stringify(data)}`);
          setWebhooks(data);
        }
        console.info(`[PROFILE] Section "${id}" loaded successfully`, data);
      } catch (error) {
        const message = getExactErrorMessage(error, `Failed to load the ${id} section.`);
        logProfileError(`loadSection("${id}") failed`, error);
        setSectionError(message);
        addToast(message, 'error');
      } finally {
        setSectionLoading(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    loadSection(activeSection);
  }, [activeSection, loadSection]);

  useEffect(() => {
    if (paymentStatus === 'cancelled') {
      setBillingPaymentMessage('Payment was cancelled. You can choose a subscription plan whenever you are ready.');
      return undefined;
    }

    if (paymentStatus !== 'success') return undefined;

    let active = true;
    let activated = false;
    let attempts = 0;
    let timer;

    setBillingPaymentMessage('Payment received. Waiting for the payment provider to confirm your subscription…');

    const verifyActivation = async () => {
      if (activated) return;
      attempts += 1;
      try {
        const latest = await getBillingSummary();
        if (!active) return;
        setBilling(latest);
        const expiry = latest?.subscription?.expires_at ? new Date(latest.subscription.expires_at).getTime() : 0;
        if (latest?.subscription?.status === 'active' && expiry > Date.now()) {
          activated = true;
          if (timer) clearInterval(timer);
          setBillingPaymentMessage('Your premium subscription is active.');
          if (returnToAfterPayment) navigate(returnToAfterPayment, { replace: true });
          return;
        }
      } catch {}

      if (attempts >= 24) {
        setBillingPaymentMessage('Your payment is still being verified. Your access will update automatically after confirmation. You can refresh this page to check again.');
      }
    };

    timer = setInterval(() => {
      if (activated || attempts >= 24) {
        clearInterval(timer);
        return;
      }
      verifyActivation();
    }, 5000);
    verifyActivation();

    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [paymentStatus, returnToAfterPayment, navigate]);

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    if (sidebarOpen) document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [sidebarOpen]);

  const handleCryptoSubscription = async (plan) => {
    if (!plan?.id || creatingCryptoPlanId) return;

    setCreatingCryptoPlanId(plan.id);
    setBillingPaymentMessage('');

    try {
      const result = await createSubscriptionCryptoInvoice(plan.id, searchParams.get('return_to') || '');
      if (!result?.invoice_url) {
        throw new Error('The payment provider did not return a checkout link.');
      }

      window.location.assign(result.invoice_url);
    } catch (error) {
      const message = getExactErrorMessage(error, 'Unable to start cryptocurrency checkout.');
      setBillingPaymentMessage(message);
      addToast(message, 'error');
      setCreatingCryptoPlanId(null);
    }
  };

  const selectSection = (id) => {
    setActiveSection(id);
    setSidebarOpen(false);
    setSectionError('');
  };

  const levelChangeOptions = useMemo(
    () => availableLevels.filter((lvl) => lvl.display_name !== profileMeta?.track),
    [availableLevels, profileMeta]
  );

  const [passwordStrength, setPasswordStrength] = useState(null);

  const setSaveResult = (key, status) => {
    setSaveStatus((prev) => ({ ...prev, [key]: status }));
    window.setTimeout(() => setSaveStatus((prev) => ({ ...prev, [key]: null })), 1800);
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    const trimmed = fullName.trim();
    const trimmedDisplayName = displayName.trim();
    if (trimmed.length < 2 || trimmed.length > 100) {
      addToast('Name must be between 2 and 100 characters', 'error');
      return;
    }
    const currentName = String(
      user?.full_name ?? profileMeta?.full_name ?? profileMeta?.name ?? ''
    ).trim();
    const currentDisplayName = String(
      user?.profile?.display_name ?? profileMeta?.display_name ?? profileMeta?.profile?.display_name ?? ''
    ).trim();
    if (trimmed === currentName && trimmedDisplayName === currentDisplayName) {
      setSaveResult('profile', null);
      addToast('No changes to save', 'error');
      return;
    }
    setSaveResult('profile', null);
    setSavingProfile(true);
    try {
      await updateProfile(trimmed);
      if (trimmedDisplayName && trimmedDisplayName.length >= 2) {
        await updateDisplayName(trimmedDisplayName);
      }
      await refresh();
      setSaveResult('profile', 'success');
      addToast('Profile updated', 'success');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to update profile');
      logProfileError('handleProfileSubmit failed', err);
      setSaveResult('profile', 'error');
      addToast(message, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleBioSubmit = async (e) => {
    e.preventDefault();
    if (bio.trim() === String(profileMeta?.bio || '').trim()) {
      setSaveResult('bio', null);
      addToast('No changes to save', 'error');
      return;
    }
    setSaveResult('bio', null);
    setSavingBio(true);
    try {
      await updateBio(bio.trim());
      setSaveResult('bio', 'success');
      addToast('Biography updated', 'success');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to update biography');
      logProfileError('handleBioSubmit failed', err);
      setSaveResult('bio', 'error');
      addToast(message, 'error');
    } finally {
      setSavingBio(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setSaveResult('password', null);
    if (newPassword !== confirmPassword) {
      addToast('Passwords do not match', 'error');
      return;
    }
    if (newPassword.length < 10) {
      addToast('Password must be at least 10 characters', 'error');
      return;
    }
    if (!passwordCaptchaToken) {
      addToast('Please complete the security verification before changing your password.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword(currentPassword, newPassword, passwordCaptchaToken);
      setCurrentPassword('');
      setPasswordCaptchaToken('');
      setNewPassword('');
      setConfirmPassword('');
      setSaveResult('password', 'success');
      addToast('Password changed', 'success');
    } catch (err) {
      setPasswordCaptchaToken('');
      const message = getExactErrorMessage(err, 'Failed to change password');
      logProfileError('handlePasswordSubmit failed', err);
      setSaveResult('password', 'error');
      addToast(message, 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRegisterPasskey = async () => {
    if (!user?.email) {
      addToast('Your account email is unavailable. Please refresh and try again.', 'error');
      return;
    }

    if (!passkeyPassword) {
      addToast('Enter your current password to authorize adding this passkey.', 'error');
      return;
    }

    if (typeof window === 'undefined' || !window.isSecureContext || !window.PublicKeyCredential) {
      addToast('This browser does not currently support secure passkey registration.', 'error');
      return;
    }

    if (!passkeyCaptchaToken) {
      addToast('Please complete the security verification before adding a passkey.', 'error');
      return;
    }

    setRegisteringPasskey(true);

    try {
      const { signInForPasskeyEnrollment, registerPasskey } = await import('../lib/passkeyClient');
      await signInForPasskeyEnrollment(user.email, passkeyPassword, passkeyCaptchaToken);
      const { data, error } = await registerPasskey();
      if (error) throw error;

      setPasskeyPassword('');
      setPasskeyCaptchaToken('');
      await loadSection('security');
      addToast(
        data?.friendly_name
          ? `Passkey added: ${data.friendly_name}`
          : 'Your passkey has been added',
        'success'
      );
    } catch (err) {
      const message = getExactErrorMessage(err, 'Passkey registration failed.');
      logProfileError('handleRegisterPasskey failed', err);
      addToast(message, 'error');
    } finally {
      setRegisteringPasskey(false);
    }
  };

  const handleDeletePasskey = async (passkeyId) => {
    if (!passkeyId) return;

    if (!window.confirm('Remove this passkey from your account? You will no longer be able to use it to sign in.')) {
      return;
    }

    setDeletingPasskeyId(passkeyId);

    try {
      await deletePasskey(passkeyId);
      setPasskeys((prev) => prev.filter((passkey) => passkey.id !== passkeyId));
      addToast('Passkey removed', 'success');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to remove passkey.');
      logProfileError('handleDeletePasskey failed', err);
      addToast(message, 'error');
    } finally {
      setDeletingPasskeyId(null);
    }
  };

  const handleLevelChangeRequest = async (e) => {
    e.preventDefault();
    setSaveResult('level', null);
    if (!levelReqTrack || !levelReqReason.trim()) {
      addToast('Please complete all fields', 'error');
      return;
    }
    setLevelReqLoading(true);
    try {
      await requestLevelChange(levelReqTrack, null, levelReqReason);
      setLevelReqTrack('');
      setLevelReqReason('');
      setSaveResult('level', 'success');
      addToast('Level change request submitted', 'success');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to submit request');
      logProfileError('handleLevelChangeRequest failed', err);
      setSaveResult('level', 'error');
      addToast(message, 'error');
    } finally {
      setLevelReqLoading(false);
    }
  };

  const handleUIPreferenceChange = async (key, value) => {
    const previous = uiPreferences?.[key];
    const nextUI = { ...(bundle?.profile?.preferences?.ui || uiPreferences || {}), [key]: value };

    setSavingUIPreference(key);
    try {
      const updated = await updatePreferences({
        preferences: { ui: nextUI }
      });

      setBundle((prev) => (
        prev
          ? { ...prev, profile: { ...prev.profile, ...updated.profile } }
          : prev
      ));
      await refresh();
      addToast('Display preference updated', 'success');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to update display preference');
      logProfileError('handleUIPreferenceChange failed', err);
      addToast(message, 'error');
    } finally {
      setSavingUIPreference(null);
    }

    return previous;
  };

  const handlePreferenceChange = async (field, value) => {
    try {
      const updated = await updatePreferences({ [field]: value });
      setBundle((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...updated.profile } } : prev));
      await refresh();
      addToast(field === 'language' ? 'Your language preference has been saved' : 'Your time zone preference has been saved', 'success');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to update preference');
      logProfileError('handlePreferenceChange failed', err);
      addToast(message, 'error');
    }
  };

  const handleAccessibilityToggle = async (key, currentValue) => {
    const accessibility = { ...(bundle?.profile?.accessibility || {}), [key]: !currentValue };
    try {
      const updated = await updatePreferences({ accessibility });
      setBundle((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...updated.profile } } : prev));
      await refresh();
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to update accessibility setting');
      logProfileError('handleAccessibilityToggle failed', err);
      addToast(message, 'error');
    }
  };

  const handleNotifToggle = async (module, field, current) => {
    setNotifPrefs((prev) => prev.map((p) => (p.module === module ? { ...p, [field]: !current } : p)));
    try {
      await updateProfileNotificationPreference(module, { [field]: !current });
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to update notification setting');
      logProfileError('handleNotifToggle failed', err);
      addToast(message, 'error');
      loadSection('notifications');
    }
  };

  const handleRevokeDevice = async (sessionId) => {
    setRevokingDeviceId(sessionId);
    try {
      await revokeDevice(sessionId);
      setDevices((prev) => prev.filter((d) => d.id !== sessionId));
      addToast('Device signed out', 'success');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to revoke device');
      logProfileError('handleRevokeDevice failed', err);
      addToast(message, 'error');
    } finally {
      setRevokingDeviceId(null);
    }
  };

  const handleCreateApiKey = async () => {
    setCreatingKey(true);
    try {
      const result = await createApiKey('Default Key');
      if (!result?.raw_key) {
        throw new Error(`API key was created but no raw_key was returned: ${JSON.stringify(result)}`);
      }
      setRevealedKey(result.raw_key);
      loadSection('api');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to create key');
      logProfileError('handleCreateApiKey failed', err);
      addToast(message, 'error');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeApiKey = async (keyId) => {
    setRevokingKeyId(keyId);
    try {
      await revokeApiKey(keyId);
      setApiKeys((prev) => prev.map((k) => (k.id === keyId ? { ...k, is_active: false } : k)));
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to revoke key');
      logProfileError('handleRevokeApiKey failed', err);
      addToast(message, 'error');
    } finally {
      setRevokingKeyId(null);
    }
  };

  const handleCreateWebhook = async () => {
    if (!/^https:\/\//.test(newWebhookUrl)) {
      addToast('Enter a valid https:// URL', 'error');
      return;
    }
    setCreatingWebhook(true);
    try {
      const result = await createWebhook(newWebhookUrl, webhookEvents);
      if (!result?.webhook) throw new Error('Webhook was not created.');
      if (result.secret) setWebhookSecret(result.secret);
      setNewWebhookUrl('');
      loadSection('webhooks');
      addToast('Webhook created', 'success');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to create webhook');
      logProfileError('handleCreateWebhook failed', err);
      addToast(message, 'error');
    } finally {
      setCreatingWebhook(false);
    }
  };

  const handleTestWebhook = async (id) => {
    setTestingWebhookId(id);
    try {
      const result = await testWebhook(id);
      if (!result?.success) throw new Error('Webhook test was not completed');
      addToast('Test webhook sent', 'success');
      loadSection('webhooks');
    } catch (err) {
      addToast(getExactErrorMessage(err, 'Failed to test webhook'), 'error');
    } finally {
      setTestingWebhookId(null);
    }
  };

  const handleToggleWebhook = async (webhook) => {
    setUpdatingWebhookId(webhook.id);
    try {
      const result = await updateWebhook(webhook.id, { is_active: !webhook.is_active });
      if (!result?.webhook) throw new Error('Webhook status was not updated');
      setWebhooks((prev) => prev.map((item) => item.id === webhook.id ? { ...item, ...result.webhook } : item));
      addToast(result.webhook.is_active ? 'Webhook enabled' : 'Webhook disabled', 'success');
    } catch (err) {
      addToast(getExactErrorMessage(err, 'Failed to update webhook'), 'error');
    } finally {
      setUpdatingWebhookId(null);
    }
  };

  const handleDeleteWebhook = async (id) => {
    setDeletingWebhookId(id);
    try {
      await deleteWebhook(id);
      setWebhooks((prev) => prev.filter((w) => w.id !== id));
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to delete webhook');
      logProfileError('handleDeleteWebhook failed', err);
      addToast(message, 'error');
    } finally {
      setDeletingWebhookId(null);
    }
  };

  const handleSaveGuardian = async (e) => {
    e.preventDefault();
    setSaveResult('guardian', null);
    if (!guardianName.trim() || !guardianEmail.trim()) {
      addToast('Guardian name and email are required', 'error');
      return;
    }
    setSavingGuardian(true);
    try {
      await saveParentGuardian({
        guardian_name: guardianName.trim(),
        guardian_email: guardianEmail.trim(),
        guardian_relationship: guardianRelationship
      });
      setSaveResult('guardian', 'success');
      addToast('Guardian information saved', 'success');
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to save guardian information');
      logProfileError('handleSaveGuardian failed', err);
      setSaveResult('guardian', 'error');
      addToast(message, 'error');
    } finally {
      setSavingGuardian(false);
    }
  };

  const handleDataExport = async () => {
    setExportLoading(true);
    try {
      const result = await requestDataExport();
      const downloadUrl = result?.request?.download_url;

      if (downloadUrl) {
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = 'aliverbiopharma-data.json';
        link.target = '_blank';
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
        addToast('Your data export is ready and downloading now', 'success');
      } else {
        addToast('Your data export could not be prepared', 'error');
      }
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to export your data');
      logProfileError('handleDataExport failed', err);
      addToast(message, 'error');
    } finally {
      setExportLoading(false);
    }
  };

  const handleAccountDeletion = async () => {
    setDeletionLoading(true);
    try {
      const result = await requestAccountDeletion();

      if (result?.deleted) {
        addToast('Your account and associated personal data have been deleted', 'success');
        await logout();
      } else {
        throw new Error('Account deletion was not completed');
      }
    } catch (err) {
      const message = getExactErrorMessage(err, 'Failed to delete your account');
      logProfileError('handleAccountDeletion failed', err);
      setDeletionLoading(false);
      throw new Error(message);
    }
  };

  if (profileLoading) {
    return (
      <Container>
        <PageHeader
          title={t('profile.title')}
          subtitle={t('profile.subtitle')}
        />
        <div className={UI.profile.loadingSkeleton}>
          <Skeleton variant="avatar" width={96} height={96} />
        </div>
        <div className={UI.profile.skeletonGrid}>
          <Card variant="inset" loading={true} loadingLines={4} />
          <Card variant="inset" loading={true} loadingLines={4} />
        </div>
        {profileError && <ProfileError error={profileError} title={t('profile.profileLoadError')} onRetry={loadProfile} t={t} />}
        {bundleError && <ProfileError error={bundleError} title={t('profile.settingsLoadError')} onRetry={loadBundle} t={t} />}
      </Container>
    );
  }

  const initial = (profileMeta?.display_name || profileMeta?.full_name || user?.email || 'S').charAt(0).toUpperCase();

  return (
    <main className={UI.profile.page}>
      <Container>
        {profileError && <ProfileError error={profileError} title={t('profile.profileDataLoadError')} onRetry={loadProfile} />}
        {bundleError && <ProfileError error={bundleError} title={t('profile.settingsDataLoadError')} onRetry={loadBundle} />}

            <section className={UI.profile.overviewPanel} aria-labelledby="profile-overview-title">
              <div className={UI.profile.overviewHeading}>
                <span className={UI.profile.overviewIcon} aria-hidden="true">
                  <AliverProfileGlyph name="user" />
                </span>
                <div>
                  <h2 id="profile-overview-title">Your profile</h2>
                  <p>Keep your personal details and learning programme up to date.</p>
                </div>
              </div>

              <div className={UI.profile.overviewSummary}>
                <div className={UI.profile.summaryIdentity}>
                  <div className={UI.profile.summaryAvatar}>
                    <ProfilePictureUpload
                      currentUrl={user?.profile?.profile_picture_url}
                      onUpdate={() => refresh()}
                      size={96}
                    />
                  </div>
                  <div className={UI.profile.summaryName}>
                    <h3>{profileMeta?.display_name || profileMeta?.full_name || user?.email || 'Student'}</h3>
                    <p>
                      <AliverProfileGlyph name="graduation-cap" />
                      <span>{profileMeta?.role === 'teacher' ? 'Teacher' : profileMeta?.track || 'Student'}</span>
                    </p>
                    <span className={UI.profile.summaryStatus}>
                      <span aria-hidden="true" />
                      {profileMeta?.is_active === false ? 'Inactive' : 'Active'}
                    </span>
                  </div>
                </div>

                <div className={UI.profile.summaryDetails}>
                  <div className={UI.profile.summaryDetail}>
                    <svg className={UI.profile.detailSymbol} viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M4.5 9.5 16 18l11.5-8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M6.5 6.5h19A2.5 2.5 0 0 1 28 9v14a2.5 2.5 0 0 1-2.5 2.5h-19A2.5 2.5 0 0 1 4 23V9a2.5 2.5 0 0 1 2.5-2.5Z" stroke="currentColor" strokeWidth="1.8"/><path d="M4.8 23.2 12 16.8m15.2 6.4L20 16.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/><circle cx="25.5" cy="6.5" r="3" fill="var(--color-secondary-600)" stroke="var(--color-surface)" strokeWidth="1.2"/></svg>
                    <span className={UI.profile.summaryDetailLabel}>{t('profile.email')}:</span>
                    <strong>{profileMeta?.email || user?.email || '—'}</strong>
                  </div>
                  <div className={UI.profile.summaryDetail}>
                    <svg className={UI.profile.detailSymbol} viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M4.5 9.5c4.2-1.8 8-.9 11.5 1.8v15c-3.5-2.7-7.3-3.6-11.5-1.8v-15Zm23 0c-4.2-1.8-8-.9-11.5 1.8v15c3.5-2.7 7.3-3.6 11.5-1.8v-15Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="M8 13.5c1.7-.3 3.4 0 4.8.8m-4.8 3c1.7-.3 3.4 0 4.8.8m11.2-4.6c-1.7-.3-3.4 0-4.8.8m4.8 3c-1.7-.3-3.4 0-4.8.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round"/><path d="M16 5.5v4" stroke="var(--color-primary-500)" strokeWidth="2" strokeLinecap="round"/><circle cx="16" cy="4" r="2" fill="var(--color-secondary-600)"/></svg>
                    <span className={UI.profile.summaryDetailLabel}>Programme:</span>
                    <strong>{profileMeta?.programme || profileMeta?.track || profileMeta?.class_name || 'Not set yet'}</strong>
                  </div>
                  <div className={UI.profile.summaryDetail}>
                    <svg className={UI.profile.detailSymbol} viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 3.5 19.1 6l4-.2 1.7 3.6 3.6 1.7-.2 4L30.5 18l-2.3 3.1.2 4-3.6 1.7-1.7 3.6-4-.2L16 32.5l-3.1-2.3-4 .2-1.7-3.6-3.6-1.7.2-4L1.5 18l2.3-3.1-.2-4 3.6-1.7 1.7-3.6 4 .2L16 3.5Z" transform="translate(0 -2)" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round"/><circle cx="16" cy="16" r="8.2" stroke="currentColor" strokeWidth="1.5"/><path d="M16 10.5v5.8l4 2.3" stroke="var(--color-primary-500)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="16" cy="16" r="1.6" fill="var(--color-secondary-600)"/></svg>
                    <span className={UI.profile.summaryDetailLabel}>Member Since:</span>
                    <strong>{profileMeta?.created_at ? new Date(profileMeta.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'}</strong>
                  </div>
                </div>
              </div>

              <div className={UI.profile.categories}>
                <div className={UI.profile.categoriesHeading}>
                  <span />
                  <h2>Manage your profile</h2>
                  <span />
                </div>

                <div className={UI.profile.categoryGrid}>
                  <button type="button" className={UI.profile.categoryCard} onClick={() => selectSection('overview')}>
                    <span className={UI.profile.categoryIconPrimary}><svg viewBox="0 0 40 40" aria-hidden="true" fill="none"><path d="M7 30.5c1.8-5.8 6.3-8.7 13-8.7s11.2 2.9 13 8.7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M20 20.2c4.2 0 7.4-3.3 7.4-7.5S24.2 5.2 20 5.2s-7.4 3.3-7.4 7.5 3.2 7.5 7.4 7.5Z" stroke="currentColor" strokeWidth="1.8"/><path d="M5 18.5v-7l3.2-3.2m26.8 10.2v-7l-3.2-3.2" stroke="var(--color-secondary-600)" strokeWidth="1.5" strokeLinecap="round"/><circle cx="20" cy="12.7" r="2" fill="var(--color-primary-500)"/></svg></span>
                    <span>Personal details</span>
                  </button>
                  <button type="button" className={UI.profile.categoryCard} onClick={() => selectSection('curriculum')}>
                    <span className={UI.profile.categoryIcon}><svg viewBox="0 0 40 40" aria-hidden="true" fill="none"><path d="m4 13.5 16-8 16 8-16 8-16-8Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M10 17v8.5c5.7 5.1 14.3 5.1 20 0V17M36 14v10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="36" cy="26.5" r="2" fill="var(--color-secondary-600)"/><path d="M14 11.5 20 8.7l6 2.8" stroke="var(--color-primary-500)" strokeWidth="1.5" strokeLinecap="round"/></svg></span>
                    <span>Learning programme</span>
                  </button>
                  <button type="button" className={UI.profile.categoryCard} onClick={() => selectSection('security')}>
                    <span className={UI.profile.categoryIcon}><svg viewBox="0 0 40 40" aria-hidden="true" fill="none"><path d="M20 4.5 32 9v9.3c0 7.7-4.8 13.3-12 17.2-7.2-3.9-12-9.5-12-17.2V9l12-4.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M20 10v19" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.5 3"/><path d="m14.5 19.5 3.7 3.6 7.6-8" stroke="var(--color-secondary-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="29.5" cy="9.5" r="2.3" fill="var(--color-primary-500)"/></svg></span>
                    <span>Security</span>
                  </button>
                  <button type="button" className={UI.profile.categoryCard} onClick={() => selectSection('preferences')}>
                    <span className={UI.profile.categoryIconPrimary}><svg viewBox="0 0 40 40" aria-hidden="true" fill="none"><path d="m20 5 3 2.2 3.7-.2 1.5 3.4 3.4 1.5-.2 3.7 2.2 3-2.2 3 .2 3.7-3.4 1.5-1.5 3.4-3.7-.2-3 2.2-3-2.2-3.7.2-1.5-3.4-3.4-1.5.2-3.7-2.2-3 2.2-3-.2-3.7 3.4-1.5 1.5-3.4 3.7.2L20 5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><circle cx="20" cy="19.5" r="6.5" stroke="currentColor" strokeWidth="1.7"/><circle cx="20" cy="19.5" r="2.5" fill="var(--color-secondary-600)"/><path d="M20 13v2m0 9v2m6.5-6.5h-2m-9 0h-2" stroke="var(--color-primary-500)" strokeWidth="1.6" strokeLinecap="round"/></svg></span>
                    <span>Preferences</span>
                  </button>
                  <button type="button" className={UI.profile.categoryCard} onClick={() => selectSection('account')}>
                    <span className={UI.profile.categoryIcon}><svg viewBox="0 0 40 40" aria-hidden="true" fill="none"><path d="M10 5.5h13l7 7v21H10v-28Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M23 5.5v7h7M15 18h10m-10 5h10m-10 5h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><path d="M5 10.5v24h20" stroke="var(--color-primary-500)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/><circle cx="28" cy="29" r="4" fill="var(--color-secondary-600)" stroke="var(--color-surface)" strokeWidth="1.3"/><path d="m26.5 29 1 1 2-2" stroke="var(--color-surface)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
                    <span>Account and data</span>
                  </button>
                </div>
              </div>
            </section>

        <div className={UI.profile.tabs} role="tablist" aria-label={t('profile.profileSections')}>
          <div className={UI.profile.tabsWrap}>
            {SECTIONS.map((section, index) => (
              <div key={section.id} className="min-w-0">
                <input
                  type="radio"
                  id={`profile-tab-${section.id}`}
                  name="profile-sections"
                  checked={activeSection === section.id}
                  onChange={() => selectSection(section.id)}
                  className={UI.profile.tabRadio}
                />
                <label
                  htmlFor={`profile-tab-${section.id}`}
                  className={UI.profile.tabLabel}
                  role="tab"
                  aria-selected={activeSection === section.id}
                  tabIndex={activeSection === section.id ? 0 : -1}
                >
                  <span>{t(`profile.${section.key}`)}</span>
                </label>
              </div>
            ))}
          </div>
        </div>

        <div className={UI.profile.layout}>
          <div className={UI.profile.content}>


            {sectionError && (
              <ProfileError
                error={sectionError}
                title={t('profile.sectionLoadError')}
                onRetry={() => loadSection(activeSection)} t={t}
              />
            )}

            {activeSection === 'overview' && (
              <>
                <form onSubmit={handleProfileSubmit}>
                  <Card variant="inset" className={UI.profile.cardMain}>
                    <h3 className={UI.profile.detailTitle}>
                      <AliverProfileGlyph name="id-card" />
                      Your personal details
                    </h3>
                    <p className={UI.profile.detailDescription}>
                      Update your legal and display name. Your display name is shown publicly across reviews and comments.
                    </p>

                    <Input label="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} required disabled={savingProfile} />
                    <Input
                      label={t('profile.displayName')}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      disabled={savingProfile}
                      hint={t('profile.displayNameHint')}
                    />
                    <Input label={t('profile.email')} value={profileMeta?.email || user?.email || ''} disabled />

                    <Button type="submit" loading={savingProfile} status={saveStatus.profile} loadingContext="brand" variant="outline" icon="circle">
                      Save Changes
                    </Button>
                  </Card>
                </form>

                <form onSubmit={handleBioSubmit}>
                  <Card variant="inset" className={UI.profile.card}>
                    <h3 className={UI.profile.detailTitle}>
                      <AliverProfileGlyph name="pen" />
                      Professional Biography
                    </h3>
                    <p className={UI.profile.detailDescription}>
                      Share a brief professional biography outlining your background, interests, and current course of study.
                    </p>

                    <textarea
                      className={`${UI.inputBase} min-h-32 resize-y border-border`}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder={t('profile.bioPlaceholder')}
                      rows={3}
                      maxLength={500}
                    />

                    <Button type="submit" loading={savingBio} status={saveStatus.bio} loadingContext="brand" variant="outline" icon="circle">
                      Save Biography
                    </Button>
                  </Card>
                </form>
              </>
            )}

            {activeSection === 'curriculum' && (
              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.detailTitle}>
                  <AliverProfileGlyph name="route" className="text-secondary-700" />
                  Learning Curriculum
                </h3>
                <p className={UI.profile.detailDescription}>
                  Your current programme is <strong className="text-primary-900">{profileMeta?.track || 'Not set yet'}</strong>, {String(profileMeta?.track || '').toLowerCase().includes('pharmacy') ? 'programme' : 'class'}{' '}
                  <strong className="text-primary-900">{profileMeta?.class_name || 'Not set yet'}</strong>. Level changes require
                  administrator approval.
                </p>

                {curriculumError && (
                  <ProfileError error={curriculumError} title="We couldn’t load the available learning programmes" onRetry={loadCurriculumLevels} />
                )}

                {profileMeta?.role !== 'teacher' && (
                  <form onSubmit={handleLevelChangeRequest}>
                    <div className={UI.profile.formGroup}>
                      <label className="text-sm font-semibold text-primary-900">New learning programme</label>
                      <select
                        className={`${UI.selectBase} border-border`}
                              value={levelReqTrack}
                        onChange={(e) => setLevelReqTrack(e.target.value)}
                        required
                        disabled={availableLevelsLoading}
                      >
                        <option value="">{t('profile.selectLevel')}</option>
                        {levelChangeOptions.map((lvl) => (
                          <option key={lvl.id || lvl.key || lvl.display_name} value={lvl.display_name}>
                            {lvl.display_name}
                          </option>
                        ))}
                      </select>
                      {availableLevelsLoading && <Spinner context="data" size="sm" />}
                    </div>

                    <div className={UI.profile.formGroup}>
                      <label className="text-sm font-semibold text-primary-900">Why are you requesting this change?</label>
                      <textarea
                        className={`${UI.inputBase} min-h-32 resize-y border-border`}
                              rows={3}
                        value={levelReqReason}
                        onChange={(e) => setLevelReqReason(e.target.value)}                        required
                      />
                    </div>

                    <Button type="submit" loading={levelReqLoading} status={saveStatus.level} loadingContext="brand" variant="outline" icon="route">
                      Submit Request
                    </Button>
                  </form>
                )}
              </Card>
            )}

            {activeSection === 'notifications' && (
              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.detailTitle}>
                  <AliverProfileGlyph name="bell" className="text-secondary-700" />
                  Notifications
                </h3>
                <p className={UI.profile.detailDescription}>
                  Select how you would like to receive updates across in-app, email, and push notification channels.
                </p>

                {sectionLoading ? (
                  <Spinner context="data" size="sm" />
                ) : (
                  notifPrefs.map((p) => (
                    <div className={UI.profile.notificationRow} key={p.module}>
                      <div className={UI.profile.rowCopy}>
                        <div className="text-sm font-semibold text-primary-900">
                          {p.module.replace(/_/g, ' ')}
                        </div>
                        <div className="text-xs text-muted">In-app · Email · Push</div>
                      </div>
                      <div className={UI.profile.toggleGroup}>
                        <Toggle active={p.in_app} onClick={() => handleNotifToggle(p.module, 'in_app', p.in_app)} />
                        <Toggle active={p.email} onClick={() => handleNotifToggle(p.module, 'email', p.email)} />
                        <Toggle active={p.push} onClick={() => handleNotifToggle(p.module, 'push', p.push)} />
                      </div>
                    </div>
                  ))
                )}

                {!sectionLoading && notifPrefs.length === 0 && !sectionError && (
                  <p className="text-sm text-muted">
                    No notification modules have been configured yet.
                  </p>
                )}
              </Card>
            )}

            {activeSection === 'security' && (
              <>
              <form onSubmit={handlePasswordSubmit}>
                <Card variant="inset" className={UI.profile.card}>
                  <h3 className={UI.profile.detailTitle}>
                    <AliverProfileGlyph name="key" className="text-amber-700" />
                    Password & Security
                  </h3>
                  <p className={UI.profile.detailDescription}>
                    We recommend updating your password periodically to maintain account security. Please choose a strong, unique password.
                  </p>

                  <Input
                    label={t('profile.currentPassword')}
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    disabled={savingPassword}
                  />
                  <Input
                    label={t('profile.newPassword')}
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    hint={t('profile.passwordMin')}
                    required
                    disabled={savingPassword}
                  />

                  {newPassword && (
                    <div className="mb-4 flex items-center gap-3">
                      <div className="progress-track h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="progress-fill"
                          data-progress={Math.round(((passwordStrength?.score || 0) / 5) * 100)}
                        />
                      </div>
                      <span className={`min-w-14 text-right text-xs font-medium ${passwordStrength?.strength === 'strong' ? 'text-emerald-700' : passwordStrength?.strength === 'fair' ? 'text-amber-700' : 'text-red-700'}`}>
                        {passwordStrength?.strength || 'Checking…'}
                      </span>
                    </div>
                  )}

                  <Input
                    label={t('profile.confirmPassword')}
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    disabled={savingPassword}
                  />

                  <TurnstileWidget
                    onTokenChange={setPasswordCaptchaToken}
                    disabled={savingPassword}
                  />

                  <Button type="submit" loading={savingPassword} status={saveStatus.password} loadingContext="conic" variant="outline" icon="lock">
                    Update Password
                  </Button>
                </Card>
              </form>

              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.detailTitle}>
                  <AliverProfileGlyph name="fingerprint" className="text-secondary-700" />
                  Passkeys
                </h3>
                <p className={UI.profile.detailDescription}>
                  Sign in securely with a passkey stored on your phone, computer, password manager, or security key.
                  Your passkey is handled by your authenticator; AliverBiopharm never receives the private key.
                </p>

                <div className={UI.profile.passkeyVerification}>
                  <div className="mb-2 text-sm font-semibold text-primary-900">
                    Verify your identity
                  </div>
                  <p className="mb-3 text-sm leading-6 text-muted">
                    Enter your current password to authorize adding a new passkey to this account. Your password is used only for this verification step.
                  </p>
                  <Input
                    label={t('profile.currentPassword')}
                    type="password"
                    value={passkeyPassword}
                    onChange={(e) => setPasskeyPassword(e.target.value)}
                    autoComplete="current-password"
                    disabled={registeringPasskey}
                    hint="After verification, your device will ask you to approve the passkey with your screen lock, PIN, fingerprint, or face."
                  />
                  <Button
                    type="button"
                    variant="outline"
                    icon="fingerprint"
                    loading={registeringPasskey}
                    loadingContext="brand"
                    onClick={handleRegisterPasskey}
                    disabled={!passkeyPassword || registeringPasskey}
                  >
                    Verify & Add Passkey
                  </Button>
                  <TurnstileWidget
                    onTokenChange={setPasskeyCaptchaToken}
                    disabled={registeringPasskey}
                  />
                </div>

                <div className="mt-5">
                  {sectionLoading ? (
                    <Spinner context="data" size="sm" />
                  ) : passkeys.length > 0 ? (
                    passkeys.map((passkey) => (
                      <div className={UI.profile.notificationRow} key={passkey.id}>
                        <div className={UI.profile.rowCopy}>
                          <div className="text-sm font-semibold text-primary-900">
                            {passkey.friendly_name || t('profile.passkey')}
                          </div>
                          <div className="text-xs text-muted">
                            Added {passkey.created_at ? new Date(passkey.created_at).toLocaleDateString() : '—'}
                            {passkey.last_used_at
                              ? ` · Last used ${new Date(passkey.last_used_at).toLocaleDateString()}`
                              : ''}
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          loading={deletingPasskeyId === passkey.id}
                          onClick={() => handleDeletePasskey(passkey.id)}
                        >
                          Remove
                        </Button>
                      </div>
                    ))
                  ) : (
                    <p className="mt-3 text-sm text-muted">
                      No passkeys are registered yet.
                    </p>
                  )}
                </div>
              </Card>
              </>
            )}

            {activeSection === 'devices' && (
              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.detailTitle}>
                  <AliverProfileGlyph name="laptop" className="text-secondary-700" />
                  Connected Devices
                </h3>
                <p className={UI.profile.detailDescription}>
                  Review and manage devices with access to your account. Revoke access for any device you do not recognize.
                </p>

                {sectionLoading ? (
                  <Spinner context="data" size="sm" />
                ) : (
                  <ul className="device-list">
                    {devices.map((d) => (
                      <li key={d.id}>
                        <Icon name={/Android/i.test(d.device_platform || d.user_agent || '') ? 'smartphone' : 'laptop'} />
                        <div className={UI.profile.rowCopy}>
                          <div className="text-sm font-semibold text-primary-900">
                            {d.device_model || (d.device_platform ? `${d.device_platform} ${t('profile.device')}` : t('profile.unknownDevice'))}
                          </div>
                          <div className="mt-1 text-xs text-muted">
                            {d.device_platform || t('profile.unknownPlatform')}{d.device_os_version ? ` ${d.device_os_version}` : ''}{d.device_browser ? ` · ${d.device_browser}${d.device_browser_version ? ` ${d.device_browser_version}` : ''}` : ''}
                          </div>
                          <div className="mt-1 break-all text-xs text-muted">
                            Device ID: {d.device_id || `Session ${d.id}`} · {d.ip_address || 'Unknown IP'} · Signed in {new Date(d.created_at).toLocaleDateString()}
                          </div>
                        </div>
                        <Button variant="outline" size="sm" loading={revokingDeviceId === d.id} onClick={() => handleRevokeDevice(d.id)}>
                          Revoke
                        </Button>
                      </li>
                    ))}
                    {devices.length === 0 && !sectionError && (
                      <li className="p-4 text-sm text-muted">
                        No active sessions found.
                      </li>
                    )}
                  </ul>
                )}
              </Card>
            )}

            {activeSection === 'preferences' && (
              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.preferencesTitle}>
                  <AliverProfileGlyph name="sliders" className="text-secondary-700" />
                  {t('profile.preferencesTheme')}
                </h3>
                <p className={UI.profile.preferencesDescription}>
                  {t('profile.preferencesDescription')}
                </p>

                <div className={UI.profile.formGroup}>
                  <label>{t('profile.appearance')}</label>
                  <div className="theme-swatch-group">
                    {[
                      { key: 'light', label: t('profile.light') },
                      { key: 'dark', label: t('profile.dark') }
                    ].map((option) => (
                      <button
                        type="button"
                        key={option.key}
                        className={`theme-swatch-option${theme === option.key ? ' active' : ''}`}
                        onClick={() => { if (theme !== option.key) toggleTheme(); }}
                        aria-pressed={theme === option.key}
                      >
                        <span>{option.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className={UI.profile.formGroup}>
                  <label>{t('profile.language')}</label>
                  <select
                    className={`${UI.selectBase} border-border`}
                    value={locale}
                    onChange={(e) => setLocale(e.target.value).catch((error) => {
                      logProfileError('setLocale failed', error);
                      addToast('Language could not be saved. Please try again.', 'error');
                    })}
                    aria-label={t('profile.language')}
                  >
                    {SUPPORTED_LOCALES.map((option) => (
                      <option key={option.code} value={option.code}>{option.nativeLabel}</option>
                    ))}
                  </select>
                  <p className={UI.profile.textMuted}>{t('profile.languageDescription')}</p>
                </div>

                <div className={UI.profile.formGroup}>
                  <label>Timezone</label>
                  <select
                    className={`${UI.selectBase} border-border`}
                    value={bundle?.profile?.timezone || user?.profile?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'}
                    onChange={(e) => handlePreferenceChange('timezone', e.target.value)}
                    aria-label={t('profile.timezonePreference')}
                  >
                    {[
                      ['Africa/Kampala', 'East Africa Time (Kampala)'],
                      ['Africa/Nairobi', 'East Africa Time (Nairobi)'],
                      ['Africa/Dar_es_Salaam', 'East Africa Time (Dar es Salaam)'],
                      ['UTC', 'UTC'],
                      ['Europe/London', 'United Kingdom'],
                      ['America/New_York', 'Eastern Time (US)'],
                      ['America/Chicago', 'Central Time (US)'],
                      ['America/Denver', 'Mountain Time (US)'],
                      ['America/Los_Angeles', 'Pacific Time (US)']
                    ].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>

                <hr className={UI.profile.dividerLarge} />

                <h4 className={UI.profile.preferencesSubtitle}>{t('profile.displayReading')}</h4>
                <div className={UI.profile.preferenceGrid}>
                  <label className={UI.profile.preferenceControl}>
                    <span>{t('profile.fontFamily')}</span>
                    <select
                      value={uiPreferences.font_family}
                      disabled={savingUIPreference === 'font_family'}
                      onChange={(e) => handleUIPreferenceChange('font_family', e.target.value)}
                     className={`${UI.selectBase} border-border`}>
                      <option value="maven">Maven Pro</option>
                      <option value="system">System Sans</option>
                      <option value="serif">Serif</option>
                      <option value="mono">Monospace</option>
                    </select>
                  </label>

                  <label className={UI.profile.preferenceControl}>
                    <span>{t('profile.textSize')}</span>
                    <select
                      value={uiPreferences.font_size}
                      disabled={savingUIPreference === 'font_size'}
                      onChange={(e) => handleUIPreferenceChange('font_size', e.target.value)}
                     className={`${UI.selectBase} border-border`}>
                      <option value="90">{t('profile.smaller')}</option>
                      <option value="100">Default</option>
                      <option value="110">Large</option>
                      <option value="120">{t('profile.extraLarge')}</option>
                    </select>
                  </label>

                  <label className={UI.profile.preferenceControl}>
                    <span>{t('profile.contentWidth')}</span>
                    <select
                      value={uiPreferences.content_width}
                      disabled={savingUIPreference === 'content_width'}
                      onChange={(e) => handleUIPreferenceChange('content_width', e.target.value)}
                     className={`${UI.selectBase} border-border`}>
                      <option value="readable">{t('profile.readable')}</option>
                      <option value="wide">{t('profile.wide')}</option>
                      <option value="full">{t('profile.full')}</option>
                    </select>
                  </label>

                  <label className={UI.profile.preferenceControl}>
                    <span>{t('profile.sectionSpacing')}</span>
                    <select
                      value={uiPreferences.section_spacing}
                      disabled={savingUIPreference === 'section_spacing'}
                      onChange={(e) => handleUIPreferenceChange('section_spacing', e.target.value)}
                     className={`${UI.selectBase} border-border`}>
                      <option value="compact">{t('profile.compact')}</option>
                      <option value="comfortable">{t('profile.comfortable')}</option>
                      <option value="spacious">{t('profile.spacious')}</option>
                    </select>
                  </label>
                </div>

                <h4 className={UI.profile.preferencesSubtitle}>{t('profile.layoutControls')}</h4>
                <div className={UI.profile.preferenceGrid}>
                  <label className={UI.profile.preferenceControl}>
                    <span>{t('profile.contentDensity')}</span>
                    <select
                      value={uiPreferences.density}
                      disabled={savingUIPreference === 'density'}
                      onChange={(e) => handleUIPreferenceChange('density', e.target.value)}
                     className={`${UI.selectBase} border-border`}>
                      <option value="compact">{t('profile.compact')}</option>
                      <option value="comfortable">{t('profile.comfortable')}</option>
                      <option value="spacious">{t('profile.spacious')}</option>
                    </select>
                  </label>

                  <label className={UI.profile.preferenceControl}>
                    <span>{t('profile.cardsSurfaces')}</span>
                    <select
                      value={uiPreferences.surface_style}
                      disabled={savingUIPreference === 'surface_style'}
                      onChange={(e) => handleUIPreferenceChange('surface_style', e.target.value)}
                     className={`${UI.selectBase} border-border`}>
                      <option value="card">{t('profile.cardSurfaces')}</option>
                      <option value="flat">{t('profile.flatSurfaces')}</option>
                    </select>
                  </label>

                  <label className={UI.profile.preferenceControl}>
                    <span>{t('profile.buttonSize')}</span>
                    <select
                      value={uiPreferences.button_size}
                      disabled={savingUIPreference === 'button_size'}
                      onChange={(e) => handleUIPreferenceChange('button_size', e.target.value)}
                     className={`${UI.selectBase} border-border`}>
                      <option value="small">{t('profile.small')}</option>
                      <option value="medium">{t('profile.default')}</option>
                      <option value="large">{t('profile.large')}</option>
                    </select>
                  </label>

                  <label className={UI.profile.preferenceControl}>
                    <span>{t('profile.buttonWidth')}</span>
                    <select
                      value={uiPreferences.button_width}
                      disabled={savingUIPreference === 'button_width'}
                      onChange={(e) => handleUIPreferenceChange('button_width', e.target.value)}
                     className={`${UI.selectBase} border-border`}>
                      <option value="auto">{t('profile.fitText')}</option>
                      <option value="full">{t('profile.fullWidth')}</option>
                    </select>
                  </label>
                </div>

                <hr className={UI.profile.dividerLarge} />

                <h4 className={UI.profile.preferencesSubtitle}>{t('profile.accessibility')}</h4>
                {[
                  ['large_text', t('profile.largeTextMode')],
                  ['high_contrast', t('profile.highContrastMode')],
                  ['reduce_motion', t('profile.reduceMotion')],
                  ['dyslexia_font', t('profile.dyslexiaFont')]
                ].map(([key, label]) => {
                  const current = !!bundle?.profile?.accessibility?.[key];
                  return (
                    <div className={UI.profile.notificationRow} key={key}>
                      <div className={UI.profile.rowCopy}>{label}</div>
                      <Toggle active={current} label={label} onClick={() => handleAccessibilityToggle(key, current)} />
                    </div>
                  );
                })}
              </Card>
            )}

            {activeSection === 'referral' && (
              <div className="space-y-6">
                <section className="rounded-2xl bg-primary-800 p-6 text-white sm:p-8">
                  <h2 className="text-2xl font-extrabold text-white sm:text-3xl">Your referral dashboard</h2>
                  <p className="mt-3 max-w-2xl text-sm leading-7 text-primary-50">Share your personal code, follow invited learners and review the experience points recorded for your referrals.</p>
                  {sectionLoading ? <div className="mt-6"><Spinner context="data" size="sm" /></div> : referral ? (
                    <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div><p className="text-xs font-semibold uppercase tracking-wide text-primary-100">Your referral code</p><p className="mt-1 break-all text-2xl font-extrabold tracking-wider text-white">{referral.referral_code || 'Not available'}</p></div>
                      <button type="button" disabled={!referral.referral_code} className="ab-btn-primary self-start" onClick={async () => { try { await navigator.clipboard.writeText(referral.referral_code); addToast(t('profile.referralCopied'), 'success'); } catch { addToast('Unable to copy your referral code.', 'error'); } }}><Icon name="copy" />Copy code</button>
                      <button type="button" disabled={!referral.referral_code} className="ab-btn-primary self-start" onClick={async () => { const link = `${window.location.origin}/register?ref=${encodeURIComponent(referral.referral_code)}`; try { await navigator.clipboard.writeText(link); addToast('Referral link copied. Share it with a friend.', 'success'); } catch { addToast('Unable to copy your referral link.', 'error'); } }}><Icon name="link" />Copy invite link</button>
                    </div>
                  ) : <p className="mt-5 text-sm text-primary-100">Referral information is not available right now.</p>}
                </section>
                {!sectionLoading && referral && (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-border bg-white p-5"><p className="text-sm font-semibold text-muted">Learners referred</p><p className="mt-2 text-3xl font-extrabold text-primary-800">{Number(referral.referral_count) || 0}</p></div>
                      <div className="rounded-xl border border-border bg-white p-5"><p className="text-sm font-semibold text-muted">XP recorded</p><p className="mt-2 text-3xl font-extrabold text-primary-800">{Number(referral.total_xp_earned) || 0}</p></div>
                    </div>
                    <section className="rounded-xl border border-border bg-white p-5 sm:p-6">
                      <h3 className="text-xl font-extrabold text-primary-900">Reward balances</h3>
                      {referral.balances && Object.keys(referral.balances).length ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{Object.entries(referral.balances).map(([currency, amount]) => <div key={currency} className="rounded-xl bg-primary-50 p-4"><p className="text-sm font-semibold text-primary-800">{currency} balance</p><p className="mt-1 text-2xl font-extrabold text-primary-900">{Number(amount).toFixed(2)}</p></div>)}</div> : <p className="mt-3 text-sm leading-6 text-muted">No monetary rewards have been recorded yet.</p>}
                      {referral.programme?.is_active && <p className="mt-4 text-sm leading-6 text-muted">Current programme: {referral.programme.referral_reward_amount} {referral.programme.referral_reward_currency} for an eligible premium referral. Withdrawal eligibility begins at {referral.programme.withdrawal_eligibility_referrals} successful premium referrals. Subscription commission unlocks at {referral.programme.commission_unlock_referrals} referrals.</p>}
                    </section>
                    <section className="rounded-xl border border-border bg-white p-5 sm:p-6">
                      <h3 className="text-xl font-extrabold text-primary-900">Reward history</h3>
                      {Array.isArray(referral.rewards) && referral.rewards.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead><tr className="border-b border-border text-xs uppercase tracking-wide text-muted"><th className="px-3 py-3">Date</th><th className="px-3 py-3">Reward</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Amount</th></tr></thead><tbody>{referral.rewards.map(item => <tr key={item.id} className="border-b border-slate-100 last:border-0"><td className="px-3 py-3">{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</td><td className="px-3 py-3">{String(item.reward_type || '').replace(/_/g, ' ')}</td><td className="px-3 py-3">{String(item.status || '').replace(/_/g, ' ')}</td><td className="px-3 py-3 text-right font-bold">{Number(item.amount).toFixed(2)} {item.currency}</td></tr>)}</tbody></table></div> : <p className="mt-3 text-sm text-muted">No monetary rewards have been earned yet.</p>}
                    </section>
                    <section className="rounded-xl border border-border bg-white p-5 sm:p-6">
                      <h3 className="text-xl font-extrabold text-primary-900">Payout requests</h3>
                      {Array.isArray(referral.payouts) && referral.payouts.length ? <div className="mt-4 space-y-3">{referral.payouts.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-4"><div><p className="font-bold text-primary-900">{Number(item.amount).toFixed(2)} {item.currency}</p><p className="text-xs text-muted">{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'} · {item.payout_method || 'Payout method not set'}</p></div><span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-bold capitalize text-primary-800">{String(item.status || '').replace(/_/g, ' ')}</span></div>)}</div> : <p className="mt-3 text-sm text-muted">No payout requests yet.</p>}
                    </section>
                    <section className="rounded-xl border border-border bg-white p-5 sm:p-6">
                      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-xl font-extrabold text-primary-900">Referral activity</h3><span className="text-sm text-muted">{Array.isArray(referral.referrals) ? referral.referrals.length : 0} records</span></div>
                      {Array.isArray(referral.referrals) && referral.referrals.length ? (
                        <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[540px] text-left text-sm"><thead><tr className="border-b border-border text-xs uppercase tracking-wide text-muted"><th className="px-3 py-3">Date</th><th className="px-3 py-3">Referral</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">XP</th></tr></thead><tbody>{referral.referrals.map((item) => <tr key={item.id} className="border-b border-slate-100 last:border-0"><td className="px-3 py-4 text-slate-700">{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</td><td className="px-3 py-4 font-semibold text-primary-900">Invited learner</td><td className="px-3 py-4"><span className="inline-flex rounded-full bg-primary-50 px-3 py-1 text-xs font-bold text-primary-800">{String(item.status || 'pending').replace(/[_-]/g, ' ')}</span></td><td className="px-3 py-4 text-right font-bold text-primary-800">{Number(item.xp_awarded) || 0}</td></tr>)}</tbody></table></div>
                      ) : <p className="mt-5 text-sm leading-6 text-muted">No referral activity has been recorded yet. Share your code to invite your first learner.</p>}
                    </section>
                  </>
                )}
                <div className="flex flex-wrap gap-3"><Link to="/referrals/how-it-works" className="ab-btn-primary">How referrals work</Link><Link to="/referrals/activity" className="ab-btn-primary">Referral programme details</Link></div>
              </div>
            )}

            {activeSection === 'parent' && (
              <form onSubmit={handleSaveGuardian}>
                <Card variant="inset" className={UI.profile.card}>
                  <h3 className={UI.profile.detailTitle}>
                    <AliverProfileGlyph name="user-group" className="text-secondary-700" />
                    {t('profile.parentGuardianInformation')}
                  </h3>
                  <p className={UI.profile.detailDescription}>
                    Add a parent or guardian's contact details for emergencies and, where needed, consent verification.
                  </p>

                  <Input label={t('profile.guardianName')} value={guardianName} onChange={(e) => setGuardianName(e.target.value)} required disabled={savingGuardian} />
                  <Input
                    label={t('profile.guardianEmail')}
                    type="email"
                    value={guardianEmail}
                    onChange={(e) => setGuardianEmail(e.target.value)}
                    required
                    disabled={savingGuardian}
                  />

                  <div className={UI.profile.formGroup}>
                    <label className="text-sm font-semibold text-primary-900">{t('profile.relationship')}</label>
                    <select
                      className={`${UI.selectBase} border-border`}
                          value={guardianRelationship}
                      onChange={(e) => setGuardianRelationship(e.target.value)}
                    >
                      <option value="Parent">{t('profile.parent')}</option>
                      <option value="Guardian">{t('profile.guardian')}</option>
                      <option value="Other">{t('profile.other')}</option>
                    </select>
                  </div>

                  <Button type="submit" loading={savingGuardian} status={saveStatus.guardian} loadingContext="brand" variant="outline" icon="circle">
                    {t('profile.saveGuardianInfo')}
                  </Button>
                </Card>
              </form>
            )}

            {activeSection === 'billing' && (
              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.detailTitle}>
                  <AliverProfileGlyph name="credit-card" className="text-emerald-700" />
                  {t('profile.billingPayments')}
                </h3>
                <p className={UI.profile.detailDescription}>
                  Choose a plan and pay with USDT on the TRON network (TRC20). Premium access activates automatically after the payment provider confirms your payment. Plans do not renew automatically.
                </p>
                {billingPaymentMessage && (
                  <p role="status" className="mb-4 text-sm leading-6 text-muted">
                    {billingPaymentMessage}
                  </p>
                )}
                {sectionLoading ? (
                  <Spinner context="data" size="sm" />
                ) : (
                  <>
                    <p className="text-sm leading-6 text-muted">
                      <strong className="text-primary-900">{t('profile.currentPlan')}:</strong> {billing?.current_plan?.name || 'Free'}{' '}
                      {billing?.subscription?.expires_at ? `— expires ${new Date(billing.subscription.expires_at).toLocaleDateString()}` : ''}
                    </p>

                    <div className={UI.profile.planList}>
                      <h4 className="text-base font-bold text-primary-900">{t('profile.availablePlans')}</h4>
                      {(billing?.available_plans || []).length === 0 && (
                        <p className={UI.profile.detailDescription}>No subscription plans have been published yet. Please check back soon.</p>
                      )}
                      {(billing?.available_plans || []).map((plan) => (
                        <div key={plan.id} className="flex flex-wrap items-center justify-between gap-4">
                          <div className={`${UI.profile.planOption} ${searchParams.get('plan_id') === String(plan.id) ? UI.profile.planOptionSelected : ''}`}>
                            <strong className="block font-bold text-primary-900">{plan.name}</strong>
                            <span className="text-sm leading-6 text-muted">
                              {plan.currency} {plan.price_amount} / {plan.duration_days} days · USDT TRC20
                            </span>
                          </div>
                          <Button
                            type="button"
                            className="w-full sm:w-auto"
                            variant="primary"
                            loading={creatingCryptoPlanId === plan.id}
                            disabled={Boolean(creatingCryptoPlanId) || Boolean(billing?.subscription && ['active', 'awaiting_verification', 'pending'].includes(billing.subscription.status))}
                            onClick={() => handleCryptoSubscription(plan)}
                          >
                            {creatingCryptoPlanId === plan.id ? 'Preparing checkout…' : 'Pay with USDT'}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </Card>
            )}

            {activeSection === 'certificates' && (
              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.detailTitle}>
                  <AliverProfileGlyph name="award" className="text-secondary-700" />
                  {t('profile.certificatesEarned')}
                </h3>
                <p className={UI.profile.detailDescription}>
                  {t('profile.certificatesDescription')}
                </p>

                {sectionLoading ? (
                  <Spinner context="data" size="sm" />
                ) : (
                  <div className={UI.profile.tableWrapper}>
                    <table className={`${UI.profile.dataTable} font-semibold text-primary-900`}>
                      <thead>
                        <tr className="text-primary-900">
                          <th>{t('profile.certificate')}</th>
                          <th>{t('profile.dateEarned')}</th>
                          <th>{t('profile.score')}</th>
                          <th>{t('profile.verify')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {certificates.map((certificate) => (
                          <tr key={certificate.id} className="text-primary-900">
                            <td>{certificate.title}</td>
                            <td>{new Date(certificate.issued_at).toLocaleDateString()}</td>
                            <td>{certificate.score != null ? `${certificate.score}%` : '—'}</td>
                            <td>
                              <code className="font-semibold text-primary-900">{certificate.verification_code}</code>
                            </td>
                          </tr>
                        ))}
                        {certificates.length === 0 && !sectionError && (
                          <tr>
                            <td colSpan={4} className="text-center text-sm text-muted">
                              {t('profile.noCertificates')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>                  </div>
                )}
              </Card>
            )}

            {activeSection === 'api' && (
              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.detailTitle}>
                  <AliverProfileGlyph name="terminal" className="text-secondary-700" />
                  {t('profile.apiAccess')}
                </h3>
                <p className={UI.profile.detailDescription}>
                  {t('profile.apiDescription')}
                </p>

                {revealedKey && (
                  <div className={`${UI.profile.notificationRow} mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4`}>
                    <div>
                      <div className="text-sm font-semibold text-primary-900">
                        {t('profile.copyKeyWarning')}
                      </div>
                      <code className="mt-2 block break-all font-mono text-xs text-primary-900">
                        {revealedKey}
                      </code>
                    </div>
                  </div>
                )}

                <Button loading={creatingKey} loadingContext="brand" variant="outline" icon="plus" onClick={handleCreateApiKey} className="mt-3">
                  {t('profile.generateNewKey')}
                </Button>

                {sectionLoading ? (
                  <Spinner context="data" size="sm" />
                ) : (
                  apiKeys.map((key) => (
                    <div className={UI.profile.notificationRow} key={key.id}>
                      <div className={UI.profile.rowCopy}>
                        <div className="text-sm font-semibold text-primary-900">{key.name}</div>
                        <div className="text-xs text-muted">
                          <code className="text-muted">{key.key_prefix}…</code> · {key.is_active ? t('profile.active') : t('profile.revoked')}
                        </div>
                      </div>
                      {key.is_active && (
                        <Button variant="outline" size="sm" loading={revokingKeyId === key.id} onClick={() => handleRevokeApiKey(key.id)}>
                          Revoke
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </Card>
            )}

            {activeSection === 'webhooks' && (
              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.detailTitle}>
                  <AliverProfileGlyph name="webhook" className="text-secondary-700" />
                  {t('profile.webhooks')}
                </h3>
                <p className={UI.profile.detailDescription}>
                  {t('profile.webhooksDescription')}
                </p>

                <div className={UI.profile.webhookInputRow}>
                  <Input
                    value={newWebhookUrl}
                    onChange={(e) => setNewWebhookUrl(e.target.value)}
                    placeholder="https://example.com/webhook"
                    className={UI.profile.webhookInput}
                  />
                  <Button loading={creatingWebhook} loadingContext="brand" variant="outline" icon="plus" onClick={handleCreateWebhook}>
                    {t('profile.addWebhook')}
                  </Button>
                </div>
                <div className="mt-3 flex flex-wrap gap-3">
                  {['quiz.completed', 'api_key.created', 'api_key.revoked', 'webhook.test'].map((event) => (
                    <label key={event} className="inline-flex items-center gap-2 text-xs text-muted">
                      <input
                        type="checkbox"
                        checked={webhookEvents.includes(event)}
                        onChange={(e) => setWebhookEvents((prev) => e.target.checked ? [...new Set([...prev, event])] : prev.filter((item) => item !== event))}
                       className="h-4 w-4 shrink-0 accent-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700" />
                      {event}
                    </label>
                  ))}
                </div>
                {webhookSecret && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <strong className="text-primary-900">Save this webhook secret now. You won't be able to view it again here.</strong>
                    <code className="mt-2 block break-all font-mono text-xs text-amber-950">{webhookSecret}</code>
                  </div>
                )}

                {sectionLoading ? (
                  <Spinner context="data" size="sm" />
                ) : (
                  webhooks.map((webhook) => (
                    <div className={UI.profile.notificationRow} key={webhook.id}>
                      <div className={UI.profile.rowCopy}>
                        <div className="text-sm font-semibold text-primary-900">{webhook.url}</div>
                        <div className="text-xs text-muted">
                          {(webhook.events || []).join(', ')} · {webhook.is_active ? t('profile.active') : t('profile.disabled')}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" loading={updatingWebhookId === webhook.id} onClick={() => handleToggleWebhook(webhook)}>
                          {webhook.is_active ? 'Disable' : 'Enable'}
                        </Button>
                        {webhook.is_active && (
                          <Button variant="outline" size="sm" loading={testingWebhookId === webhook.id} onClick={() => handleTestWebhook(webhook.id)}>
                            Test
                          </Button>
                        )}
                        <Button variant="outline" size="sm" loading={deletingWebhookId === webhook.id} onClick={() => handleDeleteWebhook(webhook.id)}>
                          {t('profile.delete')}
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </Card>
            )}

            {activeSection === 'account' && (
              <Card variant="inset" className={UI.profile.card}>
                <h3 className={UI.profile.detailTitle}>
                  <AliverProfileGlyph name="shield" className="text-red-700" />
                  {t('profile.accountData')}
                </h3>
                <p className={UI.profile.detailDescription}>
                  {t('profile.accountDescription')}
                </p>

                <div className="mb-2 flex items-center gap-3">
                  <span
                    className={`${UI.profile.statusIndicatorDot} ${profileMeta?.is_active === false ? 'bg-red-600' : 'bg-emerald-600'}`}
                  />
                  <span className="text-sm leading-6 text-muted">
                    {profileMeta?.is_active === false ? t('profile.inactiveAccount') : t('profile.activeAccount')}
                  </span>
                </div>

                <hr className={UI.profile.divider}  />

                <p className="text-sm text-muted">
                  {t('profile.accountCreated', { date: profileMeta?.created_at ? new Date(profileMeta.created_at).toLocaleDateString() : '—' })}
                </p>

                <div className={UI.profile.flexWrap}>
                  <Button variant="outline" icon="download" loading={exportLoading} loadingContext="brand" loadingLabel={t('profile.preparing')} onClick={handleDataExport}>
                    {t('profile.exportAllData')}
                  </Button>
                  <div className={UI.profile.accountDeleteConfirm}>
                    <p>To permanently delete your account, slide to confirm. You can’t undo this action.</p>
                    <SlideToConfirmButton
                      label={t('profile.requestAccountDeletion')}
                      confirmLabel="Confirm account deletion"
                      variant="danger"
                      loading={deletionLoading}
                      onConfirm={handleAccountDeletion}
                    />
                  </div>
                </div>
              </Card>
            )}
          </div>
        </div>

        <div className="mb-2 mt-8 text-right text-sm italic text-muted">
          — Ali
        </div>
      </Container>
    </main>
  );
}