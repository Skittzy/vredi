import MaskedView from '@react-native-masked-view/masked-view';
import { BlurView } from 'expo-blur';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { colors } from './styles';

type ProgressiveBlurProps = ViewProps & {
  direction: 'top' | 'bottom';
  tint?: 'light' | 'dark';
  ground?: string;
  intensity?: number;
};

function colorChannels(hex: string) {
  const match = /^#([\da-f]{6})$/i.exec(hex);
  const value = match ? parseInt(match[1], 16) : parseInt(colors.canvas.slice(1), 16);
  return `${(value >> 16) & 255},${(value >> 8) & 255},${value & 255}`;
}

/** A continuous material fade with no visible boundaries between blur strengths. */
export function ProgressiveBlur({
  direction,
  tint = 'light',
  ground = colors.canvas,
  intensity = 42,
  style,
  ...props
}: ProgressiveBlurProps) {
  const fadeToward = direction === 'top' ? 'bottom' : 'top';
  const rgb = colorChannels(ground);

  return <View pointerEvents="none" style={style} {...props}>
    <MaskedView
      style={StyleSheet.absoluteFill}
      maskElement={<View style={[styles.fill, {
        experimental_backgroundImage: `linear-gradient(to ${fadeToward}, rgb(0,0,0) 0%, rgb(0,0,0) 28%, rgba(0,0,0,0.96) 42%, rgba(0,0,0,0.83) 57%, rgba(0,0,0,0.62) 70%, rgba(0,0,0,0.38) 81%, rgba(0,0,0,0.16) 91%, rgba(0,0,0,0) 100%)`,
      }]} />}
    >
      <BlurView tint={tint} intensity={intensity} style={StyleSheet.absoluteFill} />
    </MaskedView>
    <View style={[styles.fill, {
      experimental_backgroundImage: `linear-gradient(to ${fadeToward}, rgba(${rgb},0.64) 0%, rgba(${rgb},0.30) 40%, rgba(${rgb},0.08) 68%, rgba(${rgb},0) 90%)`,
    }]} />
  </View>;
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
