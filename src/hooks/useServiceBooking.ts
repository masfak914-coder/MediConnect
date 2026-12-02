import { useMemo } from 'react';

import { useFirestoreRead } from '@/hooks/useFirestoreRead';
import { watchPatientServiceBooking, watchPatientServiceBookings } from '@/services/serviceBookings';
import { watchServiceBookingSettings } from '@/services/serviceBookingSettings';
import type { ServiceBooking, ServiceBookingSettings } from '@/types/models';

const emptyServiceBookings: ServiceBooking[] = [];

export function useServiceBookingSettings() {
  const listen = useMemo(() => watchServiceBookingSettings(), []);
  const { value: settings, ...status } = useFirestoreRead<ServiceBookingSettings | null>('service booking settings', listen, null);
  return { settings, ...status };
}

export function useServiceBookings(uid?: string) {
  const listen = useMemo(() => uid ? watchPatientServiceBookings(uid) : null, [uid]);
  const { value: bookings, ...status } = useFirestoreRead<ServiceBooking[]>('service bookings', listen, emptyServiceBookings, uid);
  return { bookings, ...status };
}

export function useServiceBooking(id?: string, uid?: string) {
  const listen = useMemo(() => id && uid ? watchPatientServiceBooking(id, uid) : null, [id, uid]);
  const { value: booking, ...status } = useFirestoreRead<ServiceBooking | null>('service booking detail', listen, null, uid);
  return { booking, ...status };
}
