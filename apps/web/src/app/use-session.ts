import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Session } from "@tracker/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  api,
  invalidateSessionRequests,
  renewSession,
  sessionRemaining,
  setExpectedWorkspace,
} from "../lib/api";
import { useOnline } from "../lib/use-day";

const pendingKey = "daymark:logout-pending";
const pendingWorkspaceKey = "daymark:logout-workspace";
const eventKey = "daymark:auth-event";
function pendingLogout() {
  return localStorage.getItem(pendingKey) === "1";
}
function notifyTabs() {
  localStorage.setItem(eventKey, crypto.randomUUID());
}

export function useSession() {
  const client = useQueryClient();
  const online = useOnline();
  const [notice, setNotice] = useState("");
  const [logoutPending, setLogoutPending] = useState(pendingLogout);
  const [authenticating, setAuthenticating] = useState(false);
  const previousOnline = useRef(online);
  const authGeneration = useRef(0);
  const activeAuth = useRef<AbortController | null>(null);
  const session = useQuery({
    queryKey: ["session"],
    queryFn: ({ signal }) => api.me(signal),
    enabled: !logoutPending,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    networkMode: "always",
  });
  setExpectedWorkspace(session.data?.workspace.id);

  const invalidateAuthAttempt = useCallback(() => {
    authGeneration.current++;
    activeAuth.current?.abort();
    activeAuth.current = null;
  }, []);

  const clearPrivateData = useCallback(async () => {
    await client.cancelQueries();
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== "session" });
  }, [client]);
  const lock = useCallback(() => {
    invalidateAuthAttempt();
    invalidateSessionRequests();
    void client.cancelQueries();
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== "session" });
    client.setQueryData(["session"], null);
    setExpectedWorkspace(undefined);
  }, [client, invalidateAuthAttempt]);
  const retry = useCallback(
    async (force = true) => {
      if (!navigator.onLine || pendingLogout() || activeAuth.current) return;
      const cached = client.getQueryData<Session | null>(["session"]);
      if (!cached) setAuthenticating(true);
      try {
        await client.fetchQuery({
          queryKey: ["session"],
          queryFn: async ({ signal }) => {
            const data = await api.me(signal);
            signal.throwIfAborted();
            if (cached?.workspace.id !== data?.workspace.id) {
              // Retire the old identity before publishing a different account.
              await client.cancelQueries({ predicate: (query) => query.queryKey[0] !== "session" });
              signal.throwIfAborted();
              client.removeQueries({ predicate: (query) => query.queryKey[0] !== "session" });
              setExpectedWorkspace(undefined);
            }
            return data;
          },
          staleTime: force || (cached && sessionRemaining(cached) <= 0) ? 0 : 30000,
        });
      } catch {
        /* The session query exposes the connection error and its retry control. */
      } finally {
        setAuthenticating(false);
      }
    },
    [client],
  );
  const rediscover = useCallback(() => {
    lock();
    void retry();
  }, [lock, retry]);
  const authenticate = async (
    mode: "login" | "register",
    input: { email: string; password: string },
  ) => {
    if (activeAuth.current || pendingLogout())
      throw new Error("Finish the current sign-in or sign-out first.");
    const controller = new AbortController();
    activeAuth.current = controller;
    const generation = ++authGeneration.current;
    try {
      const data = await api.authenticate(mode, input, controller.signal);
      if (controller.signal.aborted || generation !== authGeneration.current || pendingLogout())
        return;
      await clearPrivateData();
      if (controller.signal.aborted || generation !== authGeneration.current || pendingLogout())
        return;
      client.setQueryData<Session>(["session"], data);
      setExpectedWorkspace(data.workspace.id);
      setNotice("");
      notifyTabs();
    } finally {
      if (activeAuth.current === controller) activeAuth.current = null;
    }
  };
  const logout = async () => {
    const workspace =
      session.data?.workspace.id ?? localStorage.getItem(pendingWorkspaceKey) ?? undefined;
    if (workspace) localStorage.setItem(pendingWorkspaceKey, workspace);
    localStorage.setItem(pendingKey, "1");
    setLogoutPending(true);
    lock();
    notifyTabs();
    try {
      await api.logout(workspace);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        localStorage.removeItem(pendingKey);
        localStorage.removeItem(pendingWorkspaceKey);
        setLogoutPending(false);
        setNotice(
          "Your account changed in another tab. Sign out again to sign out the current account.",
        );
        lock();
        notifyTabs();
        await retry();
        return;
      }
      if (!(error instanceof ApiError && error.status === 401)) {
        setNotice(
          "Server logout couldn't be confirmed. Your workspace is locked; reconnect and retry sign out.",
        );
        return;
      }
    }
    localStorage.removeItem(pendingKey);
    localStorage.removeItem(pendingWorkspaceKey);
    setLogoutPending(false);
    setNotice("");
    lock();
    notifyTabs();
  };
  useEffect(() => {
    const expired = () => {
      lock();
      setNotice("Your session expired. Please sign in again.");
    };
    const refreshed = (event: Event) => {
      if (pendingLogout()) return;
      const data = (event as CustomEvent<Session>).detail;
      client.setQueryData<Session>(["session"], data);
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== pendingKey && event.key !== eventKey) return;
      const pending = pendingLogout();
      setLogoutPending(pending);
      if (pending) lock();
      else rediscover();
    };
    const focused = () => void retry(false);
    const visible = () => {
      if (document.visibilityState === "visible") void retry(false);
    };
    window.addEventListener("tracker:unauthenticated", expired);
    window.addEventListener("tracker:session-changed", rediscover);
    window.addEventListener("tracker:session-refreshed", refreshed);
    window.addEventListener("storage", storage);
    window.addEventListener("focus", focused);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("tracker:unauthenticated", expired);
      window.removeEventListener("tracker:session-changed", rediscover);
      window.removeEventListener("tracker:session-refreshed", refreshed);
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", focused);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [lock, rediscover, retry, client]);
  useEffect(() => {
    if (online && !previousOnline.current) void retry();
    previousOnline.current = online;
  }, [online, retry]);
  useEffect(() => {
    if (!session.data) return;
    const current = session.data;
    let renewing = false;
    const check = async () => {
      if (sessionRemaining(current) > 0 || renewing || pendingLogout()) return;
      if (!navigator.onLine) {
        lock();
        setNotice("Your session expired while offline. Reconnect to unlock your workspace.");
        return;
      }
      renewing = true;
      try {
        await renewSession();
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (error instanceof ApiError && error.status === 409) return;
        lock();
        setNotice("Your session could not be renewed. Reconnect or sign in again.");
      }
    };
    const timer = window.setTimeout(check, Math.max(0, sessionRemaining(current)));
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [session.data, lock]);
  return {
    session,
    online,
    notice,
    setNotice,
    logoutPending,
    authenticating,
    logout,
    authenticate,
    retry,
  };
}
