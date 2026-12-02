import { Image } from 'expo-image';
import type { ComponentProps } from 'react';

import type { Doctor } from '@/types/models';

const doctorImages: Record<string, number> = {
  'dr-n-perera': require('@/assets/doctors/dr-n-perera.png'),
  'dr-a-fernando': require('@/assets/doctors/dr-a-fernando.png'),
  'dr-s-jayasinghe': require('@/assets/doctors/dr-s-jayasinghe.png'),
  'dr-r-silva': require('@/assets/doctors/dr-r-silva.png'),
};

export function DoctorAvatar({ doctor, style }: { doctor: Doctor; style: ComponentProps<typeof Image>['style'] }) {
  const key = doctor.imageKey ?? doctor.id;
  const localImage = Object.hasOwn(doctorImages, key) ? doctorImages[key] : undefined;
  const remoteImage = doctor.imageUrl?.startsWith('https://') ? doctor.imageUrl : undefined;
  return <Image source={remoteImage ?? localImage} placeholder={localImage} contentFit="cover" placeholderContentFit="cover" style={style} />;
}
