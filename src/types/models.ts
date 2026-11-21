export type AppUser = {
  uid: string;
  name: string;
  email: string;
  phone: string;
  mode: 'demo' | 'firebase';
};

export type Doctor = {
  id: string;
  name: string;
  specialty: string;
  qualification: string;
  hospitalId: string;
  hospital: string;
  fee: number;
  bio: string;
  profileImage: number;
};

export type Hospital = {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  services: string[];
  color: string;
};

export type HealthService = {
  id: string;
  name: string;
  category: 'Lab test' | 'Health package';
  price: number;
  description: string;
};

export type AppointmentStatus = 'Confirmed' | 'Cancelled' | 'Completed';

export type Appointment = {
  id: string;
  patientId: string;
  doctorId?: string;
  serviceId?: string;
  doctorName: string;
  specialty: string;
  hospital: string;
  date: string;
  time: string;
  consultationType: 'In-person' | 'Online';
  fee: number;
  status: AppointmentStatus;
  createdAt: string;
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
  title: string;
  message: string;
  icon: string;
  color: string;
  createdAt: string;
};
