import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';

import {
  dismissNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../api/client';

import { useAuth } from './AuthContext';

const NotificationContext = createContext(null);
const POLL_INTERVAL = 60000;
const PAGE_SIZE = 50;

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const userId = user && user.id ? user.id : null;
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestVersion = useRef(0);

  const refreshNotifications = useCallback(async () => {
    if (!userId) {
      requestVersion.current += 1;
      setNotifications([]);
      setUnreadCount(0);
      setError(null);
      setHasMore(false);
      setLoading(false);
      return;
    }

    const version = ++requestVersion.current;
    setLoading(true);
    setError(null);

    try {
      const result = await getNotifications({ limit: PAGE_SIZE });
      if (version !== requestVersion.current) return;
      if (!result || !Array.isArray(result.notifications)) {
        throw new Error('The notification service returned an invalid response.');
      }
      let visibleNotifications = result.notifications;
      let visibleTotal = Number(result.total) || 0;
      let nextUnreadCount = Math.max(0, Number(result.unread_count) || 0);
      setUnreadCount(nextUnreadCount);

      if (visibleNotifications.length === 0 && nextUnreadCount > 0) {
        const unreadResult = await getNotifications({ limit: PAGE_SIZE, unreadOnly: true });
        if (version !== requestVersion.current) return;
        if (!unreadResult || !Array.isArray(unreadResult.notifications)) {
          throw new Error('Unread notifications were counted but could not be loaded.');
        }
        visibleNotifications = unreadResult.notifications;
        visibleTotal = Number(unreadResult.total) || visibleNotifications.length;
        nextUnreadCount = Math.max(
          nextUnreadCount,
          Number(unreadResult.unread_count) || 0,
          visibleNotifications.filter((item) => !item.is_read).length
        );

        if (visibleNotifications.length === 0) {
          throw new Error('Aliver found unread updates, but could not retrieve their details. Please refresh to try again.');
        }
      }

      setNotifications(visibleNotifications);
      setUnreadCount(nextUnreadCount);
      setHasMore(visibleNotifications.length < visibleTotal);
    } catch (requestError) {
      if (version !== requestVersion.current) return;
      setError(requestError && requestError.message ? requestError.message : 'Notifications could not be loaded.');
      console.error('[Notifications] refresh failed:', requestError);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    requestVersion.current += 1;
    setNotifications([]);
    setUnreadCount(0);
    setError(null);
    setHasMore(false);
    setLoadingMore(false);

    if (!userId) {
      setLoading(false);
      return undefined;
    }

    let pollTimer = null;
    let disposed = false;
    const stopPolling = () => {
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };
    const startPolling = () => {
      if (pollTimer !== null || document.visibilityState !== 'visible') return;
      pollTimer = setInterval(() => {
        if (!disposed) refreshNotifications();
      }, POLL_INTERVAL);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshNotifications();
        startPolling();
      } else {
        stopPolling();
      }
    };

    refreshNotifications();
    startPolling();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      disposed = true;
      requestVersion.current += 1;
      stopPolling();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [userId, refreshNotifications]);

  const loadMore = useCallback(async () => {
    if (!userId || !hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await getNotifications({ limit: PAGE_SIZE, offset: notifications.length });
      if (!result || !Array.isArray(result.notifications)) throw new Error('The notification service returned an invalid response.');
      setNotifications((current) => {
        const known = new Set(current.map((item) => item.id));
        return current.concat(result.notifications.filter((item) => !known.has(item.id)));
      });
      setHasMore(notifications.length + result.notifications.length < (Number(result.total) || 0));
    } catch (requestError) {
      setError(requestError && requestError.message ? requestError.message : 'Older notifications could not be loaded.');
      console.error('[Notifications] pagination failed:', requestError);
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, notifications.length, userId]);

  const markRead = useCallback(async (id) => {
    if (!id || !userId) return;
    const previous = notifications.find((item) => item.id === id);
    if (!previous || previous.is_read) return;
    setNotifications((current) => current.map((item) =>
      item.id === id ? { ...item, is_read: true, read_at: new Date().toISOString() } : item
    ));
    setUnreadCount((count) => Math.max(0, count - 1));
    try {
      await markNotificationRead(id);
    } catch (requestError) {
      console.error('[Notifications] mark read failed:', requestError);
      await refreshNotifications();
      throw requestError;
    }
  }, [notifications, refreshNotifications, userId]);

  const markAllRead = useCallback(async () => {
    if (!userId || unreadCount === 0) return;
    const previous = notifications;
    setNotifications((current) => current.map((item) => ({
      ...item,
      is_read: true,
      read_at: item.read_at || new Date().toISOString()
    })));
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
    } catch (requestError) {
      setNotifications(previous);
      await refreshNotifications();
      throw requestError;
    }
  }, [notifications, refreshNotifications, unreadCount, userId]);

  const dismiss = useCallback(async (id) => {
    if (!id || !userId) return;
    const previous = notifications;
    const dismissed = previous.find((item) => item.id === id);
    if (!dismissed) return;
    setNotifications((current) => current.filter((item) => item.id !== id));
    if (!dismissed.is_read) setUnreadCount((count) => Math.max(0, count - 1));
    try {
      await dismissNotification(id);
    } catch (requestError) {
      setNotifications(previous);
      await refreshNotifications();
      throw requestError;
    }
  }, [notifications, refreshNotifications, userId]);

  const value = useMemo(() => ({
    notifications,
    unreadCount,
    loading,
    error,
    hasMore,
    loadingMore,
    loadMore,
    refreshNotifications,
    markRead,
    markAllRead,
    dismiss
  }), [notifications, unreadCount, loading, error, hasMore, loadingMore, loadMore, refreshNotifications, markRead, markAllRead, dismiss]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used within NotificationProvider');
  return context;
}
