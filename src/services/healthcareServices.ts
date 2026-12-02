import { watchCatalog, watchCatalogEntry, type CatalogReader } from '@/services/catalog';
import type { HealthService } from '@/types/models';

const readService: CatalogReader<HealthService> = (data, reportInvalid) => {
  const { name, category, price, description } = data;
  if (typeof name !== 'string') {
    reportInvalid?.({ field: 'name', expected: 'String', actual: name, reason: 'Required service name must be a string.' });
    return null;
  }
  if (category !== 'Lab test' && category !== 'Health package') {
    reportInvalid?.({ field: 'category', expected: 'Lab test or Health package string', actual: category, reason: 'Service category is missing or unsupported.' });
    return null;
  }
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
    reportInvalid?.({ field: 'price', expected: 'Finite non-negative Number', actual: price, reason: 'Service price must be a finite non-negative number.' });
    return null;
  }

  return { name, category, price, description: typeof description === 'string' ? description : '' };
};

export const watchHealthcareServices = watchCatalog('healthcareServices', readService);
export const watchHealthcareService = (id: string) => watchCatalogEntry('healthcareServices', id, readService);
