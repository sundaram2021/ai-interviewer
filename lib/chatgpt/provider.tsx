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
  type Account,
  type Grant,
  loadModels,
  loginDevice,
  type Challenge,
  request,
  SessionError,
} from './browser';

function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Could not connect to ChatGPT.';
}

function usePlanSession() {
  const current = useRef<Account | null>(null);
  const pendingLogin = useRef<AbortController | null>(null);
  const renewing = useRef<Promise<Grant> | null>(null);
  const [account, setAccount] = useState('');
  const [challenge, show] = useState<Challenge | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [model, updateModel] = useState('');
  const selected = useRef('');
  const setModel = useCallback((value: string) => {
    selected.current = value;
    updateModel(value);
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const [generation, reset] = useState(0);

  const getTicket = useCallback(async () => {
    const session = current.current;
    if (!session) throw new Error('Sign in with ChatGPT first.');
    if (session.expires - Date.now() < 60_000) {
      renewing.current ??= request<Grant>('renew', {
        ticket: session.ticket,
      }).finally(() => {
        renewing.current = null;
      });
      const grant = await renewing.current;
      if (current.current !== session) throw new Error('Session ended.');
      Object.assign(session, grant);
    }
    return session.ticket;
  }, []);

  const refresh = useCallback(async () => {
    const session = current.current;
    if (!session) return;
    try {
      const previous = await getTicket();
      const { models, ticket } = await loadModels(previous);
      if (session !== current.current || session.ticket !== previous) return;
      session.ticket = ticket;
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
      if (err instanceof SessionError && [401, 403].includes(err.status)) {
        setModel('');
        setChoices([]);
      }
      setError(message(err));
    }
  }, [getTicket, setModel]);

  useLossWarning(Boolean(account));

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
    if (!window.confirm('Sign out and clear all work in this tab?')) return;
    const session = current.current;
    current.current = null;
    setChoices([]);
    setModel('');
    setAccount('');
    setError('');
    reset((id) => id + 1);
    if (!session) return;
    setBusy(true);
    const result = await request<{ cleared: boolean }>('logout', {
      ticket: session.ticket,
    }).catch(() => null);
    if (!result?.cleared)
      setError(
        'Session cleared in this tab. The server could not confirm sign-out.'
      );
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
    const leave = () => {
      const ticket = current.current?.ticket;
      current.current = null;
      if (ticket) void request('logout', { ticket }, true).catch(() => {});
    };
    window.addEventListener('focus', update);
    window.addEventListener('pagehide', leave);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', update);
      window.removeEventListener('pagehide', leave);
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
