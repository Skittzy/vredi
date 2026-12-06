import type { ComponentProps } from 'react';
import type { ImageStyle, StyleProp } from 'react-native';
import { Image, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { colors, styles as s } from './styles';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 24, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons
    name={name}
    size={size}
    color={color}
    accessible={false}
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
  />;
}

export function Button({ label, onPress, secondary = false, disabled = false }: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [s.button, secondary && s.secondary, (pressed || disabled) && s.pressed]}
  >
    <Text style={[s.buttonText, secondary && s.secondaryText]}>{label}</Text>
  </Pressable>;
}

export function Thumbnail({ uri, large = false }: { uri?: string; large?: boolean }) {
  const style = [s.thumbnail, large && s.thumbnailLarge];
  return uri
    ? <Image source={{ uri }} style={style as StyleProp<ImageStyle>} accessibilityLabel="Избрана фотографија" />
    : <View style={style}><Icon name="cafe-outline" size={large ? 52 : 34} /></View>;
}

export function Eyebrow({ children }: { children: string }) {
  return <Text style={s.eyebrow}>{children}</Text>;
}
