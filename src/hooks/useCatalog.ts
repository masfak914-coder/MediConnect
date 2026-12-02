import { useMemo } from 'react';

import { useFirestoreRead } from '@/hooks/useFirestoreRead';
import type { CatalogListener } from '@/services/catalog';
import { watchFaqs, watchHealthTips } from '@/services/content';
import { watchDoctor, watchDoctors, watchHospitalDoctors } from '@/services/doctors';
import { watchHealthcareService, watchHealthcareServices } from '@/services/healthcareServices';
import { watchHospital, watchHospitals } from '@/services/hospitals';

const emptyList: never[] = [];

function useCatalogList<T>(source: string, listen: CatalogListener<T[]> | null) {
  const { value: items, ...status } = useFirestoreRead(source, listen, emptyList);
  return { items, ...status };
}

function useCatalogEntry<T>(source: string, id: string | undefined, watch: (id: string) => CatalogListener<T | null>) {
  const listen = useMemo(() => id ? watch(id) : null, [id, watch]);
  const { value: item, ...status } = useFirestoreRead(source, listen, null);
  return { item, ...status };
}

export const useDoctors = () => useCatalogList('doctors', watchDoctors);
export const useDoctor = (id?: string) => useCatalogEntry('doctors detail', id, watchDoctor);
export const useHospitals = () => useCatalogList('hospitals', watchHospitals);
export const useHospital = (id?: string) => useCatalogEntry('hospitals detail', id, watchHospital);
export const useHealthcareServices = () => useCatalogList('healthcareServices', watchHealthcareServices);
export const useHealthcareService = (id?: string) => useCatalogEntry('healthcareServices detail', id, watchHealthcareService);
export const useHealthTips = () => useCatalogList('healthTips', watchHealthTips);
export const useFaqs = () => useCatalogList('faqs', watchFaqs);

export function useHospitalDoctors(id?: string) {
  const listen = useMemo(() => id ? watchHospitalDoctors(id) : null, [id]);
  return useCatalogList('doctors by hospitalId', listen);
}
