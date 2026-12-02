import { watchCatalog, type CatalogReader } from '@/services/catalog';
import type { FAQ, HealthTip } from '@/types/models';

const readHealthTip: CatalogReader<HealthTip> = (data, reportInvalid) => {
  const { title, copy, icon, featured, featuredOnHome } = data;
  if (typeof title !== 'string') {
    reportInvalid?.({ field: 'title', expected: 'String', actual: title, reason: 'Required tip title must be a string.' });
    return null;
  }
  if (typeof copy !== 'string') {
    reportInvalid?.({ field: 'copy', expected: 'String', actual: copy, reason: 'Required tip copy must be a string.' });
    return null;
  }
  return { title, copy, icon: typeof icon === 'string' ? icon : 'document', featured: featured === true, featuredOnHome: featuredOnHome === true };
};

const readFaq: CatalogReader<FAQ> = (data, reportInvalid) => {
  const { question, answer } = data;
  if (typeof question !== 'string') {
    reportInvalid?.({ field: 'question', expected: 'String', actual: question, reason: 'Required FAQ question must be a string.' });
    return null;
  }
  if (typeof answer !== 'string') {
    reportInvalid?.({ field: 'answer', expected: 'String', actual: answer, reason: 'Required FAQ answer must be a string.' });
    return null;
  }
  return { question, answer };
};

export const watchHealthTips = watchCatalog('healthTips', readHealthTip);
export const watchFaqs = watchCatalog('faqs', readFaq);
