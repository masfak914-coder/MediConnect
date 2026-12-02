import { watchCatalog, watchCatalogEntry, type CatalogReader } from '@/services/catalog';
import type { Hospital } from '@/types/models';

const readHospital: CatalogReader<Hospital> = (data, reportInvalid) => {
  const { name, city } = data;
  if (typeof name !== 'string') {
    reportInvalid?.({ field: 'name', expected: 'String', actual: name, reason: 'Required hospital name must be a string.' });
    return null;
  }
  if (typeof city !== 'string') {
    reportInvalid?.({ field: 'city', expected: 'String', actual: city, reason: 'Required hospital city must be a string.' });
    return null;
  }

  return {
    name, city,
    address: typeof data.address === 'string' ? data.address : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    services: Array.isArray(data.services) ? data.services.filter((item): item is string => typeof item === 'string') : [],
    color: typeof data.color === 'string' && /^#[0-9a-f]{6}$/i.test(data.color) ? data.color : '#EAF3FF',
    imageUrl: typeof data.imageUrl === 'string' && data.imageUrl.startsWith('https://') ? data.imageUrl : undefined,
  };
};

export const watchHospitals = watchCatalog('hospitals', readHospital);
export const watchHospital = (id: string) => watchCatalogEntry('hospitals', id, readHospital);
