import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/authApi.js';
import { getToken, hasSavedToken, setToken, switchBack } from '../api/client.js';
import { onEnded } from '../lib/subscriptionStore.js';
import { loadStaffPart } from '../lib/siteStore.js';

// Staff see more switches (till, warehouses, FBR) than shoppers: load them before the admin screens draw.
const withStaffSettings = async (user) => {
  if (user && user.role !== 'customer') await loadStaffPart();
  return user;
};

// Staff (everyone but shoppers) are signed out after 30 minutes without touching the page.
export const IDLE_MS = 30 * 60 * 1000;
const ACTIVE_KEY = 'ml_active'; // the last time anything was touched, in any tab
const NOTICE_KEY = 'ml_signed_out'; // shown on the sign-in page: why they were signed out
export const takeSignedOutNotice = () => {
  const item = localStorage.getItem(NOTICE_KEY);
  localStorage.removeItem(NOTICE_KEY);
  return item;
};

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const inPreview = () =>
  window.self !== window.top && new URLSearchParams(location.search).has('preview');

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken() && !inPreview());
  const [impersonating, setImpersonating] = useState(null); // who is really behind this sign-in ("the owner", "Support: …"), or null

  useEffect(() => {
    if (!getToken() || inPreview()) return; // the Appearance preview shows the shop as a visitor sees it: no sign-in lookups
    authApi
      .me()
      .then((result) => {
        setImpersonating(result.impersonating || null);
        return withStaffSettings(result.user);
      })
      .then((item) => setUser(item))
      .catch((error) => {
        if (error.status === 401) setToken(null);
      }) // keep the sign-in through a temporary maintenance
      .finally(() => setLoading(false));
  }, []);

  // The subscription ended while someone was signed in as admin: sign them out; the login page explains why.
  useEffect(
    () =>
      onEnded(() => {
        setToken(null);
        setUser(null);
      }),
    [],
  );

  // The sign-in ended: the server refused the token (30 minutes unused), or nothing was touched for 30 minutes.
  const endSession = useCallback((reason) => {
    setToken(null);
    setUser((previousUser) => {
      if (previousUser && previousUser.role !== 'customer')
        localStorage.setItem(NOTICE_KEY, reason);
      return null;
    });
  }, []);
  useEffect(() => {
    const ended = () => endSession('expired');
    window.addEventListener('moonloom:session-ended', ended);
    return () => window.removeEventListener('moonloom:session-ended', ended);
  }, [endSession]);
  const staffIn = !!user && user.role !== 'customer';
  useEffect(() => {
    if (!staffIn) return undefined;
    const touch = () => {
      const now = Date.now();
      if (now - Number(localStorage.getItem(ACTIVE_KEY) || 0) > 5000)
        localStorage.setItem(ACTIVE_KEY, String(now)); // at most every 5 seconds
    };
    touch();
    const events = ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart', 'mousemove'];
    for (const event of events)
      window.addEventListener(event, touch, { passive: true, capture: true });
    const check = () => {
      if (Date.now() - Number(localStorage.getItem(ACTIVE_KEY) || 0) >= IDLE_MS) endSession('idle');
    };
    const timer = setInterval(check, 15000);
    document.addEventListener('visibilitychange', check);
    return () => {
      for (const event of events) window.removeEventListener(event, touch, { capture: true });
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [staffIn, endSession]);

  // Used by login, signup and "create account at checkout".
  const setSession = useCallback(async (token, nextUser) => {
    setToken(token);
    await withStaffSettings(nextUser);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (body) => {
      const res = await authApi.login(body);
      await setSession(res.token, res.user);
      return res.user;
    },
    [setSession],
  );

  const register = useCallback(
    async (body) => {
      const res = await authApi.register(body);
      await setSession(res.token, res.user);
      return res.user;
    },
    [setSession],
  );

  const logout = useCallback(() => {
    setImpersonating(null);
    return setSession(null, null);
  }, [setSession]);

  // "Return to my account": the owner's own sign-in comes back (or, for a sign-in from the Console, this one simply ends).
  const stopImpersonating = useCallback(() => {
    const own = hasSavedToken();
    if (!switchBack()) setToken(null);
    window.location.assign(own ? '/admin' : '/admin/login');
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      register,
      logout,
      setSession,
      impersonating,
      stopImpersonating,
    }),
    [user, loading, login, register, logout, setSession, impersonating, stopImpersonating],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
