import { Image } from 'expo-image';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppIcon } from '@/components/AppIcon';
import { AppInput } from '@/components/AppInput';
import { AppointmentCard, formatDate } from '@/components/AppointmentCard';
import { DoctorCard } from '@/components/DoctorCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { SectionHeading } from '@/components/SectionHeading';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { appointmentTimes } from '@/data/demo';
import { useApp } from '@/contexts/AppContext';
import { isFirebaseConfigured } from '@/firebase/config';
import { requestPasswordReset } from '@/services/auth';
import { useDoctors, useHealthcareServices, useHospitals } from '@/hooks/useCatalog';
import type { Appointment, Doctor, HealthService, Hospital } from '@/types/models';

const logoMark = require('@/assets/logos/mediconnect-mark.png');
const fullLogo = require('@/assets/logos/mediconnect-full.png');

export function WelcomePage() {
  const { user, loading } = useApp();
  if (!loading && user) return <Redirect href="/(tabs)" />;
  return (
    <View style={styles.welcome}>
      <View style={styles.welcomeBrand}>
        <Image source={logoMark} contentFit="contain" style={styles.welcomeLogo} />
        <Text style={styles.brandName}>MediConnect</Text>
        <Text style={styles.subtitle}>Your health, connected.</Text>
      </View>
      <View style={styles.welcomeActions}>
        <AppButton onPress={() => router.push('/login')}>Get Started</AppButton>
      </View>
    </View>
  );
}

export function LoginPage() {
  const { login, continueAsDemo } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email address and password.');
      return;
    }
    setBusy(true);
    try {
      await login(email, password);
      router.replace('/(tabs)');
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to sign in. Check your details and try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function demo() {
    setError('');
    setBusy(true);
    try {
      await continueAsDemo();
      router.replace('/(tabs)');
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to open demo mode.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer scroll={false} authRequired={false}>
      <View style={styles.loginBrand}>
        <Image source={fullLogo} contentFit="contain" style={styles.loginLogo} />
      </View>
      <View style={styles.form}>
        <View style={styles.heading}>
          <Text style={styles.pageTitle}>Welcome Back!</Text>
          <Text style={styles.subtitle}>Sign in to manage your healthcare.</Text>
        </View>
        <AppInput label="Email address" value={email} onChangeText={setEmail} placeholder="Enter your email" keyboardType="email-address" autoCapitalize="none" />
        <AppInput label="Password" value={password} onChangeText={setPassword} placeholder="Enter your password" secureTextEntry />
        <Pressable onPress={() => router.push('/reset-password')} style={styles.rightLink}>
          <Text style={styles.link}>Forgot Password?</Text>
        </Pressable>
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <AppButton onPress={() => void submit()} loading={busy}>Log In</AppButton>
        <View style={styles.inlineLinks}>
          <Text style={styles.subtitle}>Don&apos;t have an account?</Text>
          <Pressable onPress={() => router.push('/register')}><Text style={styles.link}>Create Account</Text></Pressable>
        </View>
        <View style={styles.demoBox}>
          <Text style={styles.demoTitle}>Demo Mode</Text>
          <Text style={styles.demoCopy}>Explore with fictional patient and booking data. No Firebase account or real appointment is created.</Text>
          <AppButton variant="secondary" onPress={() => void demo()} loading={busy}>Continue with Demo</AppButton>
        </View>
      </View>
    </ScreenContainer>
  );
}

export function RegisterPage() {
  const { register } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (name.trim().length < 2) return setError('Enter your full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (!phone.trim()) return setError('Enter your phone number.');
    if (password.length < 8) return setError('Use a password with at least 8 characters.');
    if (password !== confirmation) return setError('Your passwords do not match.');
    setBusy(true);
    try {
      await register({ name, email, phone, password });
      router.replace('/(tabs)');
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to create your account.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer title="Create your account" subtitle="Join MediConnect to book and manage care." authRequired={false}>
      <AppInput label="Full name" value={name} onChangeText={setName} placeholder="Enter your full name" autoCapitalize="words" />
      <AppInput label="Email address" value={email} onChangeText={setEmail} placeholder="Enter your email" keyboardType="email-address" autoCapitalize="none" />
      <AppInput label="Phone number" value={phone} onChangeText={setPhone} placeholder="+94 7X XXX XXXX" keyboardType="phone-pad" />
      <AppInput label="Password" value={password} onChangeText={setPassword} placeholder="Create password" secureTextEntry />
      <AppInput label="Confirm password" value={confirmation} onChangeText={setConfirmation} placeholder="Re-enter password" secureTextEntry />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      <AppButton onPress={() => void submit()} loading={busy}>Create Account</AppButton>
      <Pressable onPress={() => router.replace('/login')} style={styles.centerLink}>
        <Text style={styles.link}>Already registered? Log in</Text>
      </Pressable>
      <Text style={styles.caption}>
        {isFirebaseConfigured
          ? 'Passwords are used only by Firebase Authentication and are never saved in Firestore.'
          : 'Demo Mode creates a local patient profile only. Passwords are not stored.'}
      </Text>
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
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter the email address associated with your account.');
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to send a password reset email.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title={sent ? 'Check your email' : 'Password reset'} subtitle={
      sent
        ? isFirebaseConfigured
          ? 'If an account exists for this address, password reset instructions have been sent.'
          : 'Password recovery is a simulated demonstration in Demo Mode.'
        : 'Enter your email and we will send password reset instructions.'
    } authRequired={false}>
      <View style={styles.infoPanel}><AppIcon name="profile" size={38} /><Text style={styles.infoText}>{sent ? 'Check your inbox, including the spam folder.' : 'Use the email address linked to your patient account.'}</Text></View>
      {!sent ? <AppInput label="Email address" value={email} onChangeText={setEmail} placeholder="Enter your email" keyboardType="email-address" autoCapitalize="none" /> : null}
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      {!sent ? <AppButton onPress={() => void submit()} loading={busy}>Send Reset Link</AppButton> : null}
      <AppButton variant="secondary" onPress={() => router.replace('/login')}>Return to Login</AppButton>
    </ScreenContainer>
  );
}

export function HomePage() {
  const { user, appointments } = useApp();
  const upcoming = appointments.find((appointment) => appointment.status === 'Confirmed');
  const [search, setSearch] = useState('');
  const greetingName = user?.name.split(' ')[0] ?? 'there';
  return (
    <ScreenContainer>
      <View style={styles.homeIntro}>
        <Text style={styles.subtitle}>Good morning, {greetingName}!</Text>
        <Text style={styles.homeTitle}>How can we help today?</Text>
      </View>
      <SearchInput value={search} onChangeText={setSearch} placeholder="Search doctors, hospitals, services" onSubmit={() => router.push({ pathname: '/search', params: { q: search } })} />
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>Care that fits your day</Text>
        <Text style={styles.heroCopy}>Find a doctor and book in minutes.</Text>
        <AppButton compact onPress={() => router.push('/doctors')}>Explore doctors</AppButton>
      </View>
      <SectionHeading title="Explore services" />
      <View style={styles.shortcutRow}>
        <Shortcut title="Doctors" icon="doctors" onPress={() => router.push('/doctors')} />
        <Shortcut title="Hospitals" icon="hospitals" onPress={() => router.push('/hospitals')} />
        <Shortcut title="Lab tests" icon="lab" onPress={() => router.push('/services')} />
        <Shortcut title="Packages" icon="packages" onPress={() => router.push('/services')} />
      </View>
      <SectionHeading title="Upcoming appointment" action="See all" />
      {upcoming ? (
        <AppointmentCard
          appointment={upcoming}
          onReschedule={() => router.push({ pathname: '/booking/new', params: { doctorId: upcoming.doctorId, appointmentId: upcoming.id } })}
          onCancel={() => router.push({ pathname: '/booking/cancel/[id]', params: { id: upcoming.id } })}
        />
      ) : <EmptyState>No upcoming appointments yet. Book a consultation to get started.</EmptyState>}
      <SectionHeading title="Health tip" />
      <View style={styles.tipCard}>
        <Text style={styles.cardTitle}>Small habits, healthier days</Text>
        <Text style={styles.cardCopy}>Stay active and keep hydrated.</Text>
        <Pressable onPress={() => router.push('/wellness')}><Text style={styles.link}>Explore wellness tips →</Text></Pressable>
      </View>
      <Text style={styles.caption}>Demo information · Fictional patient and healthcare data</Text>
    </ScreenContainer>
  );
}

export function DoctorsPage() {
  const params = useLocalSearchParams<{ q?: string }>();
  const { items: doctorList, error } = useDoctors();
  const [search, setSearch] = useState(params.q ?? '');
  const [specialty, setSpecialty] = useState('All');
  const specialties = ['All', ...Array.from(new Set(doctorList.map((doctor) => doctor.specialty)))];
  const results = doctorList.filter((doctor) => {
    const needle = search.toLowerCase();
    return (specialty === 'All' || doctor.specialty === specialty)
      && `${doctor.name} ${doctor.specialty} ${doctor.hospital}`.toLowerCase().includes(needle);
  });
  return (
    <ScreenContainer title="Find a doctor" subtitle="Search specialists and available times.">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Doctor name or specialisation" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {specialties.map((item) => <Chip key={item} label={item} selected={specialty === item} onPress={() => setSpecialty(item)} />)}
      </ScrollView>
      <SectionHeading title="Recommended doctors" />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      {results.length ? results.map((doctor) => (
        <DoctorCard key={doctor.id} doctor={doctor} onPress={() => router.push({ pathname: '/doctor/[id]', params: { id: doctor.id } })} />
      )) : <EmptyState>No doctors match your search. Try another name or speciality.</EmptyState>}
      <DemoNotice />
    </ScreenContainer>
  );
}

export function SearchResultsPage() {
  const params = useLocalSearchParams<{ q?: string }>();
  const [search, setSearch] = useState(params.q ?? '');
  const { items: doctorList, error: doctorError } = useDoctors();
  const { items: hospitalList, error: hospitalError } = useHospitals();
  const { items: serviceList, error: serviceError } = useHealthcareServices();
  const needle = search.trim().toLowerCase();
  const doctorResults = doctorList.filter((item) => `${item.name} ${item.specialty} ${item.hospital}`.toLowerCase().includes(needle));
  const hospitalResults = hospitalList.filter((item) => `${item.name} ${item.city} ${item.address}`.toLowerCase().includes(needle));
  const serviceResults = serviceList.filter((item) => `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(needle));
  const hasResults = doctorResults.length + hospitalResults.length + serviceResults.length > 0;
  return (
    <ScreenContainer title="Search" subtitle="Find doctors, hospitals and healthcare services.">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Search care" />
      {doctorError || hospitalError || serviceError ? <ErrorMessage>{doctorError || hospitalError || serviceError}</ErrorMessage> : null}
      {doctorResults.length ? <SectionHeading title="Doctors" /> : null}
      {doctorResults.map((doctor) => <DoctorCard key={doctor.id} doctor={doctor} onPress={() => router.push({ pathname: '/doctor/[id]', params: { id: doctor.id } })} />)}
      {hospitalResults.length ? <SectionHeading title="Hospitals" /> : null}
      {hospitalResults.map((hospital) => <HospitalCard key={hospital.id} hospital={hospital} onPress={() => router.push({ pathname: '/hospital/[id]', params: { id: hospital.id } })} />)}
      {serviceResults.length ? <SectionHeading title="Healthcare services" /> : null}
      {serviceResults.map((service) => <ServiceCard key={service.id} service={service} onBook={() => router.push({ pathname: '/booking/new', params: { serviceId: service.id } })} />)}
      {!needle ? <EmptyState>Type a name, speciality, hospital or service to search.</EmptyState> : null}
      {needle && !hasResults ? <EmptyState>No results match your search. Try another term.</EmptyState> : null}
    </ScreenContainer>
  );
}

export function DoctorDetailsPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { items: doctorList, error } = useDoctors();
  const [selectedTime, setSelectedTime] = useState(appointmentTimes[1]);
  const doctor = doctorList.find((entry) => entry.id === id);
  if (!doctor) return <ScreenContainer title="Doctor details"><EmptyState>{error || 'This doctor is not available.'}</EmptyState></ScreenContainer>;
  return (
    <ScreenContainer title="Doctor details">
      <View style={styles.doctorHero}>
        <Image source={doctor.profileImage} contentFit="cover" style={styles.doctorAvatarLarge} />
        <Text style={styles.doctorNameLarge}>{doctor.name}</Text>
        <Text style={styles.subtitle}>{doctor.specialty}</Text>
      </View>
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      <SectionHeading title="About" />
      <Text style={styles.bodyText}>{doctor.qualification}</Text>
      <Text style={styles.bodyText}>{doctor.bio}</Text>
      <SectionHeading title="Consultation details" />
      <View style={styles.card}>
        <Text style={styles.cardCopy}>Hospital</Text>
        <Text style={styles.cardTitle}>{doctor.hospital}, Sri Lanka</Text>
        <View style={styles.between}><Text style={styles.cardCopy}>Consultation fee</Text><Text style={styles.cardTitle}>LKR {doctor.fee.toLocaleString()}</Text></View>
      </View>
      <SectionHeading title="Available slots" />
      <View style={styles.pillGroup}>{appointmentTimes.slice(0, 3).map((time) => <Chip key={time} label={time} selected={selectedTime === time} onPress={() => setSelectedTime(time)} />)}</View>
      <AppButton onPress={() => router.push({ pathname: '/booking/new', params: { doctorId: doctor.id, time: selectedTime } })}>Book Appointment</AppButton>
      <DemoNotice />
    </ScreenContainer>
  );
}

export function HospitalsPage() {
  const { items: hospitalList, error } = useHospitals();
  const [search, setSearch] = useState('');
  const results = hospitalList.filter((hospital) => `${hospital.name} ${hospital.city}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <ScreenContainer title="Hospitals" subtitle="Find convenient healthcare locations.">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Search hospitals or area" />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      {results.map((hospital) => <HospitalCard key={hospital.id} hospital={hospital} onPress={() => router.push({ pathname: '/hospital/[id]', params: { id: hospital.id } })} />)}
      {!results.length ? <EmptyState>No hospitals match that search.</EmptyState> : null}
      <SectionHeading title="Hospital information" />
      {results[0] ? <View style={styles.card}>
        <Text style={styles.cardTitle}>{results[0].name}</Text>
        <Text style={styles.cardCopy}>Address, contacts and available services</Text>
        <AppButton compact onPress={() => router.push({ pathname: '/hospital/[id]', params: { id: results[0].id } })}>View details</AppButton>
      </View> : null}
      <DemoNotice />
    </ScreenContainer>
  );
}

export function HospitalDetailsPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { items: hospitalList, error: hospitalError } = useHospitals();
  const { items: doctorList, error: doctorError } = useDoctors();
  const hospital = hospitalList.find((entry) => entry.id === id);
  if (!hospital) return <ScreenContainer title="Hospital details"><EmptyState>{hospitalError || 'This hospital is not available.'}</EmptyState></ScreenContainer>;
  const availableDoctors = doctorList.filter((doctor) => doctor.hospitalId === hospital.id);
  return (
    <ScreenContainer title="Hospital details" subtitle={hospital.city + ', Sri Lanka'}>
      <View style={[styles.hospitalBanner, { backgroundColor: hospital.color }]}>
        <AppIcon name="hospitals" size={50} />
        <Text style={styles.cardTitle}>{hospital.name}</Text>
      </View>
      {hospitalError || doctorError ? <ErrorMessage>{hospitalError || doctorError}</ErrorMessage> : null}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{hospital.name}</Text>
        <Text style={styles.cardCopy}>{hospital.address}</Text>
        <Text style={styles.cardCopy}>{hospital.phone}</Text>
      </View>
      <SectionHeading title="Available specialists" />
      {availableDoctors.map((doctor) => <DoctorCard key={doctor.id} doctor={doctor} onPress={() => router.push({ pathname: '/doctor/[id]', params: { id: doctor.id } })} />)}
      <SectionHeading title="Services" />
      <View style={styles.card}>{hospital.services.map((service) => <Text style={styles.listLine} key={service}>•  {service}</Text>)}</View>
      <AppButton onPress={() => router.push('/services')}>View Healthcare Services</AppButton>
      <DemoNotice />
    </ScreenContainer>
  );
}

export function ServicesPage() {
  const { items: serviceList, error } = useHealthcareServices();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All services');
  const choices = ['All services', 'Lab tests', 'Packages'];
  const results = serviceList.filter((service) =>
    (category === 'All services' || service.category.toLowerCase().includes(category === 'Packages' ? 'package' : 'lab'))
    && `${service.name} ${service.description}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <ScreenContainer title="Healthcare services" subtitle="Explore lab tests and health packages.">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Search services" />
      <View style={styles.pillGroup}>{choices.map((choice) => <Chip key={choice} label={choice} selected={category === choice} onPress={() => setCategory(choice)} />)}</View>
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      {results.map((service) => <ServiceCard key={service.id} service={service} onBook={() => router.push({ pathname: '/booking/new', params: { serviceId: service.id } })} />)}
      {!results.length ? <EmptyState>No services match your search.</EmptyState> : null}
      <View style={styles.infoPanel}>
        <Text style={styles.cardTitle}>Find service availability</Text>
        <Text style={styles.cardCopy}>Select a hospital and a suitable slot to request this demo service.</Text>
      </View>
      <DemoNotice />
    </ScreenContainer>
  );
}

export function BookingPage() {
  const params = useLocalSearchParams<{ doctorId?: string; serviceId?: string; appointmentId?: string; time?: string }>();
  const { appointments, bookAppointment } = useApp();
  const { items: doctorList } = useDoctors();
  const doctor: Doctor | undefined = doctorList.find((entry) => entry.id === params.doctorId);
  const { items: serviceList } = useHealthcareServices();
  const service: HealthService | undefined = serviceList.find((entry) => entry.id === params.serviceId);
  const existing: Appointment | undefined = appointments.find((entry) => entry.id === params.appointmentId);
  const itemName = doctor?.name ?? service?.name ?? existing?.doctorName ?? 'Dr. N. Perera';
  const location = doctor?.hospital ?? existing?.hospital ?? 'Central Medical Centre';
  const fee = doctor?.fee ?? service?.price ?? existing?.fee ?? 2000;
  const [selectedDate, setSelectedDate] = useState(existing?.date ?? availableDates()[0].value);
  const [selectedTime, setSelectedTime] = useState(params.time ?? existing?.time ?? appointmentTimes[1]);
  const [consultationType, setConsultationType] = useState<'In-person' | 'Online'>(existing?.consultationType ?? 'In-person');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setError('');
    setBusy(true);
    try {
      const appointmentId = await bookAppointment({
        doctorId: doctor?.id ?? existing?.doctorId ?? params.doctorId,
        serviceId: service?.id ?? existing?.serviceId ?? params.serviceId,
        doctorName: service ? service.name : itemName,
        specialty: service?.category ?? doctor?.specialty ?? existing?.specialty ?? 'General Medicine',
        hospital: location,
        fee,
        date: selectedDate,
        time: selectedTime,
        consultationType,
      }, existing?.id);
      router.replace({ pathname: '/booking/confirmed', params: { id: appointmentId } });
    } catch (reason) {
      setError(errorMessage(reason, 'This time could not be booked. Please choose another available slot.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer title={existing ? 'Reschedule appointment' : 'Book appointment'} subtitle={`${itemName} · ${location}`}>
      <SectionHeading title="Select date" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>
        {availableDates().map((day) => <ChoiceCard key={day.value} label={day.label} value={day.date} selected={selectedDate === day.value} onPress={() => setSelectedDate(day.value)} />)}
      </ScrollView>
      <SectionHeading title="Available times" />
      <View style={styles.pillGroup}>{appointmentTimes.map((time) => <Chip key={time} label={time} selected={selectedTime === time} onPress={() => setSelectedTime(time)} />)}</View>
      <SectionHeading title="Consultation type" />
      <View style={styles.consultationRow}>
        {(['In-person', 'Online'] as const).map((type) => <ChoiceButton key={type} title={type} selected={consultationType === type} icon={type === 'Online' ? 'video' : 'pin'} onPress={() => setConsultationType(type)} />)}
      </View>
      <SectionHeading title="Booking summary" />
      <View style={styles.card}>
        <SummaryLine label="Doctor / service" value={itemName} />
        <SummaryLine label="Date" value={formatDate(selectedDate)} />
        <SummaryLine label="Time" value={selectedTime} />
        <SummaryLine label="Consultation" value={consultationType} />
        <SummaryLine label="Fee" value={`LKR ${fee.toLocaleString()}`} />
      </View>
      <Text style={styles.caption}>No payment is collected. Booking is a demonstration unless Firebase and the trusted booking backend are configured.</Text>
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      <AppButton onPress={() => void confirm()} loading={busy}>{existing ? 'Confirm Reschedule' : 'Confirm Appointment'}</AppButton>
    </ScreenContainer>
  );
}

export function AppointmentsPage() {
  const [tab, setTab] = useState<'Upcoming' | 'History'>('Upcoming');
  const { appointments } = useApp();
  const now = new Date().toISOString().slice(0, 10);
  const items = appointments.filter((appointment) => {
    if (tab === 'Upcoming') return appointment.status === 'Confirmed' && appointment.date >= now;
    return appointment.status !== 'Confirmed' || appointment.date < now;
  });
  return (
    <ScreenContainer title="My appointments" subtitle="View and manage your bookings.">
      <View style={styles.segmentRow}>
        {(['Upcoming', 'History'] as const).map((value) => <Segment key={value} selected={tab === value} onPress={() => setTab(value)}>{value}</Segment>)}
      </View>
      {items.length ? items.map((appointment) => (
        <AppointmentCard
          key={appointment.id}
          appointment={appointment}
          onReschedule={() => router.push({
            pathname: '/booking/new',
            params: { doctorId: appointment.doctorId, serviceId: appointment.serviceId, appointmentId: appointment.id },
          })}
          onCancel={() => router.push({ pathname: '/booking/cancel/[id]', params: { id: appointment.id } })}
        />
      )) : <EmptyState>{tab === 'Upcoming' ? 'No upcoming appointments. Explore doctors to book a visit.' : 'Your previous appointments will appear here.'}</EmptyState>}
      {tab === 'History' ? <SectionHeading title="Previous appointments" /> : null}
      <DemoNotice />
    </ScreenContainer>
  );
}

export function NotificationsPage() {
  const { notifications, user } = useApp();
  return (
    <ScreenContainer title="Notifications" subtitle="Important updates about your care.">
      {notifications.map((notice) => (
        <View key={notice.id} style={styles.noticeCard}>
          <View style={[styles.noticeIcon, { backgroundColor: notice.color + '18' }]}><AppIcon name={notice.icon} color={notice.color} size={25} /></View>
          <View style={styles.noticeCopy}>
            <Text style={styles.cardTitle}>{notice.title}</Text>
            <Text style={styles.cardCopy}>{notice.message}</Text>
          </View>
        </View>
      ))}
      <Text style={styles.caption}>In-app {user?.mode === 'demo' ? 'demo ' : ''}notifications. Push notifications are not configured.</Text>
    </ScreenContainer>
  );
}

export function ProfilePage() {
  const { user, signOut } = useApp();
  const [error, setError] = useState('');
  async function logout() {
    setError('');
    try {
      await signOut();
      router.replace('/');
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to log out.'));
    }
  }
  return (
    <ScreenContainer title="My profile" subtitle="Manage your personal information.">
      <View style={styles.profileHero}>
        <View style={styles.profileAvatar}><AppIcon name="profile" size={32} color={Colors.primary} /></View>
        <View style={styles.profileCopy}>
          <Text style={styles.cardTitle}>{user?.name ?? 'Patient Account'}</Text>
          <Text style={styles.cardCopy}>{user?.email}</Text>
          <Text style={styles.modeLabel}>{user?.mode === 'demo' ? 'Demo patient account' : 'Firebase patient account'}</Text>
        </View>
      </View>
      <ProfileRow icon="profile" label="Personal details" onPress={() => router.push('/profile/edit')} />
      <ProfileRow icon="document" label="Medical history" onPress={() => router.push('/medical-history')} />
      <ProfileRow icon="calendar" label="Appointment history" onPress={() => router.push('/bookings')} />
      <ProfileRow icon="bell" label="Notifications" onPress={() => router.push('/alerts')} />
      <ProfileRow icon="help" label="Help & support" onPress={() => router.push('/support')} />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      <ProfileRow icon="logout" label="Log out" destructive onPress={() => void logout()} />
      <Text style={styles.caption}>MediConnect is a student project. Demo data is fictional and not medical advice.</Text>
    </ScreenContainer>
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
    if (name.trim().length < 2) {
      setMessage('Enter your full name.');
      return;
    }
    setBusy(true);
    try {
      await updateProfile({ name: name.trim(), phone: phone.trim() });
      setMessage('Your personal details were updated.');
    } catch (reason) {
      setMessage(errorMessage(reason, 'Unable to update your details.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Personal details" subtitle="Keep your contact information up to date.">
      <AppInput label="Full name" value={name} onChangeText={setName} placeholder="Your full name" autoCapitalize="words" />
      <AppInput label="Email address" value={user?.email ?? ''} onChangeText={() => undefined} placeholder="Email" editable={false} />
      <Text style={styles.caption}>Email address is managed by your sign-in provider.</Text>
      <AppInput label="Phone number" value={phone} onChangeText={setPhone} placeholder="+94 7X XXX XXXX" keyboardType="phone-pad" />
      {message ? <Text style={styles.cardCopy}>{message}</Text> : null}
      <AppButton onPress={() => void save()} loading={busy}>Save Changes</AppButton>
    </ScreenContainer>
  );
}

export function MedicalHistoryPage() {
  const { medicalRecords, addRecord, removeRecord } = useApp();
  const [adding, setAdding] = useState(false);
  const [category, setCategory] = useState('Medical conditions');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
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
      setError(errorMessage(reason, 'Unable to save this record.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Medical history" subtitle="Your personal health records.">
      <View style={styles.infoPanel}>
        <Text style={styles.cardTitle}>Private information</Text>
        <Text style={styles.cardCopy}>Only your authorised account can view these records. Demo records stay on this device.</Text>
      </View>
      <SectionHeading title="Recorded health information" />
      {medicalRecords.map((record) => (
        <View key={record.id} style={styles.recordCard}>
          <View style={styles.recordIcon}><AppIcon name={record.category === 'Allergies' ? 'water' : 'document'} size={23} /></View>
          <View style={styles.noticeCopy}>
            <Text style={styles.cardTitle}>{record.title}</Text>
            <Text style={styles.cardCopy}>{record.details || 'No records added'}</Text>
          </View>
          {record.details ? <Pressable onPress={() => {
            void removeRecord(record.id).catch((reason: unknown) => setError(errorMessage(reason, 'Unable to remove this record.')));
          }}><Text style={styles.deleteAction}>Remove</Text></Pressable> : null}
        </View>
      ))}
      {adding ? (
        <View style={styles.formCard}>
          <Text style={styles.cardTitle}>Add a health record</Text>
          <View style={styles.pillGroup}>
            {['Allergies', 'Medical conditions', 'Clinical notes'].map((value) => <Chip key={value} label={value} selected={category === value} onPress={() => setCategory(value)} />)}
          </View>
          <AppInput label="Details" value={details} onChangeText={setDetails} placeholder="Enter a brief note" multiline />
          {error ? <ErrorMessage>{error}</ErrorMessage> : null}
          <View style={styles.actionsRow}>
            <View style={styles.flexAction}><AppButton variant="secondary" onPress={() => setAdding(false)}>Cancel</AppButton></View>
            <View style={styles.flexAction}><AppButton onPress={() => void save()} loading={busy}>Save record</AppButton></View>
          </View>
        </View>
      ) : <AppButton compact onPress={() => setAdding(true)}>Add record</AppButton>}
      <DemoNotice />
    </ScreenContainer>
  );
}

export function WellnessPage() {
  const tips = [
    { title: 'Healthy eating', copy: 'Simple nutrition suggestions', icon: 'leaf' },
    { title: 'Exercise and wellbeing', copy: 'Build a healthy daily routine', icon: 'heart-pulse' },
    { title: 'Seasonal awareness', copy: 'Learn about common health concerns', icon: 'heart' },
  ];
  return (
    <ScreenContainer title="Health and wellness" subtitle="Helpful information for everyday care.">
      <View style={styles.wellnessHero}>
        <Text style={styles.wellnessTitle}>Stay hydrated</Text>
        <Text style={styles.wellnessCopy}>Drink water regularly throughout the day to support good health.</Text>
      </View>
      <SectionHeading title="Explore health topics" />
      {tips.map((tip) => <View style={styles.noticeCard} key={tip.title}>
        <View style={styles.recordIcon}><AppIcon name={tip.icon} color={Colors.cyan} size={23} /></View>
        <View style={styles.noticeCopy}><Text style={styles.cardTitle}>{tip.title}</Text><Text style={styles.cardCopy}>{tip.copy}</Text></View>
      </View>)}
      <Text style={styles.caption}>General wellness information only. It is not a substitute for professional medical advice.</Text>
    </ScreenContainer>
  );
}

export function SupportPage() {
  const { user, sendSupportRequest } = useApp();
  const [expanded, setExpanded] = useState<number | null>(null);
  const [contacting, setContacting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const faqs = [
    ['How do I book an appointment?', 'Choose a doctor or service, select a date and time, then review and confirm the booking.'],
    ['Can I reschedule a booking?', 'Yes. Open My appointments, choose Reschedule and select a new available date and time.'],
    ['How do reminders work?', 'Appointment reminders are shown in the in-app notifications area in this demo.'],
  ];
  async function submit() {
    setError('');
    if (message.trim().length < 5) {
      setError('Please enter a little more detail about your question.');
      return;
    }
    setBusy(true);
    try {
      await sendSupportRequest(message);
      router.push('/support/confirmed');
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to send your support request.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Health and support" subtitle="Useful information when you need it.">
      <View style={styles.infoPanel}>
        <Text style={styles.cardTitle}>Wellness tips</Text>
        <Text style={styles.cardCopy}>Practical advice for everyday health.</Text>
        <AppButton compact onPress={() => router.push('/wellness')}>Explore</AppButton>
      </View>
      <SectionHeading title="Frequently asked questions" />
      {faqs.map(([question, answer], index) => (
        <Pressable key={question} onPress={() => setExpanded(expanded === index ? null : index)} style={styles.faqCard}>
          <View style={styles.between}>
            <Text style={styles.faqQuestion}>{question}</Text>
            <Text style={styles.faqPlus}>{expanded === index ? '−' : '+'}</Text>
          </View>
          {expanded === index ? <Text style={styles.cardCopy}>{answer}</Text> : null}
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
      ) : <Pressable style={styles.card} onPress={() => setContacting(true)}>
        <Text style={styles.cardTitle}>Contact customer support</Text>
        <Text style={styles.cardCopy}>Send a question about your booking.</Text>
      </Pressable>}
      <DemoNotice />
    </ScreenContainer>
  );
}

export function BookingConfirmedPage() {
  const params = useLocalSearchParams<{ id?: string }>();
  const { appointments } = useApp();
  const appointment = appointments.find((entry) => entry.id === params.id);
  return (
    <ScreenContainer scroll={false}>
      <View style={styles.confirmHeader}><Text style={styles.confirmBrand}>MediConnect</Text></View>
      <View style={styles.confirmContent}>
        <View style={styles.successCircle}><AppIcon name="check" color={Colors.green} size={34} /></View>
        <Text style={styles.pageTitle}>Appointment confirmed</Text>
        <Text style={styles.subtitle}>Your booking is saved in {appointment?.patientId.startsWith('demo-') ? 'Demo Mode' : 'your account'}.</Text>
        {appointment ? <Text style={styles.subtitle}>{formatDate(appointment.date)} · {appointment.time} · {appointment.consultationType}</Text> : null}
        <Text style={styles.caption}>This is not a real healthcare booking. No payment has been taken.</Text>
      </View>
      <View style={styles.confirmActions}>
        <AppButton onPress={() => router.replace('/bookings')}>View My Appointments</AppButton>
        <AppButton variant="secondary" onPress={() => router.replace('/(tabs)')}>Back to Home</AppButton>
      </View>
    </ScreenContainer>
  );
}

export function CancelAppointmentPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { appointments, cancelAppointment } = useApp();
  const appointment = appointments.find((entry) => entry.id === id);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function confirm() {
    if (!appointment) {
      setError('This appointment could not be found.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await cancelAppointment(appointment.id);
      router.replace('/bookings');
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to cancel this appointment.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer scroll={false}>
      <View style={styles.confirmHeader}><Text style={styles.confirmBrand}>MediConnect</Text></View>
      <View style={styles.confirmContent}>
        <View style={styles.cancelCircle}><AppIcon name="close" color={Colors.red} size={34} /></View>
        <Text style={styles.pageTitle}>Cancel appointment?</Text>
        <Text style={styles.subtitle}>This will mark the selected booking as cancelled in this {appointment?.patientId.startsWith('demo-') ? 'demo' : 'patient'} account.</Text>
        {appointment ? <Text style={styles.bodyText}>{appointment.doctorName} · {formatDate(appointment.date)} · {appointment.time}</Text> : null}
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
      </View>
      <View style={styles.confirmActions}>
        <AppButton variant="danger" onPress={() => void confirm()} loading={busy}>Confirm Cancellation</AppButton>
        <AppButton variant="secondary" onPress={() => router.back()}>Keep Appointment</AppButton>
      </View>
    </ScreenContainer>
  );
}

export function SupportConfirmedPage() {
  return (
    <ScreenContainer scroll={false}>
      <View style={styles.confirmHeader}><Text style={styles.confirmBrand}>MediConnect</Text></View>
      <View style={styles.confirmContent}>
        <View style={styles.successCircle}><AppIcon name="check" color={Colors.green} size={34} /></View>
        <Text style={styles.pageTitle}>Request received</Text>
        <Text style={styles.subtitle}>Your support message has been received in this demo.</Text>
        <Text style={styles.caption}>Demo support requests are not monitored by a care team.</Text>
      </View>
      <View style={styles.confirmActions}>
        <AppButton onPress={() => router.replace('/(tabs)')}>Back to Home</AppButton>
        <AppButton variant="secondary" onPress={() => router.replace('/support')}>View FAQs</AppButton>
      </View>
    </ScreenContainer>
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
      <AppIcon name="search" size={18} />
      <TextInputShim value={value} onChangeText={onChangeText} placeholder={placeholder} onSubmit={onSubmit} />
    </View>
  );
}

function TextInputShim({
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
    <TextInput
      style={styles.searchInput}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={Colors.muted}
      returnKeyType="search"
      onSubmitEditing={onSubmit}
      autoCapitalize="none"
    />
  );
}

function Shortcut({ title, icon, onPress }: { title: string; icon: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.shortcut}>
      <View style={styles.shortcutIcon}><AppIcon name={icon} size={22} /></View>
      <Text style={styles.shortcutLabel}>{title}</Text>
    </Pressable>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected ? styles.chipSelected : undefined]}>
      <Text style={[styles.chipText, selected ? styles.chipTextSelected : undefined]}>{label}</Text>
    </Pressable>
  );
}

function HospitalCard({ hospital, onPress }: { hospital: Hospital; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.hospitalCard}>
      <View style={[styles.hospitalIcon, { backgroundColor: hospital.color }]}><AppIcon name="hospitals" size={26} /></View>
      <View style={styles.noticeCopy}>
        <Text style={styles.cardTitle}>{hospital.name}</Text>
        <Text style={styles.cardCopy}>{hospital.city} · {hospital.services.slice(0, 2).join(' and ')}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function ServiceCard({ service, onBook }: { service: HealthService; onBook: () => void }) {
  return (
    <Pressable onPress={onBook} style={styles.hospitalCard}>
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
  onPress,
}: {
  label: string;
  value: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.dateCard, selected ? styles.dateCardSelected : undefined]}>
      <Text style={[styles.dateLabel, selected ? styles.selectedText : undefined]}>{label}</Text>
      <Text style={[styles.dateValue, selected ? styles.selectedText : undefined]}>{value}</Text>
    </Pressable>
  );
}

function ChoiceButton({
  title,
  icon,
  selected,
  onPress,
}: {
  title: string;
  icon: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.choiceButton, selected ? styles.choiceSelected : undefined]}>
      <AppIcon name={icon} color={selected ? Colors.white : Colors.primary} size={20} />
      <Text style={[styles.choiceText, selected ? styles.selectedText : undefined]}>{title}</Text>
    </Pressable>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return <View style={styles.between}><Text style={styles.cardCopy}>{label}</Text><Text style={styles.summaryValue}>{value}</Text></View>;
}

function Segment({ children, selected, onPress }: { children: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.segment, selected ? styles.segmentSelected : undefined]}>
      <Text style={[styles.segmentText, selected ? styles.selectedText : undefined]}>{children}</Text>
    </Pressable>
  );
}

function ProfileRow({
  icon,
  label,
  onPress,
  destructive,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={styles.profileRow}>
      <AppIcon name={icon} color={destructive ? Colors.red : Colors.primary} size={19} />
      <Text style={[styles.profileRowText, destructive ? styles.destructive : undefined]}>{label}</Text>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function EmptyState({ children }: { children: string }) {
  return <View style={styles.emptyState}><Text style={styles.cardCopy}>{children}</Text></View>;
}

function DemoNotice() {
  return <Text style={styles.caption}>Demo information · Fictional data for demonstration only</Text>;
}

function ErrorMessage({ children }: { children: string }) {
  return <Text accessibilityRole="alert" style={styles.error}>{children}</Text>;
}

function availableDates() {
  return Array.from({ length: 5 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() + index + 1);
    const value = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
    return {
      value,
      label: date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
      date: String(date.getDate()),
    };
  });
}

function errorMessage(error: unknown, fallback: string) {
  if (
    typeof error === 'object'
    && error !== null
    && 'code' in error
    && error.code === 'auth/invalid-credential'
  ) {
    return 'Email or password is incorrect, or no account exists for this email. Create an account or reset your password, and make sure you are using the Firebase project configured for this app.';
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

const styles = StyleSheet.create({
  welcome: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: Spacing.five, paddingBottom: 56, justifyContent: 'space-between' },
  welcomeBrand: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 40 },
  welcomeLogo: { width: 136, height: 136, marginBottom: 18 },
  brandName: { color: Colors.navy, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: Colors.muted, fontSize: 15, lineHeight: 21 },
  welcomeActions: { width: '100%' },
  smallLogo: { width: 55, height: 55, marginBottom: 7 },
  loginLogo: { width: 190, height: 126 },
  loginBrand: { minHeight: 220, marginHorizontal: -20, marginTop: -16, paddingTop: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.paleBlue },
  form: { flex: 1, gap: Spacing.four },
  heading: { gap: 5, marginTop: 4, marginBottom: 8 },
  pageTitle: { color: Colors.navy, fontSize: 27, fontWeight: '700', letterSpacing: -0.5 },
  rightLink: { alignSelf: 'flex-end', marginTop: -6 },
  link: { color: Colors.primary, fontSize: 14, fontWeight: '700' },
  inlineLinks: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 6 },
  centerLink: { alignItems: 'center', paddingVertical: 6 },
  demoBox: { borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, borderRadius: Radius.medium, padding: Spacing.four, gap: Spacing.two, marginTop: 2 },
  demoTitle: { color: Colors.navy, fontWeight: '700', fontSize: 15 },
  demoCopy: { color: Colors.muted, fontSize: 12, lineHeight: 18 },
  caption: { color: Colors.muted, fontSize: 12, lineHeight: 17 },
  homeIntro: { gap: 2, marginBottom: 2 },
  homeTitle: { color: Colors.navy, fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  search: { minHeight: 52, borderRadius: Radius.small, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 },
  searchInput: { flex: 1, paddingVertical: 0, color: Colors.ink, fontSize: 14 },
  heroCard: { minHeight: 136, backgroundColor: Colors.navy, borderRadius: Radius.medium, padding: Spacing.four, gap: 7, justifyContent: 'center' },
  heroTitle: { color: Colors.white, fontSize: 20, fontWeight: '700' },
  heroCopy: { color: Colors.white, fontSize: 14 },
  shortcutRow: { flexDirection: 'row', gap: 8 },
  shortcut: { flex: 1, minHeight: 90, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.medium, paddingVertical: 8 },
  shortcutIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: Colors.paleBlue, alignItems: 'center', justifyContent: 'center' },
  shortcutLabel: { color: Colors.ink, fontSize: 11, fontWeight: '600', textAlign: 'center' },
  tipCard: { backgroundColor: Colors.paleBlue, borderRadius: Radius.medium, padding: Spacing.four, gap: 7 },
  card: { backgroundColor: Colors.white, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border, padding: Spacing.four, gap: Spacing.two },
  cardTitle: { color: Colors.ink, fontSize: 16, fontWeight: '700' },
  cardCopy: { color: Colors.muted, fontSize: 14, lineHeight: 20 },
  bodyText: { color: Colors.muted, fontSize: 15, lineHeight: 22 },
  chipRow: { flexDirection: 'row', gap: 8, paddingRight: 20 },
  pillGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, justifyContent: 'center', alignItems: 'center' },
  chipSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { color: Colors.navy, fontSize: 13, fontWeight: '600' },
  chipTextSelected: { color: Colors.white },
  doctorHero: { alignItems: 'center', padding: Spacing.four, backgroundColor: Colors.paleBlue, borderRadius: Radius.medium, gap: 7 },
  doctorAvatarLarge: { width: 96, height: 96, borderRadius: 48 },
  doctorNameLarge: { color: Colors.navy, fontSize: 21, fontWeight: '700' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  hospitalCard: { minHeight: 90, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, padding: Spacing.three },
  hospitalIcon: { width: 54, height: 54, borderRadius: 17, backgroundColor: Colors.paleBlue, alignItems: 'center', justifyContent: 'center' },
  noticeCopy: { flex: 1, gap: 5 },
  chevron: { color: Colors.navy, fontSize: 25, marginLeft: 3 },
  hospitalBanner: { minHeight: 160, borderRadius: Radius.medium, alignItems: 'center', justifyContent: 'center', gap: 12 },
  listLine: { color: Colors.ink, fontSize: 14, lineHeight: 22 },
  dateRow: { gap: 8, paddingRight: 20 },
  dateCard: { width: 74, height: 84, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.small },
  dateCardSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dateLabel: { color: Colors.navy, fontSize: 11, fontWeight: '700' },
  dateValue: { color: Colors.navy, fontSize: 20, fontWeight: '700' },
  selectedText: { color: Colors.white },
  consultationRow: { flexDirection: 'row', gap: 12 },
  choiceButton: { flex: 1, minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.small },
  choiceSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  choiceText: { color: Colors.navy, fontSize: 14, fontWeight: '700' },
  summaryValue: { color: Colors.ink, fontSize: 14, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  segmentRow: { flexDirection: 'row', gap: 10 },
  segment: { flex: 1, minHeight: 42, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  segmentText: { color: Colors.navy, fontSize: 14, fontWeight: '700' },
  noticeCard: { minHeight: 88, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, backgroundColor: Colors.white, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border },
  noticeIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  profileHero: { minHeight: 112, flexDirection: 'row', alignItems: 'center', gap: Spacing.four, padding: Spacing.four, backgroundColor: Colors.paleBlue, borderRadius: Radius.medium },
  profileAvatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' },
  profileCopy: { flex: 1, gap: 5 },
  modeLabel: { color: Colors.primary, fontSize: 12, fontWeight: '700' },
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
  faqCard: { gap: 10, padding: Spacing.four, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  faqQuestion: { flex: 1, color: Colors.ink, fontSize: 14, fontWeight: '600' },
  faqPlus: { color: Colors.navy, fontSize: 20, fontWeight: '700' },
  infoPanel: { gap: 8, padding: Spacing.four, borderRadius: Radius.medium, backgroundColor: Colors.paleBlue },
  infoText: { color: Colors.muted, fontSize: 14, lineHeight: 20 },
  emptyState: { padding: Spacing.four, borderRadius: Radius.medium, backgroundColor: Colors.white, borderColor: Colors.border, borderWidth: 1 },
  error: { color: Colors.red, fontSize: 13, lineHeight: 18 },
  deleteAction: { color: Colors.red, fontSize: 12, fontWeight: '700' },
  confirmHeader: { minHeight: 92, marginHorizontal: -20, marginTop: -16, paddingHorizontal: 24, paddingTop: 16, backgroundColor: Colors.paleBlue, justifyContent: 'flex-start' },
  confirmBrand: { color: Colors.navy, fontSize: 18, fontWeight: '700' },
  confirmContent: { flex: 1, justifyContent: 'center', alignItems: 'flex-start', gap: 16 },
  successCircle: { width: 100, height: 100, borderRadius: 50, backgroundColor: '#DDF1E8', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 20 },
  cancelCircle: { width: 100, height: 100, borderRadius: 50, backgroundColor: '#F8E7E8', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 20 },
  confirmActions: { gap: 12, paddingBottom: 8 },
});
