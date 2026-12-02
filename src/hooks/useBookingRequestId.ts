import { useRef } from 'react';

import { createBookingRequestId } from '@/services/bookingNotifications';

export function useBookingRequestId(uid?: string) {
  const requests = useRef(new Map<string, string>());

  return function requestIdFor(...selection: string[]) {
    const key = JSON.stringify([uid, ...selection]);
    const previous = requests.current.get(key);
    if (previous) return previous;
    const id = createBookingRequestId();
    requests.current.set(key, id);
    return id;
  };
}
