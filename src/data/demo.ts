import type {
  AppNotification,
  Appointment,
  Doctor,
  HealthService,
  Hospital,
  MedicalRecord,
} from '@/types/models';

export const demoPatient = {
  uid: 'demo-patient-01',
  name: 'Alex Morgan',
  email: 'patient@example.com',
  phone: '+94 77 123 4567',
};

export const doctors: Doctor[] = [
  {
    id: 'dr-n-perera',
    name: 'Dr. N. Perera',
    specialty: 'General Medicine',
    qualification: 'MBBS · Experienced general practitioner',
    hospitalId: 'central-medical',
    hospital: 'Central Medical Centre',
    fee: 2000,
    bio: 'A caring general practitioner focused on preventive care and helping patients make confident decisions about their health.',
    profileImage: require('@/assets/doctors/dr-n-perera.png'),
  },
  {
    id: 'dr-a-fernando',
    name: 'Dr. A. Fernando',
    specialty: 'Cardiology',
    qualification: 'MBBS, MD · Consultant cardiologist',
    hospitalId: 'lakeside-clinic',
    hospital: 'Lakeside Health Clinic',
    fee: 3500,
    bio: 'A cardiology consultant supporting patients with heart health, risk assessment and ongoing care.',
    profileImage: require('@/assets/doctors/dr-a-fernando.png'),
  },
  {
    id: 'dr-s-jayasinghe',
    name: 'Dr. S. Jayasinghe',
    specialty: 'Dermatology',
    qualification: 'MBBS, MD · Specialist dermatologist',
    hospitalId: 'central-medical',
    hospital: 'Central Medical Centre',
    fee: 2800,
    bio: 'A dermatologist with a patient-first approach to common skin, hair and nail concerns.',
    profileImage: require('@/assets/doctors/dr-s-jayasinghe.png'),
  },
  {
    id: 'dr-r-silva',
    name: 'Dr. R. Silva',
    specialty: 'Paediatrics',
    qualification: 'MBBS, DCH · Child health specialist',
    hospitalId: 'coastal-family',
    hospital: 'Coastal Family Clinic',
    fee: 2400,
    bio: 'A paediatrician providing friendly, practical care for children and their families.',
    profileImage: require('@/assets/doctors/dr-r-silva.png'),
  },
];

export const hospitals: Hospital[] = [
  {
    id: 'central-medical',
    name: 'Central Medical Centre',
    city: 'Colombo',
    address: '18 Ward Place, Colombo 07, Sri Lanka',
    phone: '+94 11 234 5678',
    services: ['Doctors', 'Lab tests', 'Health packages'],
    color: '#E5F0FF',
  },
  {
    id: 'lakeside-clinic',
    name: 'Lakeside Health Clinic',
    city: 'Colombo',
    address: '42 Gregory Road, Colombo 07, Sri Lanka',
    phone: '+94 11 245 6789',
    services: ['General consultations', 'Cardiology', 'Lab tests'],
    color: '#E6F5F2',
  },
  {
    id: 'coastal-family',
    name: 'Coastal Family Clinic',
    city: 'Galle',
    address: '7 Lighthouse Street, Galle, Sri Lanka',
    phone: '+94 91 223 4567',
    services: ['Family healthcare', 'Paediatrics', 'Health packages'],
    color: '#FFF2E5',
  },
];

export const healthServices: HealthService[] = [
  {
    id: 'complete-blood-count',
    name: 'Complete blood count',
    category: 'Lab test',
    price: 1500,
    description: 'A common blood test that measures cells in your blood.',
  },
  {
    id: 'blood-glucose',
    name: 'Blood glucose test',
    category: 'Lab test',
    price: 800,
    description: 'A test that measures the amount of glucose in your blood.',
  },
  {
    id: 'basic-screening',
    name: 'Basic health screening',
    category: 'Health package',
    price: 6000,
    description: 'A routine health screening package for general wellbeing.',
  },
];

export const demoAppointments: Appointment[] = [
  {
    id: 'demo-appt-upcoming',
    patientId: demoPatient.uid,
    doctorId: 'dr-n-perera',
    doctorName: 'Dr. N. Perera',
    specialty: 'General Medicine',
    hospital: 'Central Medical Centre',
    date: '2026-11-24',
    time: '10:30 AM',
    consultationType: 'In-person',
    fee: 2000,
    status: 'Confirmed',
    createdAt: '2026-11-20T00:00:00.000Z',
  },
  {
    id: 'demo-appt-completed',
    patientId: demoPatient.uid,
    doctorId: 'dr-a-fernando',
    doctorName: 'Dr. A. Fernando',
    specialty: 'Cardiology',
    hospital: 'Lakeside Health Clinic',
    date: '2026-10-12',
    time: '09:00 AM',
    consultationType: 'In-person',
    fee: 3500,
    status: 'Completed',
    createdAt: '2026-10-01T00:00:00.000Z',
  },
];

export const demoNotifications: AppNotification[] = [
  {
    id: 'notice-confirmation',
    title: 'Booking confirmed',
    message: '24 Nov · Appointment with Dr. N. Perera',
    icon: 'calendar-check',
    color: '#1976D2',
    createdAt: '2026-11-20T00:00:00.000Z',
  },
  {
    id: 'notice-reminder',
    title: 'Appointment reminder',
    message: 'Your consultation is coming up soon.',
    icon: 'bell',
    color: '#1976D2',
    createdAt: '2026-11-19T00:00:00.000Z',
  },
  {
    id: 'notice-wellness',
    title: 'Seasonal health advice',
    message: 'Read our latest wellness guidance.',
    icon: 'heart-pulse',
    color: '#19B8D7',
    createdAt: '2026-11-17T00:00:00.000Z',
  },
];

export const demoMedicalRecords: MedicalRecord[] = [
  { id: 'allergies', category: 'Allergies', title: 'Allergies', details: '', updatedAt: '' },
  { id: 'conditions', category: 'Medical conditions', title: 'Medical conditions', details: '', updatedAt: '' },
  { id: 'notes', category: 'Clinical notes', title: 'Clinical notes', details: '', updatedAt: '' },
];

export const appointmentTimes = ['09:00 AM', '10:30 AM', '01:00 PM', '02:30 PM'];
