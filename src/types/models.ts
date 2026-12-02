export type AppUser = {
  uid: string;
  name: string;
  email: string;
  phone: string;
  mode: 'demo' | 'firebase';
};

export type CatalogRecord = {
  id: string;
  order?: number;
  isActive?: boolean;
};

export type Doctor = CatalogRecord & {
  name: string;
  specialty: string;
  qualification: string;
  hospitalId: string;
  hospital: string;
  fee: number;
  bio: string;
  imageKey?: string;
  imageUrl?: string;
};

export type Hospital = CatalogRecord & {
  name: string;
  city: string;
  address: string;
  phone: string;
  services: string[];
  color: string;
  imageUrl?: string;
};

export type HealthService = CatalogRecord & {
  name: string;
  category: 'Lab test' | 'Health package';
  price: number;
  description: string;
};

export type HealthTip = CatalogRecord & {
  title: string;
  copy: string;
  icon: string;
  featured?: boolean;
  featuredOnHome?: boolean;
};

export type FAQ = CatalogRecord & {
  question: string;
  answer: string;
};

export type AppointmentStatus = 'Confirmed' | 'Cancelled' | 'Completed';
export type ConsultationType = 'In-person' | 'Online';

export type ServiceBookingStatus = 'Requested' | 'Cancelled';
export type ServiceBookingSession = 'Morning' | 'Afternoon';

export type ServiceBookingSettings = {
  bookingWindowDays: number;
  timezone: string;
  active: boolean;
  morningTime: string;
  afternoonTime: string;
};

export type ServiceBooking = {
  id: string;
  patientId: string;
  serviceId: string;
  serviceName: string;
  serviceCategory: HealthService['category'];
  date: string;
  time: string;
  session?: ServiceBookingSession;
  timezone: string;
  price: number;
  status: ServiceBookingStatus;
  createdAt: string;
  updatedAt: string;
};

export type Appointment = {
  id: string;
  patientId: string;
  doctorId?: string;
  serviceId?: string;
  hospitalId?: string;
  slotId?: string;
  reservationId?: string;
  timeZone?: string;
  doctorName: string;
  specialty: string;
  hospital: string;
  date: string;
  time: string;
  consultationType: ConsultationType;
  fee: number;
  status: AppointmentStatus;
  createdAt: string;
  startsAt?: number;
  endsAt?: number;
  hiddenFromHistoryAt?: string;
  updatedAt?: string;
  cancelledAt?: string;
};

export type AppointmentSlot = {
  id: string;
  date: string;
  time: string;
  timeZone: 'Asia/Colombo';
  startsAt: number;
  endsAt: number;
  consultationTypes: ConsultationType[];
};

export type DoctorSchedule = {
  doctorId: string;
  active: boolean;
  schedule: Record<string, string[]>;
};

export type MedicalRecord = {
  id: string;
  category: string;
  title: string;
  details: string;
  updatedAt: string;
};

export type AppNotification = {
  id: string;
  appointmentId?: string;
  title: string;
  message: string;
  icon: string;
  color: string;
  createdAt: string;
  isRead?: boolean;
};
