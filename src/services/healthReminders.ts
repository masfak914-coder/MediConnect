import type { AppState } from 'react-native';

const intervalMs = 300_000;

export function startHealthReminderTimer(
  appState: Pick<typeof AppState, 'currentState' | 'addEventListener'>,
  onReminder: () => void,
) {
  let interval: ReturnType<typeof setInterval> | undefined;

  function stop() {
    if (interval !== undefined) clearInterval(interval);
    interval = undefined;
  }

  function onStateChange(state: typeof AppState.currentState) {
    if (state !== 'active') {
      stop();
      return;
    }
    if (interval !== undefined) return;

    const current = setInterval(() => {
      if (interval === current && appState.currentState === 'active') onReminder();
    }, intervalMs);
    interval = current;
  }

  const subscription = appState.addEventListener('change', onStateChange);
  onStateChange(appState.currentState);
  return () => {
    stop();
    subscription.remove();
  };
}
