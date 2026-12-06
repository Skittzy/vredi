import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { colors, styles as s } from './styles';
import { useLanguage } from './language';
import { Eyebrow, Icon } from './ui';
import { HomeImpact } from './impact-card';

export function Home({ onPhoto, onMap, disabled }: {
  onPhoto: () => void;
  onMap: () => void;
  disabled: boolean;
}) {
  const { width, fontScale } = useWindowDimensions();
  const { text } = useLanguage();
  const compact = width < 360 || fontScale > 1.2;

  return <>
    <View style={s.hero}>
      <Eyebrow>{text('ОД ПОДРУМ ДО СЛЕДНА ШАНСА', 'FROM STORAGE TO A SECOND CHANCE')}</Eyebrow>
      <View accessibilityRole="header" style={[s.heroTitleBlock, compact && s.heroTitleBlockCompact]}>
        <Text adjustsFontSizeToFit minimumFontScale={0.84} numberOfLines={1} style={[s.heroTitle, compact && s.heroTitleCompact]}>
          {text('Не го фрлај.', 'Don’t throw it away.')}
        </Text>
        <Text numberOfLines={2} style={[s.heroTitle, s.accentText, compact && s.heroTitleCompact]}>
          {text('Провери дали\nвреди.', 'See what it’s\nworth.')}
        </Text>
      </View>
    </View>

    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text('Фотографирај предмет или избери слика од телефонот', 'Take a photo or choose one from your phone')}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPhoto}
      style={({ pressed }) => [s.scanCard, (pressed || disabled) && s.pressed]}
    >
      <View style={s.cameraTile}><Icon name="camera" size={29} /></View>
      <View style={s.flex}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.86} style={s.scanTitle}>{text('Фотографирај предмет', 'Photograph an item')}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.84} style={s.scanSubtitle}>{text('или избери слика од телефонот', 'or choose a photo from your phone')}</Text>
      </View>
      {!compact && <Icon name="arrow-forward" color={colors.canvas} />}
    </Pressable>

    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text('Најди место за рециклирање', 'Find a recycling location')}
      onPress={onMap}
      style={({ pressed }) => [s.homeMapRow, pressed && s.pressed]}
    >
      <View style={s.homeMapIcon}><Icon name="map-outline" size={23} /></View>
      <View style={s.flex}>
        <Text numberOfLines={1} style={s.homeMapTitle}>{text('Мапа за рециклирање', 'Recycling map')}</Text>
        <Text numberOfLines={2} style={s.homeMapBody}>{text('Контејнери и собирни места низ Македонија', 'Bins and collection points across Macedonia')}</Text>
      </View>
      <Icon name="chevron-forward" size={20} color={colors.muted} />
    </Pressable>
    <HomeImpact />
  </>;
}
