import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Colors, Radius } from '@/constants/theme';

export function BrandMark() {
  return (
    <View style={styles.tile} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={require('@/assets/logos/mediconnect-mark.png')} contentFit="contain" alt="" style={styles.image} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: 128,
    height: 128,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
    borderRadius: Radius.extraLarge,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  image: { width: '100%', height: '100%' },
});
