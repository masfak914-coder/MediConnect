import { useCallback, useEffect, useState } from 'react';

import { describeFirestoreReadError, firestoreReadError, logFirestoreReadError, type FirestoreListener } from '@/services/firestoreRead';

const serverWaitMs = 10_000;

type State<T> = { value: T; status: 'loading' | 'ready' | 'error'; error: string };

const firestoreFeedback = (error: unknown) => describeFirestoreReadError(error).feedback;

export function useFirestoreRead<T>(source: string, listen: FirestoreListener<T> | null, empty: T, uid?: string, getFeedback = firestoreFeedback) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<(State<T> & { listen: FirestoreListener<T>; attempt: number }) | null>(null);
  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    const subscribe = listen;
    if (!subscribe) return;
    let active = true;
    let value = empty;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const clearServerWait = () => {
      clearTimeout(timer);
      timer = undefined;
    };
    const fail = (error: unknown) => {
      if (!active) return;
      logFirestoreReadError(source, error, uid);
      setState({ listen: subscribe, attempt, value, status: 'error', error: getFeedback(error) });
    };
    const waitForServer = () => {
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        fail(firestoreReadError('deadline-exceeded', 'No server snapshot arrived within 10 seconds.'));
      }, serverWaitMs);
    };

    waitForServer();
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = subscribe((next, fromCache) => {
        if (!active) return;
        if (fromCache) {
          waitForServer();
          return;
        }
        clearServerWait();
        value = next;
        setState({ listen: subscribe, attempt, value, status: 'ready', error: '' });
      }, (error) => {
        clearServerWait();
        fail(error);
      });
    } catch (error) {
      clearServerWait();
      fail(error);
    }
    return () => {
      active = false;
      clearServerWait();
      unsubscribe?.();
    };
  }, [attempt, empty, getFeedback, listen, source, uid]);

  const current: State<T> = state?.listen === listen && state.attempt === attempt
    ? state
    : { value: empty, status: listen ? 'loading' : 'ready', error: '' };
  return { value: current.value, status: current.status, error: current.error, loading: current.status === 'loading', retry };
}
