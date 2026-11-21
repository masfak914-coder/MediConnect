import { useEffect, useState } from 'react';

import { doctors, healthServices, hospitals } from '@/data/demo';
import { listDoctors } from '@/services/doctors';
import { listHealthcareServices } from '@/services/healthcareServices';
import { listHospitals } from '@/services/hospitals';
import type { Doctor, HealthService, Hospital } from '@/types/models';

type CatalogState<T> = {
  items: T[];
  error: string;
};

function useCatalog<T>(
  load: () => Promise<T[]>,
  fallback: T[],
): CatalogState<T> {
  const [items, setItems] = useState(fallback);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    load()
      .then((result) => {
        if (active) setItems(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load healthcare information.');
      });
    return () => {
      active = false;
    };
  }, [load]);

  return { items, error };
}

export function useDoctors() {
  return useCatalog<Doctor>(listDoctors, doctors);
}

export function useHospitals() {
  return useCatalog<Hospital>(listHospitals, hospitals);
}

export function useHealthcareServices() {
  return useCatalog<HealthService>(listHealthcareServices, healthServices);
}
