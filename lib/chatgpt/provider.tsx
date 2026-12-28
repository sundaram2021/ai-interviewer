'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Choice, Selection } from './model';
import {
  type Grant,
  loadModels,
  loginDevice,
  type Challenge,
  request,
  SessionError,
} from './browser';

import {
  forgetGrant,
  remember,
  renew,
  sameLogin,
  savedGrant,
  storageKey,
} from './remember';

function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Could not connect to ChatGPT.';
}

function usePlanSession() {
  const current = useRef<Grant | null>(null);
  const pendingLogin = useRef<AbortController | null>(null);
  const renewing = useRef<Promise<void> | null>(null);
  const [account, setAccount] = useState('');
  const [challenge, show] = useState<Challenge | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [model, updateModel] = useState('');
  const selected = useRef('');
  const setModel = useCallback((value: string) => {
    selected.current = value;
    updateModel(value);
  }, []);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const [generation, reset] = useState(0);

  const [end, setEnd] = useState(0);
  const clear = useCallback(() => {
    const session = current.current;
    current.current = null;
    renewing.current = null;
    if (session) forgetGrant(session);
    setChoices([]);
    setModel('');
    setAccount('');
    setEnd(0);
    setError('');
    latest.current = 0;
    reset((id) => id + 1);
  }, [setModel]);

  const getTicket = useCallback(async () => {
    const session = current.current;
    if (!session) throw new Error('Sign in with ChatGPT first.');
    if (session.expires - Date.now() < 60_000) {
      renewing.current ??= renew(
        session,
        () => current.current === session
      ).finally(() => {
        if (current.current === session) renewing.current = null;
      });
      try {
        await renewing.current;
      } catch (err) {
        if (
          current.current === session &&
          err instanceof SessionError &&
          err.status === 401
        )
          clear();
        throw err;
      }
    }
    if (current.current !== session) throw new Error('Session ended.');
    return session.ticket;
  }, [clear]);

  const refresh = useCallback(async () => {
    const session = current.current;
    if (!session) return;
    try {
      const previous = await getTicket();
      const { models, ticket, account, end } = await loadModels(previous);
      if (session !== current.current || session.ticket !== previous) return;
      session.ticket = ticket;
      session.end = end;
      setAccount(account);
      setEnd(end);
      const stored = savedGrant();
      if (stored && stored.ticket === previous) remember(session);
      setChoices(models);
      if (!latest.current) setModel(models[0]?.slug || '');
      else if (!models.some((item) => item.slug === selected.current))
        setModel('');
      latest.current = models.length ? Date.now() : 0;
      setError(
        models.length
          ? ''
          : 'No models are available on this plan. Check your ChatGPT settings.'
      );
    } catch (err) {
      if (session !== current.current) return;
      if (err instanceof SessionError && err.status === 401) {
        clear();
        return;
      }
      if (err instanceof SessionError && err.status === 403) {
        setModel('');
        setChoices([]);
      }
      setError(message(err));
    }
  }, [getTicket, setModel, clear]);

  useEffect(() => {
    let disposed = false;
    const restore = async () => {
      const saved = savedGrant();
      if (saved && !current.current) {
        current.current = saved;
        await refresh();
      }
      if (!disposed) setBusy(false);
    };
    // Do not start two model requests during the development effect replay.
    const timer = window.setTimeout(() => void restore(), 0);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!end) return;
    const timeout = window.setTimeout(clear, Math.max(0, end - Date.now()));
    const sync = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return;
      const session = current.current;
      if (!session) return;
      const saved = savedGrant();
      if (!saved || !sameLogin(saved, session)) {
        clear();
        return;
      }
      if (saved.expires > session.expires) Object.assign(session, saved);
    };
    window.addEventListener('storage', sync);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('storage', sync);
    };
  }, [end, clear]);

  const signIn = async () => {
    if (pendingLogin.current) return;
    const controller = new AbortController();
    pendingLogin.current = controller;
    setBusy(true);
    setError('');
    try {
      const session = await loginDevice(controller.signal, show);
      if (controller.signal.aborted) return;
      latest.current = 0;
      current.current = session;
      remember(session);
      setEnd(session.end);
      setAccount(session.account);
      await refresh();
    } catch (err) {
      if (!controller.signal.aborted) setError(message(err));
    } finally {
      show(null);
      pendingLogin.current = null;
      setBusy(false);
    }
  };

  useEffect(() => {
    const stop = () => pendingLogin.current?.abort();
    window.addEventListener('pagehide', stop);
    return () => {
      stop();
      window.removeEventListener('pagehide', stop);
    };
  }, []);

  const signOut = async () => {
    if (
      !window.confirm('Sign out on this browser and clear any open interviews?')
    )
      return;
    const session = current.current;
    clear();
    if (!session) return;
    setBusy(true);
    const result = await request<{ cleared: boolean }>('logout', {
      ticket: session.ticket,
    }).catch(() => null);
    if (!result?.cleared)
      setError('Local sign-in cleared. The server could not confirm sign-out.');
    setBusy(false);
  };

  useEffect(() => {
    if (!account) return;
    const update = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - latest.current > 60_000
      )
        void refresh();
    };
    const interval = window.setInterval(update, 5 * 60_000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [account, refresh]);

  const select = useCallback(async (): Promise<Selection> => {
    const model = selected.current;
    if (!model) throw new Error('Choose a ChatGPT model first.');
    return { ticket: await getTicket(), model };
  }, [getTicket]);

  const cancel = () => pendingLogin.current?.abort();
  return {
    account,
    challenge,
    cancel,
    choices,
    model,
    setModel,
    busy,
    error,
    signIn,
    signOut,
    select,
    getTicket,
    refresh,
    generation,
  };
}

const PlanContext = createContext<ReturnType<typeof usePlanSession> | null>(
  null
);

export function PlanProvider({ children }: { children: ReactNode }) {
  const plan = usePlanSession();
  return (
    <PlanContext.Provider key={plan.generation} value={plan}>
      {children}
    </PlanContext.Provider>
  );
}

export function usePlan() {
  const value = useContext(PlanContext);
  if (!value) throw new Error('PlanProvider is missing.');
  return value;
}

export function useLossWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) {
        window.removeEventListener('beforeunload', warn);
        window.location.reload();
      }
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('pageshow', restored);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('pageshow', restored);
    };
  }, [active]);
}
