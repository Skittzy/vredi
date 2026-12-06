import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLanguage } from './language';
import { colors } from './styles';
import {
  containedImage,
  moveSelection,
  resizeSelection,
  selectionCentered,
  type ImageSize,
  type SelectionCorner,
  type SubjectPoint,
  type SubjectSelection,
} from './subject-selection';
import { Icon } from './ui';

const corners: SelectionCorner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

export function SubjectPicker({ uri, initialPoint, onConfirm, onBack }: {
  uri: string;
  initialPoint?: SubjectPoint;
  onConfirm: (selection?: SubjectSelection) => void;
  onBack: () => void;
}) {
  const { text } = useLanguage();
  const [size, setSize] = useState<ImageSize>();
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [selection, setSelection] = useState<SubjectSelection>();
  const [failed, setFailed] = useState(false);
  const selectionRef = useRef<SubjectSelection | undefined>(undefined);
  const gestureStart = useRef<SubjectSelection | undefined>(undefined);
  const gestureMode = useRef<{ kind: 'move' } | { kind: 'resize'; corner: SelectionCorner } | undefined>(undefined);
  const rectRef = useRef({ width: 0, height: 0 });

  const updateSelection = useCallback((next: SubjectSelection) => {
    selectionRef.current = next;
    setSelection(next);
  }, []);

  useEffect(() => {
    let active = true;
    Image.getSize(uri, (width, height) => {
      if (active) setSize({ width, height });
    }, () => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [uri]);

  useEffect(() => {
    if (!size) return;
    updateSelection(selectionCentered(initialPoint ?? { x: 0.5, y: 0.5 }));
  }, [initialPoint?.x, initialPoint?.y, size?.height, size?.width, updateSelection]);

  const rect = size && frame.width > 0 && frame.height > 0 ? containedImage(size, frame) : undefined;
  if (rect) rectRef.current = { width: rect.width, height: rect.height };

  const selectionResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: event => {
      const current = selectionRef.current;
      const image = rectRef.current;
      if (!current || image.width <= 0 || image.height <= 0) return;

      const touch = {
        x: event.nativeEvent.locationX / image.width,
        y: event.nativeEvent.locationY / image.height,
      };
      const cornerPoints: Record<SelectionCorner, SubjectPoint> = {
        'top-left': { x: current.x, y: current.y },
        'top-right': { x: current.x + current.width, y: current.y },
        'bottom-left': { x: current.x, y: current.y + current.height },
        'bottom-right': { x: current.x + current.width, y: current.y + current.height },
      };
      const nearest = corners
        .map(corner => ({
          corner,
          distance: Math.hypot(
            (touch.x - cornerPoints[corner].x) * image.width,
            (touch.y - cornerPoints[corner].y) * image.height,
          ),
        }))
        .sort((left, right) => left.distance - right.distance)[0];

      if (nearest.distance <= 54) {
        gestureMode.current = { kind: 'resize', corner: nearest.corner };
        gestureStart.current = current;
        return;
      }

      const inside = touch.x >= current.x && touch.x <= current.x + current.width
        && touch.y >= current.y && touch.y <= current.y + current.height;
      const start = inside ? current : selectionCentered(touch, current.width, current.height);
      if (!inside) updateSelection(start);
      gestureMode.current = { kind: 'move' };
      gestureStart.current = start;
    },
    onPanResponderMove: (_, gesture) => {
      const start = gestureStart.current;
      const mode = gestureMode.current;
      const image = rectRef.current;
      if (!start || !mode || image.width <= 0 || image.height <= 0) return;
      const dx = gesture.dx / image.width;
      const dy = gesture.dy / image.height;
      if (mode.kind === 'move') {
        updateSelection(moveSelection(start, dx, dy));
      } else {
        const minWidth = Math.min(0.22, Math.max(0.08, 64 / image.width));
        const minHeight = Math.min(0.22, Math.max(0.08, 64 / image.height));
        updateSelection(resizeSelection(start, mode.corner, dx, dy, minWidth, minHeight));
      }
    },
    onPanResponderRelease: () => {
      gestureStart.current = undefined;
      gestureMode.current = undefined;
    },
    onPanResponderTerminate: () => {
      gestureStart.current = undefined;
      gestureMode.current = undefined;
    },
  }), [updateSelection]);

  const box = selection && rect ? {
    left: selection.x * rect.width,
    top: selection.y * rect.height,
    width: selection.width * rect.width,
    height: selection.height * rect.height,
  } : undefined;

  return <SafeAreaView style={styles.screen}>
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text('Назад', 'Back')}
        onPress={onBack}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Icon name="arrow-back" size={23} />
      </Pressable>
      <View style={styles.headerCopy}>
        <Text style={styles.title}>{text('Избери го предметот', 'Select the item')}</Text>
        <Text style={styles.hint}>{text(
          'Повлечи ја рамката и намести ги аглите околу само еден предмет.',
          'Move the box and pull its corners around one item.',
        )}</Text>
      </View>
    </View>

    <View style={styles.photoArea} onLayout={event => setFrame(event.nativeEvent.layout)}>
      {!size && !failed && <ActivityIndicator color={colors.ink} />}
      {failed && <Text style={styles.error}>{text('Сликата не можеше да се отвори.', 'The photo could not be opened.')}</Text>}
      {rect && <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={text('Избор на предмет', 'Item selection')}
        accessibilityHint={text('Повлечете ја рамката за движење или повлечете агол за промена на големината.', 'Drag the box to move it or drag a corner to resize it.')}
        {...selectionResponder.panHandlers}
        style={[styles.imageFrame, rect]}
      >
        <Image source={{ uri }} resizeMode="stretch" style={StyleSheet.absoluteFill} />

        {box && <>
          <View pointerEvents="none" style={[styles.scrim, { left: 0, right: 0, top: 0, height: box.top }]} />
          <View pointerEvents="none" style={[styles.scrim, { left: 0, right: 0, top: box.top + box.height, bottom: 0 }]} />
          <View pointerEvents="none" style={[styles.scrim, { left: 0, top: box.top, width: box.left, height: box.height }]} />
          <View pointerEvents="none" style={[styles.scrim, { left: box.left + box.width, right: 0, top: box.top, height: box.height }]} />

          <View
            pointerEvents="none"
            accessibilityLabel={text('Избрана рамка. Повлечете за преместување.', 'Selected box. Drag to move.')}
            style={[styles.selection, box]}
          >
            <View pointerEvents="none" style={styles.grip}>
              <View style={styles.gripDot} /><View style={styles.gripDot} /><View style={styles.gripDot} />
            </View>
            {corners.map(corner => <View
              key={corner}
              style={[styles.handleTouch, handlePosition[corner]]}
            >
              <View style={styles.handle} />
            </View>)}
          </View>
        </>}
      </View>}
    </View>

    <View style={styles.footer}>
      <Pressable
        accessibilityRole="button"
        disabled={!selection || !rect}
        onPress={() => selection && onConfirm(selection)}
        style={({ pressed }) => [styles.confirm, (pressed || !selection || !rect) && styles.pressed]}
      >
        <Text style={styles.confirmText}>{text('Продолжи со овој предмет', 'Continue with this item')}</Text>
        <View style={styles.confirmArrow}><Icon name="arrow-forward" size={20} /></View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={!rect}
        onPress={() => onConfirm()}
        style={({ pressed }) => [styles.wholePhoto, (pressed || !rect) && styles.pressed]}
      >
        <Text style={styles.wholePhotoText}>{text('На сликата има само еден предмет', 'There is only one item in the photo')}</Text>
      </Pressable>
    </View>
  </SafeAreaView>;
}

const handlePosition: Record<SelectionCorner, object> = {
  'top-left': { left: 0, top: 0 },
  'top-right': { right: 0, top: 0 },
  'bottom-left': { left: 0, bottom: 0 },
  'bottom-right': { right: 0, bottom: 0 },
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  header: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 14, flexDirection: 'row', alignItems: 'flex-start', gap: 13 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1, paddingTop: 1 },
  title: { fontSize: 24, lineHeight: 29, fontWeight: '900', letterSpacing: -0.7, color: colors.ink },
  hint: { maxWidth: 330, marginTop: 4, fontSize: 13, lineHeight: 18, color: colors.muted },
  photoArea: { flex: 1, minHeight: 160, justifyContent: 'center', backgroundColor: '#DADBD5', overflow: 'hidden' },
  imageFrame: { position: 'absolute', backgroundColor: '#071713' },
  error: { paddingHorizontal: 24, textAlign: 'center', color: colors.error },
  scrim: { position: 'absolute', backgroundColor: 'rgba(5, 18, 15, 0.58)' },
  selection: { position: 'absolute', borderWidth: 2, borderColor: 'rgba(255,255,255,0.94)' },
  grip: { position: 'absolute', alignSelf: 'center', top: 9, height: 20, paddingHorizontal: 8, borderRadius: 10, flexDirection: 'row', gap: 3, alignItems: 'center', backgroundColor: 'rgba(7,23,19,0.64)' },
  gripDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: colors.lime },
  handleTouch: { position: 'absolute', width: 50, height: 50, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 20, height: 20, borderRadius: 7, backgroundColor: colors.lime, borderWidth: 2, borderColor: 'rgba(7,23,19,0.7)' },
  footer: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 8 },
  confirm: { minHeight: 58, borderRadius: 22, paddingLeft: 20, paddingRight: 8, backgroundColor: colors.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  confirmText: { flex: 1, color: colors.canvas, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  confirmArrow: { width: 42, height: 42, borderRadius: 16, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  wholePhoto: { minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  wholePhotoText: { color: colors.muted, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  pressed: { opacity: 0.55 },
});
