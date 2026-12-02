import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppIcon } from '@/components/AppIcon';
import { AppInput } from '@/components/AppInput';
import { AppointmentCard, formatDate } from '@/components/AppointmentCard';
import { ConfirmationScreen } from '@/components/ConfirmationScreen';
import { DoctorCard } from '@/components/DoctorCard';
import { DoctorAvatar } from '@/components/DoctorAvatar';
import { useInAppPopups } from '@/components/InAppPopups';
import { ScreenContainer } from '@/components/ScreenContainer';
import { ServiceBookingCard } from '@/components/ServiceBookingCard';
import { SectionHeading } from '@/components/SectionHeading';
import { SwipeRemove } from '@/components/SwipeRemove';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { getServiceBookingTimestamp } from '@/data/serviceBookingSchedule';
import { useApp } from '@/contexts/AppContext';
import { useBookingClock, useDoctorAvailability, usePatientAppointment } from '@/hooks/useBooking';
import { useBookingRequestId } from '@/hooks/useBookingRequestId';
import { useServiceBookings } from '@/hooks/useServiceBooking';
import { supportedConsultationTypes } from '@/data/bookingSchedule';
import { authErrorMessage, isValidEmail, requestPasswordReset } from '@/services/auth';
import { validatePatientDetails } from '@/services/profiles';
import {
  useDoctor, useDoctors, useFaqs, useHealthcareService, useHealthcareServices, useHealthTips,
  useHospital, useHospitalDoctors, useHospitals,
} from '@/hooks/useCatalog';
import { resolveDoctorHospitals } from '@/services/doctors';
import { appointmentStartsAt, canHideAppointmentFromHistory, describeBookingFailure, hideAppointmentFromHistory } from '@/services/appointments';
import { describeFirestoreReadError } from '@/services/firestoreRead';
import { deleteNotification } from '@/services/notifications';
import { cancelServiceBooking } from '@/services/serviceBookings';
import type { Appointment, ConsultationType, HealthService, Hospital } from '@/types/models';

const fullLogo = require('@/assets/logos/mediconnect-full.png');

export function LoginPage() {
  const { login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!isValidEmail(email) || !password) {
      setError('Enter a valid email address and your password.');
      return;
    }
    setBusy(true);
    try {
      await login(email, password);
    } catch (reason) {
      setError(authErrorMessage(reason, 'Unable to sign in. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer authRequired={false} contentStyle={styles.loginScreen}>
      <View style={styles.loginBrand}>
        <Image source={fullLogo} contentFit="contain" alt="MediConnect. Your health, connected." style={styles.loginLogo} />
      </View>
      <View style={styles.form}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.pageTitle}>Welcome Back!</Text>
          <Text style={styles.subtitle}>Sign in to manage your healthcare.</Text>
        </View>
        <AppInput label="Email address" value={email} onChangeText={setEmail} placeholder="Enter your email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" editable={!busy} />
        <AppInput label="Password" value={password} onChangeText={setPassword} placeholder="Enter your password" secureTextEntry autoComplete="current-password" editable={!busy} />
        <Pressable accessibilityRole="link" onPress={() => router.push('/reset-password')} style={styles.rightLink}>
          <Text style={styles.link}>Forgot Password?</Text>
        </Pressable>
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <AppButton onPress={() => void submit()} loading={busy}>Log In</AppButton>
        <View style={styles.inlineLinks}>
          <Text style={styles.subtitle}>Don&apos;t have an account?</Text>
          <Pressable accessibilityRole="link" style={styles.touchLink} onPress={() => router.push('/register')}><Text style={styles.link}>Create Account</Text></Pressable>
        </View>
        <Text style={styles.secureAccess}>Secure patient access</Text>
      </View>
    </ScreenContainer>
  );
}

export function RegisterPage() {
  return <PatientAccountForm />;
}

export function CompleteProfilePage() {
  const { pendingProfile } = useApp();
  return pendingProfile ? <PatientAccountForm pendingProfile={pendingProfile} /> : null;
}

function PatientAccountForm({ pendingProfile }: { pendingProfile?: { name: string; email: string; phone: string; message?: string } }) {
  const { register, completeProfile, signOut } = useApp();
  const [name, setName] = useState(pendingProfile?.name ?? '');
  const [email, setEmail] = useState(pendingProfile?.email ?? '');
  const [phone, setPhone] = useState(pendingProfile?.phone ?? '');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState(pendingProfile?.message ?? '');
  const [busy, setBusy] = useState<'save' | 'logout' | null>(null);

  async function submit() {
    setError('');
    if (!pendingProfile) {
      if (!isValidEmail(email)) return setError('Enter a valid email address.');
      if (password.length < 8) return setError('Use a password with at least 8 characters.');
      if (password !== confirmation) return setError('Your passwords do not match.');
    }
    setBusy('save');
    try {
      const details = validatePatientDetails({ name, phone });
      if (pendingProfile) await completeProfile(details);
      else await register({ ...details, email, password });
    } catch (reason) {
      setError(authErrorMessage(reason, pendingProfile ? 'Unable to save your patient details. Try again.' : 'Unable to create your account. Try again.'));
    } finally {
      setBusy(null);
    }
  }

  async function logOut() {
    setError('');
    setBusy('logout');
    try {
      await signOut();
    } catch (reason) {
      setError(authErrorMessage(reason, 'Unable to log out. Try again.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScreenContainer
      title={pendingProfile ? 'Complete your profile' : 'Create your account'}
      subtitle={pendingProfile ? 'Save your patient details to continue.' : 'Join MediConnect to book and manage care.'}
      authRequired={false}
    >
      <AppInput label="Full name" value={name} onChangeText={setName} placeholder="Enter your full name" autoCapitalize="words" autoComplete="name" editable={!busy} />
      <AppInput label="Email address" value={email} onChangeText={setEmail} placeholder="Enter your email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" editable={!pendingProfile && !busy} />
      <AppInput label="Phone number" value={phone} onChangeText={setPhone} placeholder="+94 7X XXX XXXX" keyboardType="phone-pad" autoComplete="tel" editable={!busy} />
      {!pendingProfile ? (
        <>
          <AppInput label="Password" value={password} onChangeText={setPassword} placeholder="Create password" secureTextEntry autoComplete="new-password" editable={!busy} />
          <AppInput label="Confirm password" value={confirmation} onChangeText={setConfirmation} placeholder="Re-enter password" secureTextEntry autoComplete="new-password" editable={!busy} />
        </>
      ) : null}
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      <AppButton onPress={() => void submit()} loading={busy === 'save'} disabled={busy === 'logout'} style={styles.registrationAction}>
        {pendingProfile ? 'Save Patient Details' : 'Create Account'}
      </AppButton>
      {pendingProfile ? (
        <AppButton variant="secondary" onPress={() => void logOut()} loading={busy === 'logout'} disabled={busy === 'save'}>Log Out</AppButton>
      ) : (
        <Pressable accessibilityRole="link" onPress={() => router.replace('/login')} style={styles.centerLink} disabled={Boolean(busy)}>
          <Text style={styles.link}>Already registered? Log in</Text>
        </Pressable>
      )}
    </ScreenContainer>
  );
}

export function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setError('');
    if (!isValidEmail(email)) {
      setError('Enter the email address associated with your account.');
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (reason) {
      setError(authErrorMessage(reason, 'Unable to send a password reset email. Try again.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ConfirmationScreen
      title={sent ? 'Check your email' : 'Password reset'}
      icon="lock"
      description={sent
        ? 'If an account exists for this address, password reset instructions have been sent.'
        : 'Enter the email linked to your patient account.'}
      authRequired={false}
      details={!sent && (
        <View style={styles.fieldGroup}>
          <AppInput label="Email address" value={email} onChangeText={setEmail} placeholder="Enter your email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" editable={!busy} />
          {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        </View>
      )}
    >
      {!sent ? <AppButton onPress={() => void submit()} loading={busy}>Send Reset Link</AppButton> : null}
      <AppButton variant={sent ? 'primary' : 'secondary'} onPress={() => router.replace('/login')}>Return to Login</AppButton>
      {sent ? <AppButton variant="secondary" onPress={() => router.replace('/register')}>Create an account</AppButton> : null}
    </ConfirmationScreen>
  );
}

export function HomePage() {
  const { user, appointments, reads, appointmentError, retryAppointments } = useApp();
  const { items: tips, loading: loadingTips, error: tipError, retry: retryTips } = useHealthTips();
  const tip = tips.find((item) => item.featuredOnHome) ?? tips.find((item) => item.featured) ?? tips[0];
  const { upcoming: nextAppointments } = splitAppointments(appointments, useBookingClock());
  const upcoming = nextAppointments[0];
  const { item: provider } = useDoctor(upcoming?.doctorId);
  const [search, setSearch] = useState('');
  const greetingName = user?.name.split(' ')[0] ?? 'there';
  return (
    <ScreenContainer>
      <View style={styles.homeIntro}>
        <Text style={styles.subtitle}>Good morning, {greetingName}!</Text>
        <Text accessibilityRole="header" style={styles.homeTitle}>How can we help today?</Text>
      </View>
      <SearchInput value={search} onChangeText={setSearch} placeholder="Search doctors, hospitals, services" onSubmit={() => router.push({ pathname: '/search', params: { q: search } })} />
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>Care that fits your day</Text>
        <Text style={styles.heroCopy}>Find doctors and explore healthcare services.</Text>
        <AppButton compact style={styles.inlineButton} onPress={() => router.navigate('/doctors')}>Explore doctors</AppButton>
      </View>
      <SectionHeading title="Explore services" />
      <View style={styles.shortcutRow}>
        <Shortcut title="Doctors" icon="doctors" highlighted onPress={() => router.navigate('/doctors')} />
        <Shortcut title="Hospitals" icon="hospitals" onPress={() => router.push('/hospitals')} />
        <Shortcut title="Lab tests" icon="lab" highlighted onPress={() => router.push({ pathname: '/services', params: { category: 'lab' } })} />
        <Shortcut title="Packages" icon="packages" onPress={() => router.push({ pathname: '/services', params: { category: 'packages' } })} />
      </View>
      <SectionHeading title="Upcoming appointment" action={{ label: 'See all', onPress: () => router.navigate({ pathname: '/bookings', params: { section: 'upcoming' } }) }} />
      <CatalogFeedback loading={reads.appointments === 'loading'} error={appointmentError} retry={retryAppointments} emptyMessage={upcoming ? undefined : 'No upcoming appointments yet.'} />
      {upcoming ? <AppointmentCard appointment={upcoming} doctor={provider ?? undefined} compact /> : null}
      <SectionHeading title="Health tip" />
      <CatalogFeedback loading={loadingTips} error={tipError} retry={retryTips} emptyMessage={tip ? undefined : 'No health tips are listed yet.'} />
      {tip ? (
        <View style={styles.tipCard}>
          <Text style={styles.cardTitle}>{tip.title}</Text>
          <Text style={styles.cardCopy}>{tip.copy}</Text>
          <Pressable onPress={() => router.push('/wellness')}><Text style={styles.link}>Explore wellness tips →</Text></Pressable>
        </View>
      ) : null}
    </ScreenContainer>
  );
}

export function DoctorsPage() {
  const params = useLocalSearchParams<{ q?: string; hospitalId?: string }>();
  const { items: doctorList, error, loading, retry } = useDoctors();
  const { items: hospitals, error: hospitalError, retry: retryHospitals } = useHospitals();
  const [search, setSearch] = useState(params.q ?? '');
  const [specialty, setSpecialty] = useState('All');
  const candidates = params.hospitalId ? doctorList.filter((doctor) => doctor.hospitalId === params.hospitalId) : doctorList;
  const hospitalName = hospitals.find((hospital) => hospital.id === params.hospitalId)?.name;
  const specialties = ['All', ...new Set(candidates.map((doctor) => doctor.specialty))];
  const selected = specialties.includes(specialty) ? specialty : 'All';
  const needle = search.trim().toLowerCase();
  const results = resolveDoctorHospitals(candidates, hospitals).filter((doctor) => {
    return (selected === 'All' || doctor.specialty === selected)
      && `${doctor.name} ${doctor.specialty} ${doctor.hospital}`.toLowerCase().includes(needle);
  });
  return (
    <ScreenContainer title="Find a doctor" subtitle="Search by doctor name or specialty.">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Doctor name or specialisation" />
      <ScrollView horizontal style={styles.horizontalRail} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {specialties.map((item) => <Chip key={item} label={item} selected={selected === item} onPress={() => setSpecialty(item)} />)}
      </ScrollView>
      {params.hospitalId ? (
        <View style={styles.pillGroup}><Chip label={`Clear ${hospitalName ?? 'hospital'} filter`} selected onPress={() => router.setParams({ hospitalId: '' })} /></View>
      ) : null}
      <SectionHeading title="Recommended doctors" />
      <CatalogFeedback loading={loading} error={error} retry={retry} emptyMessage={results.length ? undefined : doctorList.length
        ? 'No doctors match your search. Try another name or speciality.'
        : 'No doctors are listed yet.'} />
      {hospitalError ? <CatalogFeedback loading={false} error={hospitalError} retry={retryHospitals} /> : null}
      {results.map((doctor) => (
        <DoctorCard key={doctor.id} doctor={doctor} onPress={() => router.push({ pathname: '/doctor/[id]', params: { id: doctor.id } })} />
      ))}
    </ScreenContainer>
  );
}

export function SearchResultsPage() {
  const params = useLocalSearchParams<{ q?: string }>();
  const [search, setSearch] = useState(params.q ?? '');
  const { items: doctorList, error: doctorError, loading: loadingDoctors, retry: retryDoctors } = useDoctors();
  const { items: hospitalList, error: hospitalError, loading: loadingHospitals, retry: retryHospitals } = useHospitals();
  const { items: serviceList, error: serviceError, loading: loadingServices, retry: retryServices } = useHealthcareServices();
  const needle = search.trim().toLowerCase();
  const doctorResults = resolveDoctorHospitals(doctorList, hospitalList).filter((item) => `${item.name} ${item.specialty} ${item.hospital}`.toLowerCase().includes(needle));
  const hospitalResults = hospitalList.filter((item) => `${item.name} ${item.city} ${item.address}`.toLowerCase().includes(needle));
  const serviceResults = serviceList.filter((item) => `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(needle));
  const hasResults = doctorResults.length + hospitalResults.length + serviceResults.length > 0;
  return (
    <ScreenContainer title="Search" subtitle="Find doctors, hospitals and healthcare services." backTo="/(tabs)/(home)">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Search care" />
      <CatalogFeedback
        loading={loadingDoctors || loadingHospitals || loadingServices}
        error={doctorError || hospitalError || serviceError}
        retry={() => {
          if (doctorError) retryDoctors();
          if (hospitalError) retryHospitals();
          if (serviceError) retryServices();
        }}
        emptyMessage={!needle ? 'Type a name, speciality, hospital or service to search.' : !hasResults ? 'No results match your search. Try another term.' : undefined}
      />
      {doctorResults.length ? <SectionHeading title="Doctors" /> : null}
      {doctorResults.map((doctor) => <DoctorCard key={doctor.id} doctor={doctor} onPress={() => router.push({ pathname: '/doctor/[id]', params: { id: doctor.id } })} />)}
      {hospitalResults.length ? <SectionHeading title="Hospitals" /> : null}
      {hospitalResults.map((hospital) => <HospitalCard key={hospital.id} hospital={hospital} onPress={() => router.push({ pathname: '/hospital/[id]', params: { id: hospital.id } })} />)}
      {serviceResults.length ? <SectionHeading title="Healthcare services" /> : null}
      {serviceResults.map((service) => <ServiceCard key={service.id} service={service} />)}
    </ScreenContainer>
  );
}

export function DoctorDetailsPage() {
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const id = bookingRouteId(params.id);
  const { item: doctor, error, loading, retry } = useDoctor(id);
  const { item: hospital, loading: loadingHospital, error: hospitalError, retry: retryHospital } = useHospital(doctor?.hospitalId);
  const [dateSelection, setDateSelection] = useState<{ doctorId: string; date: string }>();
  const requestedDate = dateSelection && dateSelection.doctorId === doctor?.id ? dateSelection.date : undefined;
  const availability = useDoctorAvailability(doctor?.id, requestedDate);
  const dates = availability.dates;
  const selectedDate = availability.date;
  const retryAvailability = availability.retry;
  const hasFocused = useRef(false);
  useFocusEffect(useCallback(() => {
    if (hasFocused.current) retryAvailability();
    hasFocused.current = true;
  }, [retryAvailability]));

  if (!doctor) return (
    <ScreenContainer title="Doctor details" backTo="/doctors">
      <CatalogFeedback loading={loading} error={error} retry={retry} emptyMessage="Doctor not found or unavailable. Please select another doctor." />
    </ScreenContainer>
  );
  return (
    <ScreenContainer title="Doctor details" backTo="/doctors" footer={
      <AppButton onPress={() => router.push({ pathname: '/booking/new', params: { doctorId: doctor.id } })}>Book Appointment</AppButton>
    }>
      <View style={styles.doctorHero}>
        <DoctorAvatar doctor={doctor} style={styles.doctorAvatarLarge} />
        <Text style={styles.doctorNameLarge}>{doctor.name}</Text>
        <Text style={styles.subtitle}>{doctor.specialty}</Text>
      </View>
      <CatalogFeedback loading={loading} error={error} retry={retry} />
      <SectionHeading title="About" />
      {doctor.qualification ? <Text style={styles.bodyText}>{doctor.qualification}</Text> : null}
      {doctor.bio ? <Text style={styles.bodyText}>{doctor.bio}</Text> : null}
      <SectionHeading title="Consultation details" />
      <View style={styles.card}>
        <Text style={styles.cardCopy}>Hospital</Text>
        {hospital ? (
          <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/hospital/[id]', params: { id: hospital.id } })}>
            <Text style={styles.link}>{hospital.name}</Text>
          </Pressable>
        ) : doctor.hospital ? <Text style={styles.cardTitle}>{doctor.hospital}</Text> : null}
        <CatalogFeedback loading={loadingHospital} error={hospitalError} retry={retryHospital} emptyMessage={hospital || doctor.hospital ? undefined : 'Hospital information is unavailable.'} />
        <SummaryLine label="Consultation fee" value={`LKR ${doctor.fee.toLocaleString()}`} />
      </View>
      <SectionHeading title="Available slots" />
      <CatalogFeedback loading={availability.loading} error={availability.error} retry={retryAvailability}
        emptyMessage={dates.length ? undefined : 'No upcoming appointment dates are configured for this doctor.'} />
      {dates.length ? (
        <>
          <ScrollView horizontal style={styles.horizontalRail} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>
            {dates.map((date) => <ChoiceCard
              key={date}
              label={new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase()}
              value={date.slice(-2)}
              selected={selectedDate === date}
              onPress={() => setDateSelection({ doctorId: doctor.id, date })}
            />)}
          </ScrollView>
          <Text style={styles.cardCopy}>{selectedDate ? formatDate(selectedDate) : ''} · Sri Lanka time</Text>
          <View style={styles.pillGroup}>
            {availability.value.map((slot) => <View key={slot.id} style={styles.chip}>
              <Text style={styles.chipText}>{slot.time}</Text>
            </View>)}
          </View>
          {availability.status === 'ready' && !availability.value.length ? <EmptyState>No times are available on this date.</EmptyState> : null}
        </>
      ) : null}
    </ScreenContainer>
  );
}

export function HospitalsPage() {
  const { items: hospitalList, error, loading, retry } = useHospitals();
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const results = hospitalList.filter((hospital) => `${hospital.name} ${hospital.city} ${hospital.address}`.toLowerCase().includes(needle));
  return (
    <ScreenContainer title="Hospitals" subtitle="Find convenient healthcare locations." backTo="/(tabs)/(home)">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Search hospitals or area" />
      <CatalogFeedback loading={loading} error={error} retry={retry} emptyMessage={results.length ? undefined : hospitalList.length
        ? 'No hospitals match that search.'
        : 'No hospitals are listed yet.'} />
      {results.map((hospital) => <HospitalCard key={hospital.id} hospital={hospital} onPress={() => router.push({ pathname: '/hospital/[id]', params: { id: hospital.id } })} />)}
      {results[0] ? <>
        <SectionHeading title="Hospital information" />
        <View style={styles.card}>
        <Text style={styles.cardTitle}>{results[0].name}</Text>
        <Text style={styles.cardCopy}>Address, contacts and available services</Text>
          <AppButton style={styles.inlineButton} compact onPress={() => router.push({ pathname: '/hospital/[id]', params: { id: results[0].id } })}>View details</AppButton>
        </View>
      </> : null}
    </ScreenContainer>
  );
}

export function HospitalDetailsPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { item: hospital, error: hospitalError, loading, retry: retryHospital } = useHospital(id);
  const { items: doctorList, error: doctorError, loading: loadingDoctors, retry: retryDoctors } = useHospitalDoctors(hospital?.id);
  if (!hospital) return (
    <ScreenContainer title="Hospital details" backTo="/hospitals">
      <CatalogFeedback loading={loading} error={hospitalError} retry={retryHospital} emptyMessage="This hospital is not available." />
    </ScreenContainer>
  );
  const availableDoctors = resolveDoctorHospitals(doctorList, [hospital]);
  return (
    <ScreenContainer title="Hospital details" backTo="/hospitals">
      <View style={[styles.hospitalBanner, { backgroundColor: hospital.color }]}>
        {hospital.imageUrl ? <Image source={hospital.imageUrl} contentFit="cover" alt={hospital.name} style={styles.hospitalPhoto} /> : <AppIcon name="hospitals" size={50} />}
      </View>
      <CatalogFeedback loading={loading} error={hospitalError} retry={retryHospital} />
      <View style={styles.heading}>
        <Text style={styles.wellnessTitle}>{hospital.name}</Text>
        <Text style={styles.cardCopy}>{[hospital.city, 'Sri Lanka'].filter(Boolean).join(', ')}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Address and contact</Text>
        {hospital.address ? <Text style={styles.cardCopy}>{hospital.address}</Text> : null}
        {hospital.phone ? <Text style={styles.cardCopy}>{hospital.phone}</Text> : null}
      </View>
      <SectionHeading title="Available specialists" />
      <CatalogFeedback loading={loadingDoctors} error={doctorError} retry={retryDoctors} emptyMessage={availableDoctors.length ? undefined : 'No specialists are listed for this hospital yet.'} />
      {availableDoctors.map((doctor) => <DoctorCard key={doctor.id} doctor={doctor} onPress={() => router.push({ pathname: '/doctor/[id]', params: { id: doctor.id } })} />)}
      {availableDoctors.length ? <AppButton variant="secondary" compact style={styles.inlineButton} onPress={() => router.navigate({ pathname: '/doctors', params: { hospitalId: hospital.id } })}>View hospital doctors</AppButton> : null}
      <SectionHeading title="Services" />
      {hospital.services.length ? (
        <View style={styles.card}>{hospital.services.map((service) => <Text style={styles.listLine} key={service}>•  {service}</Text>)}</View>
      ) : <EmptyState>No services are listed for this hospital yet.</EmptyState>}
      <AppButton onPress={() => router.push('/services')}>View Healthcare Services</AppButton>
    </ScreenContainer>
  );
}

export function ServicesPage() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  const { items: serviceList, error, loading, retry } = useHealthcareServices();
  const [search, setSearch] = useState('');
  const choices = [
    { label: 'All services', key: 'all', category: null },
    { label: 'Lab tests', key: 'lab', category: 'Lab test' },
    { label: 'Packages', key: 'packages', category: 'Health package' },
  ] as const;
  const selected = choices.find((choice) => choice.key === category) ?? choices[0];
  const needle = search.trim().toLowerCase();
  const results = serviceList.filter((service) =>
    (!selected.category || service.category === selected.category)
    && `${service.name} ${service.category} ${service.description}`.toLowerCase().includes(needle),
  );
  return (
    <ScreenContainer title="Healthcare services" subtitle="Explore lab tests and health packages." backTo="/(tabs)/(home)">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Search services" />
      <View style={styles.pillGroup}>{choices.map((choice) => <Chip key={choice.key} label={choice.label} selected={selected.key === choice.key} onPress={() => router.setParams({ category: choice.key })} />)}</View>
      <CatalogFeedback loading={loading} error={error} retry={retry} emptyMessage={results.length ? undefined : needle && serviceList.length
        ? 'No services match your search.'
        : selected.category ? `No ${selected.label.toLowerCase()} are listed yet.` : 'No healthcare services are listed yet.'} />
      {results.map((service) => <ServiceCard key={service.id} service={service} />)}
      <View style={styles.infoPanel}>
        <Text style={styles.cardTitle}>Find service availability</Text>
        <Text style={styles.cardCopy}>Open a service to see its details and price.</Text>
      </View>
    </ScreenContainer>
  );
}

export function ServiceDetailsPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { item: service, error, loading, retry } = useHealthcareService(id);
  return (
    <ScreenContainer title={service?.name ?? 'Service details'} subtitle={service?.category} backTo="/services">
      <CatalogFeedback loading={loading} error={error} retry={retry} emptyMessage={service ? undefined : 'This service is not available.'} />
      {service ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>LKR {service.price.toLocaleString()}</Text>
            <Text style={styles.cardCopy}>{service.description || 'A description is unavailable for this service.'}</Text>
          </View>
          <AppButton onPress={() => router.push({ pathname: '/booking/service', params: { serviceId: service.id } })}>Plan a booking</AppButton>
        </>
      ) : null}
    </ScreenContainer>
  );
}

function bookingRouteId(value?: string | string[]) {
  return typeof value === 'string' && value.trim() && !value.includes('/') ? value : undefined;
}

export function BookingPage() {
  const params = useLocalSearchParams<{ doctorId?: string | string[]; serviceId?: string | string[]; appointmentId?: string | string[] }>();
  const doctorId = bookingRouteId(params.doctorId);
  const serviceId = bookingRouteId(params.serviceId);
  const appointmentId = bookingRouteId(params.appointmentId);
  const invalidRoute = (params.doctorId !== undefined && !doctorId)
    || (params.serviceId !== undefined && !serviceId)
    || (params.appointmentId !== undefined && !appointmentId);
  const { user, bookAppointment } = useApp();
  const { showBookingPopup } = useInAppPopups();
  const requestIdFor = useBookingRequestId(user?.uid);
  const { value: existing, loading: loadingAppointment, error: appointmentError, retry: retryAppointment } = usePatientAppointment(appointmentId, user?.uid);
  const selectedDoctorId = appointmentId ? existing?.doctorId : doctorId;
  const selectedServiceId = appointmentId ? existing?.serviceId : serviceId;
  const { item: doctor, loading: loadingDoctor, error: doctorError, retry: retryDoctor } = useDoctor(selectedDoctorId);
  const { item: service, loading: loadingService, error: serviceError, retry: retryService } = useHealthcareService(selectedServiceId);
  const { item: hospital, loading: loadingHospital, error: hospitalError, retry: retryHospital } = useHospital(doctor?.hospitalId);
  const [dateSelection, setDateSelection] = useState<{ doctorId: string; date: string }>();
  const [pickedSlot, setPickedSlot] = useState<string>();
  const [pickedType, setPickedType] = useState<ConsultationType>('In-person');
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const inFlight = useRef(false);
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; };
  }, []));

  const title = appointmentId ? 'Reschedule appointment' : 'Book appointment';
  const providerLoading = loadingDoctor || loadingService;
  const providerError = doctorError || serviceError;
  const retryProvider = () => {
    if (doctorError) retryDoctor();
    if (serviceError) retryService();
  };
  const itemName = doctor?.name ?? service?.name ?? existing?.doctorName;
  const location = hospital?.name || doctor?.hospital || existing?.hospital;
  const fee = doctor?.fee ?? existing?.fee ?? service?.price;
  const consultationType = existing?.consultationType ?? pickedType;
  const existingStart = existing ? appointmentStartsAt(existing) : undefined;
  const now = useBookingClock();
  const requestedDate = dateSelection && dateSelection.doctorId === selectedDoctorId ? dateSelection.date : undefined;
  const availability = useDoctorAvailability(doctor?.id, requestedDate);
  const dates = availability.dates;
  const day = availability.date;
  const times = availability.status === 'ready'
    ? availability.value.filter((slot) => slot.startsAt > now && slot.startsAt !== existingStart && slot.consultationTypes.includes(consultationType))
    : [];
  const selection = times.find((slot) => slot.id === pickedSlot);
  const eligible = !appointmentId || Boolean(existing?.status === 'Confirmed' && existingStart !== undefined && existingStart > now);

  function chooseDate(value: string) {
    if (selectedDoctorId) setDateSelection({ doctorId: selectedDoctorId, date: value });
    setPickedSlot(undefined);
    setSubmitError('');
  }

  async function submit() {
    if (inFlight.current || !doctor || !eligible || !selection || availability.status !== 'ready') return;
    inFlight.current = true;
    setBusy(true);
    setSubmitError('');
    try {
      const id = await bookAppointment({
        doctorId: doctor.id,
        date: selection.date,
        time: selection.time,
        consultationType,
        requestId: appointmentId ? undefined : requestIdFor(doctor.id, selection.date, selection.time, consultationType),
      }, appointmentId);
      if (!appointmentId) showBookingPopup({
        id: `appointment:${id}`,
        title: 'Appointment Booked Successfully!',
        message: `${doctor.name} · ${formatDate(selection.date)} at ${selection.time}`,
      }, user?.uid);
      if (focused.current) {
        // Close the form and keep the tab navigator under the confirmation screen.
        router.dismissTo('/bookings');
        router.push({ pathname: '/booking/confirmed', params: { id } });
      }
    } catch (error) {
      setSubmitError(describeBookingFailure(error));
      if (describeFirestoreReadError(error).code === 'failed-precondition'
        || describeFirestoreReadError(error).code === 'already-exists') availability.retry();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (invalidRoute) return (
    <ScreenContainer title={title} backTo="/doctors">
      <ErrorMessage>The booking link is invalid. Please choose a doctor again.</ErrorMessage>
    </ScreenContainer>
  );

  if (appointmentId && !eligible) return (
    <ScreenContainer title={title} backTo="/bookings">
      <CatalogFeedback loading={loadingAppointment} error={appointmentError} retry={retryAppointment} emptyMessage="This appointment is unavailable for rescheduling." />
    </ScreenContainer>
  );

  if (!itemName || fee === undefined) return (
    <ScreenContainer title={title} backTo="/doctors">
      <CatalogFeedback loading={providerLoading} error={providerError} retry={retryProvider}
        emptyMessage={selectedDoctorId ? 'Doctor not found or unavailable. Please select another doctor.'
          : selectedServiceId ? 'This healthcare service is unavailable.' : 'Choose a doctor or healthcare service to plan a visit.'} />
      {!providerLoading && !providerError ? <AppButton variant="secondary" onPress={() => router.navigate('/doctors')}>Find a doctor</AppButton> : null}
    </ScreenContainer>
  );

  return (
    <ScreenContainer title={title} subtitle={[itemName, location].filter(Boolean).join(' · ')} backTo={appointmentId ? '/bookings' : '/doctors'}>
      <CatalogFeedback loading={providerLoading} error={providerError} retry={retryProvider} />
      <CatalogFeedback loading={loadingHospital} error={hospitalError} retry={retryHospital} emptyMessage={doctor?.hospitalId && !hospital && !location ? 'Hospital information is unavailable.' : undefined} />
      <SectionHeading title="Select date" />
      <CatalogFeedback loading={availability.loading} error={availability.error} retry={availability.retry}
        emptyMessage={dates.length || providerLoading || providerError ? undefined : doctor ? 'There are no available dates for this doctor.'
          : selectedServiceId ? 'Appointment schedules are currently configured for doctor visits only.' : 'Choose a doctor to see appointment dates.'} />
      {dates.length ? (
        <ScrollView horizontal style={styles.horizontalRail} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>
          {dates.map((date) => <ChoiceCard key={date} label={new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase()} value={date.slice(-2)} selected={day === date} disabled={busy} onPress={() => chooseDate(date)} />)}
        </ScrollView>
      ) : null}
      <SectionHeading title="Available times" />
      {times.length ? (
        <View style={styles.pillGroup}>
          {times.map((slot) => <Chip key={slot.id} label={slot.time} selected={selection?.id === slot.id} onPress={() => {
            if (busy) return;
            setPickedSlot(slot.id);
            setSubmitError('');
          }} />)}
        </View>
      ) : availability.status === 'ready' && day ? (
        <View style={styles.timePlaceholder}>
          <AppIcon name="clock" color={Colors.muted} size={18} />
          <Text style={[styles.cardCopy, styles.timeNote]}>No appointment slots available for this date.</Text>
        </View>
      ) : null}
      <SectionHeading title="Consultation type" />
      <View style={styles.consultationRow}>
        {supportedConsultationTypes.map((type) => <ChoiceButton key={type} title={type} selected={consultationType === type} disabled={busy || Boolean(existing && existing.consultationType !== type)} onPress={() => {
          setPickedType(type);
          setPickedSlot(undefined);
          setSubmitError('');
        }} />)}
      </View>
      <SectionHeading title="Booking summary" />
      <View style={styles.card}>
        <SummaryLine label="Doctor / service" value={itemName} />
        <SummaryLine label="Date" value={day ? formatDate(day) : 'Pending availability'} />
        <SummaryLine label="Time" value={selection ? selection.time + ' · Sri Lanka time' : 'Select a time'} />
        <SummaryLine label="Consultation" value={consultationType} />
        <SummaryLine label="Fee" value={`LKR ${fee.toLocaleString()}`} />
      </View>
      {submitError ? <ErrorMessage>{submitError}</ErrorMessage> : null}
      <AppButton disabled={!selection || availability.status !== 'ready' || Boolean(providerError) || busy}
        loading={busy} onPress={() => void submit()}>{existing ? 'Confirm Reschedule' : 'Confirm Appointment'}</AppButton>
    </ScreenContainer>
  );
}

export function AppointmentsPage() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const tab = section === 'history' ? 'History' : 'Upcoming';
  const { user, appointments, reads, appointmentError, retryAppointments } = useApp();
  const serviceBookingRead = useServiceBookings(user?.uid);
  const { items: doctors } = useDoctors();
  const now = useBookingClock();
  const { upcoming, past } = splitAppointments(appointments, now);
  const visiblePast = past.filter((appointment) => !appointment.hiddenFromHistoryAt || !canHideAppointmentFromHistory(appointment, now));
  const upcomingServiceBookings = serviceBookingRead.bookings.filter((booking) =>
    booking.status === 'Requested' && getServiceBookingTimestamp(booking.date, booking.time, booking.timezone) > now);
  const pastServiceBookings = serviceBookingRead.bookings.filter((booking) =>
    booking.status === 'Cancelled' || getServiceBookingTimestamp(booking.date, booking.time, booking.timezone) <= now);
  const visibleServiceBookings = tab === 'Upcoming' ? upcomingServiceBookings : pastServiceBookings;
  const doctorsById = new Map(doctors.map((doctor) => [doctor.id, doctor]));
  return (
    <ScreenContainer title="My appointments" subtitle="View and manage your bookings.">
      <View style={styles.segmentRow}>
        {(['Upcoming', 'History'] as const).map((value) => <Segment key={value} selected={tab === value} onPress={() => router.setParams({ section: value.toLowerCase() })}>{value}</Segment>)}
      </View>
      <CatalogFeedback loading={reads.appointments === 'loading'} error={appointmentError} retry={retryAppointments} emptyMessage={appointments.length ? undefined : 'No appointments yet. Your booked appointments will appear here.'} />
      {tab === 'Upcoming' ? upcoming.map((appointment) => (
        <AppointmentCard
          key={appointment.id}
          appointment={appointment}
          onReschedule={appointment.doctorId ? () => router.push({
            pathname: '/booking/new',
            params: { appointmentId: appointment.id },
          }) : undefined}
          onCancel={() => router.push({ pathname: '/booking/cancel/[id]', params: { id: appointment.id } })}
        />
      )) : null}
      {tab === 'Upcoming' && reads.appointments === 'ready' && appointments.length > 0 && !upcoming.length ? <EmptyState>No upcoming appointments yet.</EmptyState> : null}
      {serviceBookingRead.bookings.length || serviceBookingRead.loading || serviceBookingRead.error ? (
        <>
          <SectionHeading title="Service requests" />
          <CatalogFeedback
            loading={serviceBookingRead.loading}
            error={serviceBookingRead.error}
            retry={serviceBookingRead.retry}
            emptyMessage={visibleServiceBookings.length ? undefined : tab === 'Upcoming' ? 'No upcoming service requests.' : 'No service request history.'}
          />
          {visibleServiceBookings.map((booking) => (
            <ServiceBookingCard
              key={booking.id}
              booking={booking}
              canManage={booking.status === 'Requested' && getServiceBookingTimestamp(booking.date, booking.time, booking.timezone) > now}
              onCancel={() => cancelServiceBooking(booking.id)}
              onReschedule={() => router.push({ pathname: '/booking/service', params: { bookingId: booking.id } })}
            />
          ))}
        </>
      ) : null}
      {appointments.length ? <SectionHeading title="Previous appointments" /> : null}
      {visiblePast.map((appointment) => {
        const card = <AppointmentCard key={appointment.id} appointment={appointment} compact showDetails doctor={appointment.doctorId ? doctorsById.get(appointment.doctorId) : undefined} />;
        return canHideAppointmentFromHistory(appointment, now) ? (
          <SwipeRemove key={appointment.id} label="Remove from History" title="Remove this appointment from history?"
            message="This hides the appointment from your history and keeps the original booking record."
            onRemove={() => hideAppointmentFromHistory(appointment.id)}>
            {card}
          </SwipeRemove>
        ) : card;
      })}
      {reads.appointments === 'ready' && appointments.length > 0 && !visiblePast.length ? <EmptyState>Your previous appointments will appear here.</EmptyState> : null}
    </ScreenContainer>
  );
}

export function NotificationsPage() {
  const { notifications, reads, notificationError, retryNotifications } = useApp();
  const { alertsOpenedFromPopup, clearPopupAlertsOrigin } = useInAppPopups();
  useFocusEffect(useCallback(() => clearPopupAlertsOrigin, [clearPopupAlertsOrigin]));
  return (
    <ScreenContainer title="Notifications" subtitle="Important updates about your care." backTo={alertsOpenedFromPopup ? '/(tabs)/(home)' : undefined}>
      <CatalogFeedback loading={reads.notifications === 'loading'} error={notificationError} retry={retryNotifications} emptyMessage={notifications.length ? undefined : 'No notifications yet.'} />
      {notifications.map((notice) => {
        const color = /^#[0-9a-f]{6}$/i.test(notice.color) ? notice.color : Colors.primary;
        const timestamp = new Date(notice.createdAt);
        return (
          <SwipeRemove key={notice.id} label="Delete" title="Delete this notification?"
            message="This permanently deletes the notification from your Alerts history." onRemove={() => deleteNotification(notice.id)}>
            <View style={[styles.noticeCard, !notice.isRead && styles.unreadCard]}>
              <View style={styles.recordIcon}><AppIcon name={notice.icon} color={color} size={24} /></View>
              <View style={styles.noticeCopy}>
                <Text style={[styles.cardTitle, notice.isRead && styles.readTitle]}>{notice.title}</Text>
                <Text style={styles.cardCopy}>{notice.message}</Text>
                {Number.isFinite(timestamp.getTime()) ? <Text style={styles.caption}>{timestamp.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</Text> : null}
              </View>
              {!notice.isRead ? <View accessible accessibilityLabel="Unread" style={styles.unreadDot} /> : null}
            </View>
          </SwipeRemove>
        );
      })}
    </ScreenContainer>
  );
}

export function ProfilePage() {
  const { user, signOut } = useApp();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function logout() {
    setError('');
    setBusy(true);
    try {
      await signOut();
    } catch (reason) {
      setError(authErrorMessage(reason, 'Unable to log out. Try again.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="My profile" subtitle="Manage your personal information.">
      <View style={styles.profileHero}>
        <View style={styles.profileAvatar}><AppIcon name="profile" size={32} color={Colors.primary} /></View>
        <View style={styles.profileCopy}>
          <Text style={styles.cardTitle}>{user?.name ?? 'Patient Account'}</Text>
          <Text style={styles.cardCopy}>{user?.email}</Text>
          {user?.phone ? <Text style={styles.cardCopy}>{user.phone}</Text> : null}
        </View>
      </View>
      <ProfileRow icon="profile" label="Personal details" onPress={() => router.push('/profile/edit')} />
      <ProfileRow icon="document" label="Medical history" onPress={() => router.push('/medical-history')} />
      <ProfileRow icon="calendar" label="Appointment history" onPress={() => router.navigate({ pathname: '/bookings', params: { section: 'history' } })} />
      <ProfileRow icon="bell" label="Notifications" onPress={() => router.navigate('/alerts')} />
      <HealthReminderToggle />
      <ProfileRow icon="help" label="Help & support" onPress={() => router.push('/support')} />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      <ProfileRow icon="logout" label={busy ? 'Logging out…' : 'Log out'} destructive disabled={busy} onPress={() => void logout()} />
    </ScreenContainer>
  );
}

function HealthReminderToggle() {
  const { healthReminders: { enabled, busy, error, changeEnabled } } = useApp();
  const label = 'Health Reminders – Every 5 Minutes';

  return (
    <>
      <View style={styles.profileRow}>
        <AppIcon name="bell" color={Colors.primary} size={19} />
        <Text style={styles.profileRowText}>{label}</Text>
        <Switch accessibilityLabel={label} value={enabled} disabled={busy}
          onValueChange={(next) => void changeEnabled(next)} />
      </View>
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </>
  );
}

export function EditProfilePage() {
  const { user, updateProfile } = useApp();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setMessage('');
    setBusy(true);
    try {
      await updateProfile({ name: name.trim(), phone: phone.trim() });
      setMessage('Your personal details were updated.');
    } catch (reason) {
      setMessage(authErrorMessage(reason, 'Unable to update your details.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Personal details" subtitle="Keep your contact information up to date." backTo="/profile">
      <AppInput label="Full name" value={name} onChangeText={setName} placeholder="Your full name" autoCapitalize="words" />
      <AppInput label="Email address" value={user?.email ?? ''} onChangeText={() => undefined} placeholder="Email" editable={false} />
      <Text style={styles.caption}>Email address is managed by your sign-in provider.</Text>
      <AppInput label="Phone number" value={phone} onChangeText={setPhone} placeholder="+94 7X XXX XXXX" keyboardType="phone-pad" />
      {message ? <Text style={styles.cardCopy}>{message}</Text> : null}
      <AppButton onPress={() => void save()} loading={busy}>Save Changes</AppButton>
    </ScreenContainer>
  );
}

const medicalCategories = [
  { name: 'Allergies', icon: 'water', empty: 'No records added' },
  { name: 'Medical conditions', icon: 'document', empty: 'No records added' },
  { name: 'Clinical notes', icon: 'document', empty: 'Your history entries appear here' },
] as const;

export function MedicalHistoryPage() {
  const { medicalRecords, addRecord, removeRecord, reads } = useApp();
  const [adding, setAdding] = useState(false);
  const [category, setCategory] = useState('Medical conditions');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const otherRecords = medicalRecords.filter((record) => !medicalCategories.some(({ name }) => name.toLowerCase() === record.category.trim().toLowerCase()));
  async function save() {
    setError('');
    if (!details.trim()) {
      setError('Add a short description before saving.');
      return;
    }
    setBusy(true);
    try {
      await addRecord({
        category,
        title: category,
        details: details.trim(),
        updatedAt: new Date().toISOString(),
      });
      setDetails('');
      setAdding(false);
    } catch (reason) {
      setError(authErrorMessage(reason, 'Unable to save this record. Try again.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Medical history" subtitle="Your personal health records." backTo="/profile">
      <View style={styles.infoPanel}>
        <Text style={styles.cardTitle}>Private information</Text>
        <Text style={styles.cardCopy}>Only your authorised account can view these records.</Text>
      </View>
      <SectionHeading title="Recorded health information" />
      <CatalogFeedback loading={reads.medicalRecords === 'loading'} error={reads.medicalRecords === 'error' ? 'Unable to load your medical history.' : ''} />
      {reads.medicalRecords === 'ready' ? [...medicalCategories, ...(otherRecords.length ? [{ name: 'Other records', icon: 'document', empty: '' }] : [])].map(({ name, icon, empty }) => {
        const records = name === 'Other records' ? otherRecords : medicalRecords.filter((record) => record.category.trim().toLowerCase() === name.toLowerCase());
        return (
          <View key={name} style={styles.recordCard}>
            <View style={styles.recordIcon}><AppIcon name={icon} size={23} /></View>
            <View style={styles.noticeCopy}>
              <Text style={styles.cardTitle}>{name}</Text>
              {records.length ? records.map((record) => (
                <View key={record.id} style={styles.fieldGroup}>
                  {record.title && record.title !== name ? <Text style={styles.cardCopy}>{record.title}</Text> : null}
                  {record.details ? <Text style={styles.cardCopy}>{record.details}</Text> : null}
                  <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${record.title || name} record`} style={styles.removeTarget} onPress={() => {
                    setError('');
                    void removeRecord(record.id).catch(() => setError('Unable to remove this record.'));
                  }}><Text style={styles.deleteAction}>Remove</Text></Pressable>
                </View>
              )) : <Text style={styles.cardCopy}>{empty}</Text>}
            </View>
          </View>
        );
      }) : null}
      {!adding && error ? <ErrorMessage>{error}</ErrorMessage> : null}
      {adding ? (
        <View style={styles.formCard}>
          <Text style={styles.cardTitle}>Add a health record</Text>
          <View style={styles.pillGroup}>
            {medicalCategories.map(({ name }) => <Chip key={name} label={name} selected={category === name} onPress={() => setCategory(name)} />)}
          </View>
          <AppInput label="Details" value={details} onChangeText={setDetails} placeholder="Enter a brief note" multiline />
          {error ? <ErrorMessage>{error}</ErrorMessage> : null}
          <View style={styles.actionsRow}>
            <View style={styles.flexAction}><AppButton variant="secondary" onPress={() => setAdding(false)}>Cancel</AppButton></View>
            <View style={styles.flexAction}><AppButton onPress={() => void save()} loading={busy}>Save record</AppButton></View>
          </View>
        </View>
      ) : reads.medicalRecords === 'ready' ? <AppButton compact style={styles.inlineButton} onPress={() => { setError(''); setAdding(true); }}>Add record</AppButton> : null}
    </ScreenContainer>
  );
}

export function WellnessPage() {
  const { items, loading, error, retry } = useHealthTips();
  const tips = items.filter((item) => !item.featuredOnHome || item.featured);
  const featured = tips.find((item) => item.featured);
  return (
    <ScreenContainer title="Health and wellness" subtitle="Helpful information for everyday care." backTo="/(tabs)/(home)">
      {featured ? (
        <View style={styles.wellnessHero}>
          <Text style={styles.wellnessTitle}>{featured.title}</Text>
          <Text style={styles.wellnessCopy}>{featured.copy}</Text>
        </View>
      ) : null}
      <SectionHeading title="Explore health topics" />
      <CatalogFeedback loading={loading} error={error} retry={retry} emptyMessage={tips.length ? undefined : 'No health tips are listed yet.'} />
      {tips.filter((tip) => tip.id !== featured?.id).map((tip) => <View style={styles.noticeCard} key={tip.id}>
        <View style={styles.recordIcon}><AppIcon name={tip.icon} color={Colors.cyan} size={23} /></View>
        <View style={styles.noticeCopy}><Text style={styles.cardTitle}>{tip.title}</Text><Text style={styles.cardCopy}>{tip.copy}</Text></View>
      </View>)}
      <Text style={styles.caption}>General wellness information only. It is not a substitute for professional medical advice.</Text>
    </ScreenContainer>
  );
}

export function SupportPage() {
  const { user, sendSupportRequest } = useApp();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [contacting, setContacting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { items: faqs, loading: loadingFaqs, error: faqError, retry: retryFaqs } = useFaqs();
  async function submit() {
    setError('');
    if (message.trim().length < 5) {
      setError('Please enter a little more detail about your question.');
      return;
    }
    setBusy(true);
    try {
      const id = await sendSupportRequest(message);
      router.push({ pathname: '/support/confirmed', params: { id } });
    } catch (reason) {
      setError(authErrorMessage(reason, 'Unable to send your support request. Try again.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Health and support" subtitle="Useful information when you need it." backTo="/(tabs)/(home)">
      <View style={styles.infoPanel}>
        <Text style={styles.cardTitle}>Wellness tips</Text>
        <Text style={styles.cardCopy}>Practical advice for everyday health.</Text>
        <AppButton compact style={styles.inlineButton} onPress={() => router.push('/wellness')}>Explore</AppButton>
      </View>
      <SectionHeading title="Frequently asked questions" />
      <CatalogFeedback loading={loadingFaqs} error={faqError} retry={retryFaqs} emptyMessage={faqs.length ? undefined : 'No frequently asked questions are listed yet.'} />
      {faqs.map((faq) => (
        <Pressable key={faq.id} accessibilityRole="button" accessibilityState={{ expanded: expanded === faq.id }} onPress={() => setExpanded(expanded === faq.id ? null : faq.id)} style={styles.faqCard}>
          <View style={styles.between}>
            <Text style={styles.faqQuestion}>{faq.question}</Text>
            <Text style={styles.faqPlus}>{expanded === faq.id ? '−' : '+'}</Text>
          </View>
          {expanded === faq.id ? <Text style={styles.cardCopy}>{faq.answer}</Text> : null}
        </Pressable>
      ))}
      <SectionHeading title="Need more help?" />
      {contacting ? (
        <View style={styles.formCard}>
          <Text style={styles.cardTitle}>Contact customer support</Text>
          <Text style={styles.cardCopy}>Sending as {user?.email}</Text>
          <AppInput label="Your question" value={message} onChangeText={setMessage} placeholder="How can we help?" multiline />
          {error ? <ErrorMessage>{error}</ErrorMessage> : null}
          <AppButton onPress={() => void submit()} loading={busy}>Send Request</AppButton>
        </View>
      ) : <Pressable accessibilityRole="button" style={styles.card} onPress={() => setContacting(true)}>
        <Text style={styles.cardTitle}>Contact customer support</Text>
        <Text style={styles.cardCopy}>Send a question about your booking.</Text>
      </Pressable>}
    </ScreenContainer>
  );
}

export function BookingConfirmedPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { user } = useApp();
  const { value, loading, error, retry, status } = usePatientAppointment(id, user?.uid);
  const appointment = status === 'ready' && value?.status === 'Confirmed' ? value : null;
  return (
    <ConfirmationScreen
      icon={appointment ? 'check' : 'calendar'}
      tone={appointment ? 'success' : 'info'}
      title={appointment ? 'Appointment confirmed' : 'Appointment status'}
      description={appointment ? 'Your booking is saved in your account.' : loading
        ? 'Loading appointment status…' : error || 'A confirmed appointment is unavailable. Check My Appointments for your bookings.'}
      details={appointment ? (
        <View style={styles.fieldGroup}>
          <Text style={styles.cardTitle}>{appointment.doctorName} · {appointment.hospital}</Text>
          <Text style={styles.cardCopy}>{formatDate(appointment.date)} · {appointment.time} · {appointment.consultationType}</Text>
          <Text style={styles.cardCopy}>LKR {appointment.fee.toLocaleString()} · Sri Lanka time</Text>
        </View>
      ) : null}
    >
      {error ? <AppButton variant="secondary" onPress={retry}>Retry</AppButton> : null}
      <AppButton onPress={() => router.dismissTo('/bookings')}>View My Appointments</AppButton>
      <AppButton variant="secondary" onPress={() => router.dismissTo('/(tabs)/(home)')}>Back to Home</AppButton>
    </ConfirmationScreen>
  );
}

export function CancelAppointmentPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, cancelAppointment } = useApp();
  const { value, loading, error, retry, status } = usePatientAppointment(id, user?.uid);
  const [cancelledId, setCancelledId] = useState<string>();
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const appointment = status === 'ready' ? value : null;
  const cancelled = Boolean(id && cancelledId === id) || appointment?.status === 'Cancelled';
  const now = useBookingClock();
  const canCancel = appointment?.status === 'Confirmed' && appointmentStartsAt(appointment) > now && !cancelled;

  async function submit() {
    if (inFlight.current || !id || !canCancel) return;
    setBusy(true);
    inFlight.current = true;
    setSubmitError('');
    try {
      await cancelAppointment(id);
      setCancelledId(id);
    } catch (error) {
      setSubmitError(describeBookingFailure(error));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <ConfirmationScreen
      icon={cancelled ? 'check' : canCancel ? 'close' : 'calendar'}
      tone={cancelled ? 'success' : canCancel ? 'danger' : 'info'}
      title={cancelled ? 'Appointment cancelled' : canCancel ? 'Cancel appointment?' : 'Appointment status'}
      description={cancelled ? 'This appointment was cancelled.' : canCancel ? 'Confirm to release this appointment time.'
        : loading ? 'Loading appointment status…' : error || 'This appointment is unavailable for cancellation.'}
      details={appointment ? <Text style={styles.cardCopy}>{appointment.doctorName} · {formatDate(appointment.date)} · {appointment.time}</Text> : null}
    >
      {submitError && !cancelled ? <ErrorMessage>{submitError}</ErrorMessage> : null}
      {error && !cancelled ? <AppButton variant="secondary" onPress={retry}>Retry</AppButton> : null}
      {canCancel ? <AppButton variant="danger" loading={busy} onPress={() => void submit()}>Confirm Cancellation</AppButton> : null}
      <AppButton variant={canCancel ? 'secondary' : 'primary'} disabled={busy} onPress={() => canCancel && router.canGoBack() ? router.back() : router.replace('/bookings')}>
        {canCancel ? 'Keep Appointment' : 'View My Appointments'}
      </AppButton>
    </ConfirmationScreen>
  );
}

export function SupportConfirmedPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { lastSupportRequestId } = useApp();
  const received = Boolean(id && id === lastSupportRequestId);
  return (
    <ConfirmationScreen
      title={received ? 'Request received' : 'Request status unavailable'}
      description={received ? 'Your support message was submitted.' : 'Go to Help & support to submit a message.'}
      tone={received ? 'success' : 'info'}
      icon={received ? 'message' : 'help'}
    >
      <AppButton onPress={() => router.replace('/(tabs)/(home)')}>Back to Home</AppButton>
      <AppButton variant="secondary" onPress={() => router.replace('/support')}>View FAQs</AppButton>
    </ConfirmationScreen>
  );
}

function SearchInput({
  value,
  onChangeText,
  placeholder,
  onSubmit,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  onSubmit?: () => void;
}) {
  return (
    <View style={styles.search}>
      {onSubmit ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Search" onPress={onSubmit} hitSlop={10} style={styles.searchButton}>
          <AppIcon name="search" size={16} />
        </Pressable>
      ) : <AppIcon name="search" size={16} />}
      <TextInput
        accessibilityLabel={placeholder}
        style={styles.searchInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.muted}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        autoCapitalize="none"
        underlineColorAndroid="transparent"
      />
    </View>
  );
}

function Shortcut({ title, icon, highlighted, onPress }: { title: string; icon: string; highlighted?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.shortcut, highlighted && styles.shortcutHighlighted]}>
      <View style={styles.shortcutIcon}><AppIcon name={icon} color={icon === 'lab' ? Colors.cyan : Colors.primary} size={20} /></View>
      <Text style={styles.shortcutLabel}>{title}</Text>
    </Pressable>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.chip, selected ? styles.chipSelected : undefined]}>
      <Text style={[styles.chipText, selected ? styles.chipTextSelected : undefined]}>{label}</Text>
    </Pressable>
  );
}

function HospitalCard({ hospital, onPress }: { hospital: Hospital; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Opens hospital details" onPress={onPress} style={styles.hospitalCard}>
      <View style={[styles.hospitalIcon, { backgroundColor: hospital.color }]}><AppIcon name="hospitals" size={26} /></View>
      <View style={styles.noticeCopy}>
        <Text style={styles.cardTitle}>{hospital.name}</Text>
        <Text style={styles.cardCopy}>{[hospital.city, hospital.services.slice(0, 2).join(' and ')].filter(Boolean).join(' · ')}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function ServiceCard({ service }: { service: HealthService }) {
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Opens service details" onPress={() => router.push({ pathname: '/service/[id]', params: { id: service.id } })} style={styles.hospitalCard}>
      <View style={styles.hospitalIcon}><AppIcon name={service.category === 'Lab test' ? 'lab' : 'packages'} color={Colors.cyan} size={26} /></View>
      <View style={styles.noticeCopy}>
        <Text style={styles.cardTitle}>{service.name}</Text>
        <Text style={styles.cardCopy}>{service.category} · From LKR {service.price.toLocaleString()}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function ChoiceCard({
  label,
  value,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  value: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${value}`} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress} style={[styles.dateCard, selected ? styles.dateCardSelected : undefined]}>
      <Text style={[styles.dateLabel, selected ? styles.selectedText : undefined]}>{label}</Text>
      <Text style={[styles.dateValue, selected ? styles.selectedText : undefined]}>{value}</Text>
    </Pressable>
  );
}

function ChoiceButton({
  title,
  selected,
  disabled,
  onPress,
}: {
  title: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress} style={[styles.choiceButton, selected ? styles.choiceSelected : undefined]}>
      <Text style={[styles.choiceText, selected ? styles.selectedText : undefined]}>{title}</Text>
    </Pressable>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return <View style={styles.between}><Text style={styles.cardCopy}>{label}</Text><Text style={styles.summaryValue}>{value}</Text></View>;
}

function Segment({ children, selected, onPress }: { children: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.segment, selected ? styles.segmentSelected : undefined]}>
      <Text style={[styles.segmentText, selected ? styles.selectedText : undefined]}>{children}</Text>
    </Pressable>
  );
}

function ProfileRow({
  icon,
  label,
  onPress,
  destructive,
  disabled,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={styles.profileRow}>
      <AppIcon name={icon} color={destructive ? Colors.red : Colors.primary} size={19} />
      <Text style={[styles.profileRowText, destructive ? styles.destructive : undefined]}>{label}</Text>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function EmptyState({ children }: { children: string }) {
  return <View style={styles.emptyState}><Text style={styles.cardCopy}>{children}</Text></View>;
}

function CatalogFeedback({ loading, error, emptyMessage, retry }: {
  loading: boolean;
  error: string;
  emptyMessage?: string;
  retry?: () => void;
}) {
  if (error) return (
    <View style={styles.fieldGroup}>
      <ErrorMessage>{error}</ErrorMessage>
      {retry ? <AppButton variant="secondary" compact style={styles.inlineButton} onPress={retry}>Retry</AppButton> : null}
    </View>
  );
  if (loading) return (
    <View style={styles.loadingRow}>
      <ActivityIndicator size="small" color={Colors.primary} />
      <Text accessibilityLiveRegion="polite" style={styles.caption}>Loading healthcare information…</Text>
    </View>
  );
  return emptyMessage ? <EmptyState>{emptyMessage}</EmptyState> : null;
}

function ErrorMessage({ children }: { children: string }) {
  return <Text accessibilityRole="alert" style={styles.error}>{children}</Text>;
}

function splitAppointments(appointments: Appointment[], now: number) {
  const upcoming: Appointment[] = [];
  const past: Appointment[] = [];
  for (const appointment of appointments) {
    (appointment.status === 'Confirmed' && appointmentStartsAt(appointment) > now ? upcoming : past).push(appointment);
  }
  const compare = (left: Appointment, right: Appointment) =>
    (appointmentStartsAt(left) || 0) - (appointmentStartsAt(right) || 0);
  return { upcoming: upcoming.sort(compare), past: past.sort((left, right) => compare(right, left)) };
}

const styles = StyleSheet.create({
  subtitle: { color: Colors.muted, fontSize: 15, lineHeight: 21 },
  loginScreen: { paddingTop: 0, gap: Spacing.four },
  loginLogo: { width: '88%', maxWidth: 260, aspectRatio: 1.5 },
  loginBrand: { minHeight: 250, marginHorizontal: -Spacing.six, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.paleBlue },
  form: { flex: 1, gap: Spacing.four },
  heading: { gap: 5, marginTop: 4, marginBottom: 8 },
  pageTitle: { color: Colors.navy, fontSize: 27, fontWeight: '700', letterSpacing: -0.5 },
  rightLink: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', marginVertical: -Spacing.two },
  link: { color: Colors.primary, fontSize: 14, fontWeight: '700' },
  inlineLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 6 },
  touchLink: { minHeight: 44, justifyContent: 'center' },
  centerLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  registrationAction: { marginTop: Spacing.six },
  fieldGroup: { gap: Spacing.three },
  secureAccess: { color: Colors.muted, fontSize: 14, textAlign: 'center', marginTop: Spacing.six },
  caption: { color: Colors.muted, fontSize: 12, lineHeight: 17 },
  homeIntro: { gap: 2, marginBottom: 2 },
  homeTitle: { color: Colors.navy, fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  search: { minHeight: 52, borderRadius: Radius.small, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, paddingVertical: 8, color: Colors.ink, fontSize: 14 },
  searchButton: { minWidth: 24, minHeight: 32, justifyContent: 'center', alignItems: 'center' },
  heroCard: { minHeight: 136, backgroundColor: Colors.navy, borderRadius: Radius.medium, padding: Spacing.four, gap: 7, justifyContent: 'center' },
  heroTitle: { color: Colors.white, fontSize: 20, fontWeight: '700' },
  heroCopy: { color: Colors.white, fontSize: 14 },
  inlineButton: { alignSelf: 'flex-start' },
  shortcutRow: { flexDirection: 'row', gap: 8 },
  shortcut: { flex: 1, minWidth: 0, minHeight: 90, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.medium, paddingVertical: 8, paddingHorizontal: 4 },
  shortcutHighlighted: { backgroundColor: Colors.paleBlue },
  shortcutIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  shortcutLabel: { color: Colors.ink, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  tipCard: { backgroundColor: Colors.paleBlue, borderRadius: Radius.medium, padding: Spacing.four, gap: 7 },
  card: { backgroundColor: Colors.white, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border, padding: Spacing.four, gap: Spacing.two },
  cardTitle: { color: Colors.ink, fontSize: 16, fontWeight: '700' },
  cardCopy: { color: Colors.muted, fontSize: 14, lineHeight: 20 },
  bodyText: { color: Colors.muted, fontSize: 15, lineHeight: 22 },
  chipRow: { flexDirection: 'row', gap: 8, paddingRight: 20 },
  horizontalRail: { flexGrow: 0 },
  pillGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, justifyContent: 'center', alignItems: 'center' },
  chipSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { color: Colors.navy, fontSize: 13, fontWeight: '600' },
  chipTextSelected: { color: Colors.white },
  doctorHero: { alignItems: 'center', padding: Spacing.four, backgroundColor: Colors.paleBlue, borderRadius: Radius.medium, gap: 7 },
  doctorAvatarLarge: { width: 96, height: 96, borderRadius: 48 },
  doctorNameLarge: { color: Colors.navy, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  hospitalCard: { minHeight: 90, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, padding: Spacing.three },
  hospitalIcon: { width: 54, height: 54, borderRadius: 17, backgroundColor: Colors.paleBlue, alignItems: 'center', justifyContent: 'center' },
  noticeCopy: { flex: 1, minWidth: 0, gap: 5 },
  chevron: { color: Colors.navy, fontSize: 25, marginLeft: 3 },
  hospitalBanner: { minHeight: 134, borderRadius: Radius.medium, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  hospitalPhoto: { width: '100%', height: 134 },
  listLine: { color: Colors.ink, fontSize: 14, lineHeight: 22 },
  dateRow: { gap: 8, paddingRight: 20 },
  timePlaceholder: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Radius.small, backgroundColor: Colors.paleBlue },
  timeNote: { flex: 1, minWidth: 0 },
  dateCard: { width: 74, height: 84, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.small },
  dateCardSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dateLabel: { color: Colors.navy, fontSize: 11, fontWeight: '700' },
  dateValue: { color: Colors.navy, fontSize: 20, fontWeight: '700' },
  selectedText: { color: Colors.white },
  consultationRow: { flexDirection: 'row', gap: 12 },
  choiceButton: { flex: 1, minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.small },
  choiceSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  choiceText: { color: Colors.navy, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  summaryValue: { color: Colors.ink, fontSize: 14, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  segmentRow: { flexDirection: 'row', gap: 10 },
  segment: { flex: 1, minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  segmentText: { color: Colors.navy, fontSize: 14, fontWeight: '700' },
  noticeCard: { minHeight: 88, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, backgroundColor: Colors.white, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border },
  unreadCard: { borderColor: '#C7DDF5' },
  readTitle: { fontWeight: '600' },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.primary, alignSelf: 'flex-start', marginTop: 4 },
  profileHero: { minHeight: 112, flexDirection: 'row', alignItems: 'center', gap: Spacing.four, padding: Spacing.four, backgroundColor: Colors.paleBlue, borderRadius: Radius.medium },
  profileAvatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' },
  profileCopy: { flex: 1, gap: 5 },
  profileRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.four, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  profileRowText: { flex: 1, color: Colors.ink, fontSize: 15, fontWeight: '600' },
  destructive: { color: Colors.red },
  recordCard: { minHeight: 88, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, backgroundColor: Colors.white, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border },
  recordIcon: { width: 56, height: 56, borderRadius: 18, backgroundColor: Colors.paleBlue, alignItems: 'center', justifyContent: 'center' },
  formCard: { padding: Spacing.four, gap: Spacing.three, borderRadius: Radius.medium, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  actionsRow: { flexDirection: 'row', gap: 10 },
  flexAction: { flex: 1 },
  wellnessHero: { minHeight: 148, justifyContent: 'center', gap: 12, padding: Spacing.five, borderRadius: Radius.large, backgroundColor: Colors.paleBlue },
  wellnessTitle: { color: Colors.navy, fontSize: 22, fontWeight: '700' },
  wellnessCopy: { color: Colors.muted, fontSize: 15, lineHeight: 23 },
  faqCard: { minHeight: 64, justifyContent: 'center', gap: 10, padding: Spacing.four, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  faqQuestion: { flex: 1, color: Colors.ink, fontSize: 14, fontWeight: '600' },
  faqPlus: { color: Colors.navy, fontSize: 20, fontWeight: '700' },
  infoPanel: { gap: 8, padding: Spacing.four, borderRadius: Radius.medium, backgroundColor: Colors.paleBlue },
  emptyState: { padding: Spacing.four, borderRadius: Radius.medium, backgroundColor: Colors.white, borderColor: Colors.border, borderWidth: 1 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 32 },
  error: { color: Colors.red, fontSize: 13, lineHeight: 18 },
  deleteAction: { color: Colors.red, fontSize: 12, fontWeight: '700' },
  removeTarget: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
});
