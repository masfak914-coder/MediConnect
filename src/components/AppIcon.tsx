import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

type Props = {
  name: string;
  color?: ColorValue;
  size?: number;
};

const symbols: Record<string, ComponentProps<typeof SymbolView>['name']> = {
  home: { ios: 'house.fill', android: 'home', web: 'home' },
  doctors: { ios: 'stethoscope', android: 'stethoscope', web: 'stethoscope' },
  hospitals: { ios: 'cross.case', android: 'medical_services', web: 'medical_services' },
  lab: { ios: 'flask', android: 'science', web: 'science' },
  packages: { ios: 'cross.case.fill', android: 'medical_information', web: 'medical_information' },
  calendar: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
  'calendar-check': { ios: 'calendar.badge.checkmark', android: 'event_available', web: 'event_available' },
  bell: { ios: 'bell', android: 'notifications', web: 'notifications' },
  profile: { ios: 'person', android: 'person', web: 'person' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  heart: { ios: 'heart', android: 'favorite_border', web: 'favorite_border' },
  'heart-pulse': { ios: 'heart.text.square', android: 'monitor_heart', web: 'monitor_heart' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  pin: { ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  document: { ios: 'doc.text', android: 'description', web: 'description' },
  help: { ios: 'questionmark.circle', android: 'help_outline', web: 'help_outline' },
  lock: { ios: 'lock', android: 'lock', web: 'lock' },
  message: { ios: 'checkmark.bubble', android: 'chat', web: 'chat' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  video: { ios: 'video', android: 'videocam', web: 'videocam' },
  leaf: { ios: 'leaf', android: 'eco', web: 'eco' },
  water: { ios: 'drop', android: 'water_drop', web: 'water_drop' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
};

export function AppIcon({ name, color = '#1976D2', size = 22 }: Props) {
  return (
    <SymbolView
      name={Object.hasOwn(symbols, name) ? symbols[name] : symbols.document}
      tintColor={String(color)}
      size={size}
    />
  );
}
