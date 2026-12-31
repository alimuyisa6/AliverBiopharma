import Icon from '../components/Icon/Icon';
 /* contexts/AuthContext.jsx */

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef
} from 'react';

import {
  Link,
  Navigate,
  useLocation,
  useNavigate
} from 'react-router-dom';

import {
  signin,
  signinWithPasskey,
  signout,
  updateDeviceMetadata
} from '../api/client';

import { getUser } from '../api/cachedClient';

import PageSkeleton from '../components/Loading/PageSkeleton';

export const AuthContext = createContext(null);

const REFRESH_INTERVAL = 12 * 60 * 1000;
const INACTIVITY_TIMEOUT = 30 * 60 * 1000;

async function collectSessionDeviceMetadata() {
  if (typeof navigator === 'undefined') return null;
  const userAgentData = navigator.userAgentData;
  const userAgent = navigator.userAgent || '';
  const isAndroid = /Android/i.test(userAgent) || userAgentData?.platform === 'Android';
  const metadata = {
    platform: userAgentData?.platform || (
      isAndroid ? 'Android'
        : /iPhone|iPad|iPod/i.test(userAgent) ? 'iOS'
        : /Windows/i.test(userAgent) ? 'Windows'
        : /Mac OS/i.test(userAgent) ? 'macOS'
        : /Linux/i.test(userAgent) ? 'Linux'
        : null
    )
  };

  if (userAgentData?.getHighEntropyValues) {
    try {
      const high = await userAgentData.getHighEntropyValues([
        'model',
        'platform',
        'platformVersion',
        'fullVersionList'
      ]);
      metadata.platform = high.platform || metadata.platform;
      metadata.model = high.model || null;
      if (metadata.platform === 'Android' && /^\d+(?:\.\d+){0,3}$/.test(high.platformVersion || '')) {
        metadata.platformVersion = high.platformVersion;
      }
      const browser = Array.isArray(high.fullVersionList)
        ? high.fullVersionList.find((item) => !/Chromium|Not.?A.?Brand/i.test(item.brand)) || high.fullVersionList[0]
        : null;
      metadata.browser = browser?.brand || null;
      metadata.browserVersion = browser?.version || null;
    } catch {}
  }

  return Object.values(metadata).some(Boolean) ? metadata : null;
}

const DEFAULT_PROFILE = {
  role: 'student',
  account_pathway: 'learn',
  learning_setup_required: true,
  track: null,
  class_name: null,
  onboarding_completed: false,
  learning_setup_completed: false,
  is_approved_teacher: false,
  approved_track: null
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshRef = useRef(null);
  const inactivityRef = useRef(null);
  const activityThrottleRef = useRef(null);
  const lastActivityRef = useRef(Date.now());

  const navigate = useNavigate();

  /*
   * Check the current authenticated session and
   * retrieve the current user profile.
   */
  const checkAuth = useCallback(async () => {
    try {
      const data = await getUser();

      if (data?.user) {
        setUser({
          ...data.user,
          profile:
            data.user.profile || DEFAULT_PROFILE
        });

        lastActivityRef.current = Date.now();
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  /*
   * Check authentication when the application starts.
   */
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;

    const syncDeviceMetadata = async () => {
      try {
        const metadata = await collectSessionDeviceMetadata();
        if (active && metadata) await updateDeviceMetadata(metadata);
      } catch {}
    };

    syncDeviceMetadata();
    return () => {
      active = false;
    };
  }, [user?.id]);

  /*
   * Keep the authenticated session refreshed while
   * the user is active.
   */
  useEffect(() => {
    if (!user) {
      clearInterval(refreshRef.current);
      clearTimeout(inactivityRef.current);
      clearTimeout(activityThrottleRef.current);
      refreshRef.current = null;
      inactivityRef.current = null;
      activityThrottleRef.current = null;
      return;
    }

    const resetTimer = () => {
      lastActivityRef.current = Date.now();

      clearTimeout(inactivityRef.current);

      inactivityRef.current = setTimeout(() => {
        signout().catch(() => {});
        setUser(null);

        /*
         * When the session expires because of inactivity,
         * return the user to the public Home page.
         */
        navigate('/', { replace: true });
      }, INACTIVITY_TIMEOUT);
    };

    const startRefresh = () => {
      if (refreshRef.current !== null || document.visibilityState !== 'visible') {
        return;
      }

      refreshRef.current = setInterval(() => {
        if (
          Date.now() - lastActivityRef.current <
          INACTIVITY_TIMEOUT
        ) {
          checkAuth();
        }
      }, REFRESH_INTERVAL);
    };

    const stopRefresh = () => {
      if (refreshRef.current === null) return;
      clearInterval(refreshRef.current);
      refreshRef.current = null;
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkAuth();
        startRefresh();
      } else {
        stopRefresh();
      }
    };

    /*
     * Mouse movement can fire dozens of times per second.
     * Throttle activity bookkeeping so it cannot repeatedly
     * clear/recreate the inactivity timer during pointer movement.
     */
    const handleActivity = () => {
      if (activityThrottleRef.current) return;

      activityThrottleRef.current = setTimeout(() => {
        activityThrottleRef.current = null;
        resetTimer();
      }, 1000);
    };

    const activityEvents = [
      'mousedown',
      'keydown',
      'touchstart',
      'mousemove'
    ];

    activityEvents.forEach((event) => {
      window.addEventListener(
        event,
        handleActivity,
        { passive: true }
      );
    });

    resetTimer();

    if (document.visibilityState === 'visible') {
      startRefresh();
    }

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      stopRefresh();
      clearTimeout(inactivityRef.current);
      clearTimeout(activityThrottleRef.current);
      inactivityRef.current = null;
      activityThrottleRef.current = null;

      activityEvents.forEach((event) => {
        window.removeEventListener(
          event,
          handleActivity
        );
      });

      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user, checkAuth, navigate]);
  /*
   * Sign in.
   *
   * Successful authentication now lands on the
   * public Home page rather than Dashboard.
   *
   * MFA/passkey-required responses are returned first
   * so that the login page can complete those flows
   * before any navigation takes place.
   */
  const login = useCallback(
    async (
      email,
      password,
      turnstileToken,
      mfaCode,
      deviceApprovalCode
    ) => {
      const result = await signin(
        email,
        password,
        turnstileToken,
        mfaCode,
        deviceApprovalCode
      );

      /*
       * Do not redirect when another authentication
       * step is still required.
       */
      if (
        result?.mfa_required ||
        result?.passkey_required ||
        result?.device_approval_required
      ) {
        return result;
      }

      /*
       * Load the authenticated user before navigating.
       */
      await checkAuth();

      /*
       * Default authenticated landing page:
       * Home, not Dashboard.
       */
      navigate('/', { replace: true });

      return result;
    },
    [checkAuth, navigate]
  );

  /*
   * Sign in with a real WebAuthn passkey. The browser first receives
   * a short-lived Supabase access token from the passkey ceremony.
   * The server then verifies that token and creates the same
   * AliverBiopharm session used by password login.
   */
  const loginWithPasskey = useCallback(
    async (existingAccessToken = null, mfaCode = null, captchaToken = null, deviceApprovalCode = null) => {
      let accessToken = existingAccessToken;

      if (!accessToken) {
        const { signInWithPasskey: runPasskey } = await import('../lib/passkeyClient');
        const { data, error } = await runPasskey(captchaToken);

        if (error) throw error;

        accessToken = data?.session?.access_token;

        if (!accessToken) {
          throw new Error('Passkey authentication did not return a valid session.');
        }
      }

      const result = await signinWithPasskey(
        accessToken,
        mfaCode,
        deviceApprovalCode
      );

      if (result?.mfa_required || result?.device_approval_required) {
        return {
          ...result,
          passkey_access_token: accessToken
        };
      }

      await checkAuth();
      navigate('/', { replace: true });

      return result;
    },
    [checkAuth, navigate]
  );

  /*
   * Sign out and return to the public Home page.
   */
  const logout = useCallback(async () => {
    clearInterval(refreshRef.current);
    clearTimeout(inactivityRef.current);

    try {
      await signout();
    } catch {}

    setUser(null);

    navigate('/', { replace: true });
  }, [navigate]);

  /*
   * Manually refresh the current authentication state.
   */
  const refresh = useCallback(
    () => checkAuth(),
    [checkAuth]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: !!user,
        login,
        loginWithPasskey,
        logout,
        refresh
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);

  if (!ctx) {
    throw new Error(
      'useAuth must be used within AuthProvider'
    );
  }

  return ctx;
}

/*
 * Protect authenticated routes.
 */
export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageSkeleton variant="compact" />;
  }

  if (!user) {
    const returnTo = {
      pathname: location.pathname,
      search: location.search,
      hash: location.hash
    };

    return (
      <main className="mx-auto flex min-h-[55vh] w-full max-w-7xl items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
        <section className="w-full max-w-2xl rounded-3xl border border-primary-100 bg-white p-7 text-center shadow-sm sm:p-10" aria-labelledby="guest-access-heading">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50 text-primary-800">
            <Icon name="lock" size="xl" />
          </div>
          <h1 id="guest-access-heading" className="mt-6 text-2xl font-bold leading-tight text-primary-900 sm:text-3xl">Continue to your learning resources</h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-muted sm:text-base">
            The resource you selected is part of AliverBiopharm’s learning area. Sign in or create an account to open it and continue with your study pathway. Some materials may also require an eligible subscription.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/login"
              state={{ from: returnTo }}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-primary-300 bg-white px-6 py-3 text-sm font-bold text-primary-800 no-underline transition hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              Sign in
            </Link>
            <Link
              to="/onboarding"
              state={{ from: returnTo }}
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary-700 px-6 py-3 text-sm font-bold text-white no-underline transition hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              Create an account
            </Link>
          </div>
          <p className="mt-7 text-sm leading-6 text-muted">
            Want to explore first? <Link to="/resources" className="font-semibold text-primary-800 underline decoration-primary-300 underline-offset-4 hover:text-primary-900">Browse the public resource catalogue</Link>.
          </p>
        </section>
      </main>
    );
  }

  if (location.pathname === '/learning/setup' && !new URLSearchParams(location.search).has('level_id') && user.profile?.role === 'student' && user.profile?.account_pathway === 'learn' && user.profile?.learning_setup_required === false) {
    return <Navigate to="/dashboard" replace />;
  }

  if (location.pathname !== '/learning/setup' && user.profile?.role === 'student' && user.profile?.account_pathway === 'learn' && user.profile?.learning_setup_required === true) {
    return <Navigate to="/learning/setup" replace state={{ from: location }} />;
  }

  return children;
}
