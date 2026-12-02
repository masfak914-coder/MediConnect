import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { ConfirmationScreen } from '@/components/ConfirmationScreen';
import { useInAppPopups } from '@/components/InAppPopups';
import { ScreenContainer } from '@/components/ScreenContainer';
import { ServiceBookingSessionPicker } from '@/components/ServiceBookingSessionPicker';
import { SectionHeading } from '@/components/SectionHeading';
import { ServiceBookingCalendar } from '@/components/ServiceBookingCalendar';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { formatServiceBookingDate, getAvailableServiceBookingSessions } from '@/data/serviceBookingSchedule';
import { useApp } from '@/contexts/AppContext';
import { useBookingClock } from '@/hooks/useBooking';
import { useBookingRequestId } from '@/hooks/useBookingRequestId';
import { useServiceBooking, useServiceBookingSettings } from '@/hooks/useServiceBooking';
import { useHealthcareService } from '@/hooks/useCatalog';
import { createServiceBooking, rescheduleServiceBooking } from '@/services/serviceBookings';
import { describeFirestoreReadError } from '@/services/firestoreRead';
import type { ServiceBookingSession } from '@/types/models';

function routeId(value?: string | string[]) {
  return typeof value === 'string' && value.trim() && !value.includes('/') ? value : undefined;
}

function serviceBookingError(error: unknown) {
  const { code, feedback } = describeFirestoreReadError(error);
  if (code === 'failed-precondition') return 'Booking settings or availability changed. Review your selection and try again.';
  if (code === 'permission-denied') return 'Firestore rules denied this booking change. Check that you are signed in.';
  return feedback;
}

export function ServiceBookingPage() {
  const params = useLocalSearchParams<{ serviceId?: string | string[]; bookingId?: string | string[] }>();
  const now = useBookingClock();
  const serviceIdParam = routeId(params.serviceId);
  const bookingId = routeId(params.bookingId);
  const invalidRoute = (params.serviceId !== undefined && !serviceIdParam)
    || (params.bookingId !== undefined && !bookingId)
    || (!serviceIdParam && !bookingId)
    || Boolean(serviceIdParam && bookingId);
  const { user } = useApp();
  const { showBookingPopup } = useInAppPopups();
  const requestIdFor = useBookingRequestId(user?.uid);
  const settingsRead = useServiceBookingSettings();
  const bookingRead = useServiceBooking(bookingId, user?.uid);
  const serviceId = bookingId ? bookingRead.booking?.serviceId : serviceIdParam;
  const serviceRead = useHealthcareService(serviceId);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSession, setSelectedSession] = useState<ServiceBookingSession | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<{
    id: string;
    date: string;
    time: string;
    session: ServiceBookingSession;
    rescheduled: boolean;
  } | undefined>(undefined);
  const initializedBooking = useRef<string | undefined>(undefined);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!bookingId || bookingRead.status !== 'ready' || !bookingRead.booking || initializedBooking.current === bookingId) return;
    initializedBooking.current = bookingId;
    setSelectedDate(bookingRead.booking.date);
    setSelectedSession(bookingRead.booking.session);
  }, [bookingId, bookingRead.booking, bookingRead.status]);

  const settings = settingsRead.settings;
  const service = serviceRead.item;
  const availableSessions = settings && selectedDate
    ? getAvailableServiceBookingSessions(selectedDate, settings, now)
    : [];
  const selection = availableSessions.find((option) => option.session === selectedSession);
  const selectionAllowed = Boolean(selection);
  const unavailableMessage = settings?.active === false
    ? 'Service booking is currently unavailable. Please try again later.'
    : '';
  const pageLoading = (bookingId && bookingRead.loading) || (serviceId && serviceRead.loading);

  async function submit() {
    if (!service || !settings || !selection || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      let id = bookingId;
      if (bookingId) {
        await rescheduleServiceBooking(bookingId, selectedDate, selection.session, selection.time);
      } else {
        id = await createServiceBooking({
          serviceId: service.id,
          date: selectedDate,
          session: selection.session,
          expectedTime: selection.time,
          requestId: requestIdFor(service.id, selectedDate, selection.session, selection.time),
        });
      }
      if (!id) throw new Error('The booking request could not be identified.');
      if (!bookingId) showBookingPopup({
        id: `service:${id}`,
        title: 'Booking Request Submitted',
        message: `${service.name} · ${formatServiceBookingDate(selectedDate)} at ${selection.time}. Awaiting provider confirmation.`,
      }, user?.uid);
      setSubmitted({
        id,
        date: selectedDate,
        time: selection.time,
        session: selection.session,
        rescheduled: Boolean(bookingId),
      });
    } catch (reason) {
      setError(serviceBookingError(reason));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (invalidRoute) {
    return (
      <ScreenContainer title="Service booking" backTo="/services">
        <Text accessibilityRole="alert" style={styles.error}>This service booking link is invalid.</Text>
      </ScreenContainer>
    );
  }

  if (submitted && service) {
    return (
      <ConfirmationScreen
        icon="calendar"
        tone="info"
        title={submitted.rescheduled ? 'Booking request updated' : 'Booking request submitted'}
        description="Your request is saved. The laboratory or package provider has not confirmed availability yet."
        details={(
          <View style={styles.summary}>
            <Text style={styles.title}>{service.name}</Text>
            <Text style={styles.copy}>{formatServiceBookingDate(submitted.date)} · {submitted.session} · {submitted.time} · {settings?.timezone}</Text>
            <Text style={styles.copy}>LKR {service.price.toLocaleString()} · Requested</Text>
            <Text style={styles.copy}>Request ID: {submitted.id}</Text>
          </View>
        )}
      >
        <AppButton onPress={() => router.replace('/bookings')}>View My Bookings</AppButton>
        <AppButton variant="secondary" onPress={() => router.replace('/services')}>Back to services</AppButton>
      </ConfirmationScreen>
    );
  }

  return (
    <ScreenContainer
      title={bookingId ? 'Reschedule service request' : 'Request a service booking'}
      subtitle="Choose a future date, then Morning or Afternoon. The facility must confirm your request."
      backTo="/services"
    >
      {pageLoading ? (
        <View style={styles.loading}><ActivityIndicator color={Colors.primary} /><Text style={styles.copy}>Loading booking details…</Text></View>
      ) : null}
      {bookingId && bookingRead.error ? (
        <View style={styles.messageGroup}>
          <Text accessibilityRole="alert" style={styles.error}>{bookingRead.error}</Text>
          <AppButton compact variant="secondary" onPress={bookingRead.retry}>Retry</AppButton>
        </View>
      ) : null}
      {bookingId && bookingRead.status === 'ready' && (!bookingRead.booking || bookingRead.booking.status !== 'Requested') ? (
        <Text style={styles.error}>This service request is unavailable for rescheduling.</Text>
      ) : null}
      {serviceRead.error ? (
        <View style={styles.messageGroup}>
          <Text accessibilityRole="alert" style={styles.error}>{serviceRead.error}</Text>
          <AppButton compact variant="secondary" onPress={serviceRead.retry}>Retry</AppButton>
        </View>
      ) : null}
      {service ? (
        <View style={styles.serviceCard}>
          <Text style={styles.title}>{service.name}</Text>
          <Text style={styles.copy}>{service.category}</Text>
          <Text style={styles.copy}>{service.description || 'A description is unavailable for this service.'}</Text>
          <Text style={styles.price}>LKR {service.price.toLocaleString()}</Text>
        </View>
      ) : null}
      {settingsRead.error ? (
        <View style={styles.messageGroup}>
          <Text accessibilityRole="alert" style={styles.error}>{settingsRead.error}</Text>
          <AppButton compact variant="secondary" onPress={settingsRead.retry}>Retry settings</AppButton>
        </View>
      ) : null}
      {settingsRead.loading ? <View style={styles.loading}><ActivityIndicator color={Colors.primary} /><Text style={styles.copy}>Loading booking settings…</Text></View> : null}
      {settings && !settingsRead.error && !unavailableMessage ? (
        <>
          <SectionHeading title="Choose a date" />
          <ServiceBookingCalendar
            settings={settings}
            selectedDate={selectedDate}
            disabled={busy}
            onSelectDate={(date) => {
              setSelectedDate(date);
              setSelectedSession(undefined);
              setError('');
            }}
          />
          {selectedDate ? (
            <>
              <SectionHeading title="Choose a session" />
              <Text style={styles.copy}>Times shown in {settings.timezone}.</Text>
              {availableSessions.length ? (
                <ServiceBookingSessionPicker
                  options={availableSessions}
                  selectedSession={selectedSession}
                  disabled={busy}
                  onSelect={(session) => { setSelectedSession(session); setError(''); }}
                />
              ) : (
                <Text style={styles.copy}>No Morning or Afternoon time remains for this date. Please choose another date.</Text>
              )}
            </>
          ) : (
            <Text style={styles.copy}>Select a date to view its available sessions.</Text>
          )}
          <SectionHeading title="Booking summary" />
          <View style={styles.summary}>
            <Text style={styles.copy}>Service: {service?.name ?? 'Loading service…'}</Text>
            <Text style={styles.copy}>Date: {selectedDate ? formatServiceBookingDate(selectedDate) : 'Select a date'}</Text>
            <Text style={styles.copy}>Session: {selection?.session ?? 'Select a session'}</Text>
            <Text style={styles.copy}>Time: {selection?.time ?? 'Select a session'}</Text>
            <Text style={styles.copy}>Price: {service ? `LKR ${service.price.toLocaleString()}` : 'Loading price…'}</Text>
            <Text style={styles.copy}>Status: Requested · awaiting facility confirmation</Text>
          </View>
        </>
      ) : null}
      {unavailableMessage && !settingsRead.error ? <Text style={styles.error}>{unavailableMessage}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {service && settings && !unavailableMessage && !settingsRead.error ? (
        <AppButton
          disabled={!selectionAllowed || busy || Boolean(bookingId && bookingRead.booking?.status !== 'Requested')}
          loading={busy}
          onPress={() => void submit()}
        >
          {bookingId ? 'Update booking request' : 'Submit booking request'}
        </AppButton>
      ) : null}
      {settings?.active ? (
        <Text style={styles.note}>This is a preferred-time request, not a confirmed appointment.</Text>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  loading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  serviceCard: { gap: Spacing.two, padding: Spacing.four, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  title: { color: Colors.navy, fontSize: 18, fontWeight: '700' },
  price: { color: Colors.ink, fontSize: 16, fontWeight: '700' },
  copy: { color: Colors.muted, fontSize: 14, lineHeight: 20 },
  summary: { gap: Spacing.two, padding: Spacing.four, borderRadius: Radius.medium, backgroundColor: Colors.paleBlue },
  messageGroup: { gap: Spacing.two, alignItems: 'flex-start' },
  error: { color: Colors.red, fontSize: 14, lineHeight: 20 },
  note: { color: Colors.muted, fontSize: 12, textAlign: 'center' },
});
