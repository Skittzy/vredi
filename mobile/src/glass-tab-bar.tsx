import { useEffect, useRef, useState } from 'react';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Animated, PanResponder, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLanguage } from './language';
import { colors, styles as s } from './styles';
import { Icon, IconName } from './ui';

export type RootTab = 'home' | 'camera' | 'history';

type TabBarProps = {
  active: RootTab;
  compact?: boolean;
  disabled?: boolean;
  onInteract?: () => void;
  onTab: (tab: RootTab) => void;
};

type TabItem = {
  key: RootTab;
  label: string;
  icon: IconName;
  selectedIcon: IconName;
};

const glassAvailable = Platform.OS === 'ios'
  && isGlassEffectAPIAvailable()
  && isLiquidGlassAvailable();

const spring = { damping: 20, stiffness: 240, mass: 0.72, useNativeDriver: true } as const;

export function GlassTabBar({ active, compact = false, disabled = false, onInteract, onTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { text } = useLanguage();
  const tabs: TabItem[] = [
    { key: 'home', label: text('Почетна', 'Home'), icon: 'home-outline', selectedIcon: 'home' },
    { key: 'camera', label: text('Сликај', 'Camera'), icon: 'camera-outline', selectedIcon: 'camera' },
    { key: 'history', label: text('Историја', 'History'), icon: 'images-outline', selectedIcon: 'images' },
  ];
  const [barWidth, setBarWidth] = useState(0);
  const activeIndex = tabs.findIndex(tab => tab.key === active);
  const focus = useRef(new Animated.Value(activeIndex)).current;
  const compactProgress = useRef(new Animated.Value(compact ? 1 : 0)).current;
  const focusValue = useRef(activeIndex);
  const dragOrigin = useRef(activeIndex);
  const segmentWidth = Math.max(1, (barWidth - 10) / tabs.length);

  useEffect(() => {
    const listener = focus.addListener(({ value }) => { focusValue.current = value; });
    return () => focus.removeListener(listener);
  }, [focus]);

  useEffect(() => {
    Animated.spring(focus, { toValue: activeIndex, ...spring }).start();
  }, [activeIndex, focus]);

  useEffect(() => {
    Animated.timing(compactProgress, {
      toValue: compact ? 1 : 0,
      duration: 240,
      useNativeDriver: false,
    }).start();
  }, [compact, compactProgress]);

  function animateTo(index: number, onComplete?: () => void) {
    focus.stopAnimation();
    Animated.spring(focus, { toValue: index, ...spring }).start(({ finished }) => {
      if (finished) onComplete?.();
    });
  }

  function selectIndex(index: number) {
    const target = Math.max(0, Math.min(tabs.length - 1, index));
    const tab = tabs[target];
    onInteract?.();
    if (compact && tab.key === active) {
      animateTo(target);
      return;
    }
    if (tab.key === 'camera') {
      if (disabled) {
        animateTo(activeIndex);
        return;
      }
    }

    animateTo(target);
    onTab(tab.key);
  }

  const panResponder = PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 5 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderGrant: () => {
      focus.stopAnimation(value => {
        dragOrigin.current = value;
        focusValue.current = value;
      });
    },
    onPanResponderMove: (_, gesture) => {
      const next = dragOrigin.current + gesture.dx / segmentWidth;
      focus.setValue(Math.max(0, Math.min(tabs.length - 1, next)));
    },
    onPanResponderRelease: (_, gesture) => {
      const projected = focusValue.current + gesture.vx * 0.16;
      selectIndex(Math.round(projected));
    },
    onPanResponderTerminate: () => selectIndex(Math.round(focusValue.current)),
  });

  const translateX = Animated.multiply(focus, segmentWidth);
  const rowHeight = compactProgress.interpolate({ inputRange: [0, 1], outputRange: [62, 50] });
  const barWidthStyle = compactProgress.interpolate({ inputRange: [0, 1], outputRange: ['100%', '54%'] });
  const content = <Animated.View
    style={[s.tabBarRow, { height: rowHeight }]}
    onLayout={event => setBarWidth(event.nativeEvent.layout.width)}
    {...panResponder.panHandlers}
  >
    {barWidth > 0 && <Animated.View
      pointerEvents="none"
      style={[s.tabFocus, { width: segmentWidth, transform: [{ translateX }] }]}
    />}
    {tabs.map((item, index) => <Tab
      key={item.key}
      item={item}
      selected={active === item.key}
      disabled={item.key === 'camera' && disabled}
      compact={compact}
      onPress={() => selectIndex(index)}
    />)}
  </Animated.View>;

  return <View style={[s.tabBarWrap, { bottom: insets.bottom + 7 }]}>
    <Animated.View style={[s.tabBarAnimated, { width: barWidthStyle }]}>
      {glassAvailable
        ? <GlassView glassEffectStyle="regular" tintColor="rgba(252, 252, 247, 0.72)" style={s.tabBarSurface}>{content}</GlassView>
        : <View style={[s.tabBarSurface, s.tabBarFallback]}>{content}</View>}
    </Animated.View>
  </View>;
}

function Tab({ item, selected, disabled, compact, onPress }: {
  item: TabItem;
  selected: boolean;
  disabled: boolean;
  compact: boolean;
  onPress: () => void;
}) {
  return <Pressable
    accessibilityRole="tab"
    accessibilityLabel={item.label}
    accessibilityState={{ selected, disabled }}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [s.tabItem, compact && s.tabItemCompact, pressed && s.pressed, disabled && s.pressed]}
  >
    <Icon
      name={selected ? item.selectedIcon : item.icon}
      size={21}
      color={selected ? colors.ink : item.key === 'camera' ? colors.teal : colors.muted}
    />
    {!compact && <Text style={[s.tabLabel, (selected || item.key === 'camera') && s.tabLabelSelected]}>{item.label}</Text>}
  </Pressable>;
}
