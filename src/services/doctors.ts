import { where } from 'firebase/firestore';

import { watchCatalog, watchCatalogEntry, type CatalogReader } from '@/services/catalog';
import type { Doctor, Hospital } from '@/types/models';

const readDoctor: CatalogReader<Doctor> = (data, reportInvalid) => {
  const { name, specialty, hospitalId, fee } = data;
  if (typeof name !== 'string') {
    reportInvalid?.({ field: 'name', expected: 'String', actual: name, reason: 'Required doctor name must be a string.' });
    return null;
  }
  if (typeof specialty !== 'string') {
    reportInvalid?.({ field: 'specialty', expected: 'String', actual: specialty, reason: 'Required doctor specialty must be a string.' });
    return null;
  }
  if (typeof hospitalId !== 'string') {
    reportInvalid?.({ field: 'hospitalId', expected: 'String', actual: hospitalId, reason: 'Required hospital ID must be a string.' });
    return null;
  }
  if (typeof fee !== 'number' || !Number.isFinite(fee) || fee < 0) {
    reportInvalid?.({ field: 'fee', expected: 'Finite non-negative Number', actual: fee, reason: 'Required fee must be a finite non-negative number.' });
    return null;
  }

  const imageKey = data.imageKey ?? data.profileImageKey;
  return {
    name, specialty, hospitalId, fee,
    hospital: typeof data.hospital === 'string' ? data.hospital : '',
    qualification: typeof data.qualification === 'string' ? data.qualification : '',
    bio: typeof data.bio === 'string' ? data.bio : '',
    imageKey: typeof imageKey === 'string' ? imageKey : undefined,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
  };
};

export const watchDoctors = watchCatalog('doctors', readDoctor);
export const watchDoctor = (id: string) => watchCatalogEntry('doctors', id, readDoctor);
export const watchHospitalDoctors = (id: string) => watchCatalog('doctors', readDoctor, where('hospitalId', '==', id));

export function resolveDoctorHospitals(doctors: Doctor[], hospitals: Hospital[]) {
  const hospitalNames = new Map(hospitals.map((hospital) => [hospital.id, hospital.name]));
  return doctors.map((doctor) => ({ ...doctor, hospital: hospitalNames.get(doctor.hospitalId) ?? doctor.hospital }));
}
