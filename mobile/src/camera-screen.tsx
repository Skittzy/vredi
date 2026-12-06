import { useEffect, useRef, useState } from 'react';
import { CameraView, useCameraPermissions, type FocusMode } from 'expo-camera';
import { ActivityIndicator, GestureResponderEvent, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, styles as s } from './styles';
import { useLanguage } from './language';
import { Icon } from './ui';
import { previewToPhoto, type SubjectPoint } from './subject-selection';

type EmbeddedCameraProps = {
  libraryBusy: boolean;
  onClose: () => void;
  onCapture: (photo: string, point?: SubjectPoint) => void;
  onOpenSettings: () => void;
  onPickLibrary: () => Promise<string | undefined>;
  tabMode?: boolean;
  detailPrompt?: string;
};

export function EmbeddedCamera({ libraryBusy, onClose, onCapture, onOpenSettings, onPickLibrary, tabMode = false, detailPrompt }: EmbeddedCameraProps) {
  const insets = useSafeAreaInsets();
  const { text } = useLanguage();
  const camera = useRef<CameraView>(null);
  const permissionRequested = useRef(false);
  const captureLock = useRef(false);
  const mounted = useRef(true);
  const engageFocusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const releaseFocusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [flash, setFlash] = useState(false);
  const [cameraError, setCameraError] = useState<string>();
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const [subjectPoint, setSubjectPoint] = useState({ x: 0.5, y: 0.5 });
  const [subjectSelected, setSubjectSelected] = useState(false);
  const [autofocus, setAutofocus] = useState<FocusMode>('off');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(engageFocusTimer.current);
      clearTimeout(releaseFocusTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain || permissionRequested.current) return;
    permissionRequested.current = true;
    requestPermission().catch(() => setCameraError(text('Не можевме да побараме пристап до камерата.', 'We could not request camera access.')));
  }, [permission, requestPermission]);

  async function capture() {
    if (!camera.current || !ready || captureLock.current || libraryBusy) return;
    captureLock.current = true;
    setCapturing(true);
    try {
      const result = await camera.current.takePictureAsync({ quality: 0.88, skipProcessing: false });
      if (result?.uri) onCapture(result.uri, subjectSelected && !detailPrompt
        ? previewToPhoto(subjectPoint, previewSize, result) : undefined);
    } catch {
      if (mounted.current) setCameraError(text('Фотографијата не можеше да се сними. Пробај повторно.', 'The photo could not be taken. Please try again.'));
    } finally {
      captureLock.current = false;
      if (mounted.current) setCapturing(false);
    }
  }

  async function pickFromLibrary() {
    const uri = await onPickLibrary();
    if (uri) onCapture(uri);
  }

  function selectSubject(event: GestureResponderEvent) {
    if (!previewSize.width || !previewSize.height) return;
    const x = Math.max(0.04, Math.min(0.96, event.nativeEvent.locationX / previewSize.width));
    const y = Math.max(0.08, Math.min(0.88, event.nativeEvent.locationY / previewSize.height));
    setSubjectPoint({ x, y });
    setSubjectSelected(true);
    clearTimeout(engageFocusTimer.current);
    clearTimeout(releaseFocusTimer.current);
    // Expo Camera does not expose a native point-of-interest prop. Resetting the
    // one-shot lock makes the camera refocus immediately while the marker shows
    // the exact area the person selected, then continuous autofocus resumes.
    setAutofocus('off');
    engageFocusTimer.current = setTimeout(() => setAutofocus('on'), 60);
    releaseFocusTimer.current = setTimeout(() => {
      setAutofocus('off');
    }, 1050);
  }

  if (!permission) {
    return <View style={s.cameraLoading}><ActivityIndicator color={colors.lime} size="large" /></View>;
  }

  if (!permission.granted) {
    return <CameraAccessState
      canAskAgain={permission.canAskAgain}
      tabMode={tabMode}
      onClose={onClose}
      onOpenSettings={onOpenSettings}
      onPickLibrary={() => void pickFromLibrary()}
      onRequest={() => void requestPermission()}
      top={insets.top}
    />;
  }

  return <View style={s.cameraScreen}>
    {!cameraError && <CameraView
      ref={camera}
      active
      animateShutter
      autofocus={autofocus}
      facing="back"
      flash={flash ? 'on' : 'off'}
      mode="picture"
      onLayout={event => setPreviewSize(event.nativeEvent.layout)}
      onTouchEnd={selectSubject}
      onCameraReady={() => setReady(true)}
      onMountError={() => setCameraError(text('Камерата не е достапна на овој уред.', 'The camera is not available on this device.'))}
      style={s.cameraPreview}
    />}

    {cameraError ? <View style={s.cameraUnavailable}>
      <View style={s.cameraUnavailableIcon}><Icon name="camera-outline" size={44} color={colors.lime} /></View>
      <Text style={s.cameraUnavailableTitle}>{text('Камерата не е достапна', 'Camera unavailable')}</Text>
      <Text style={s.cameraUnavailableBody}>{cameraError}</Text>
      <Pressable accessibilityRole="button" onPress={() => void pickFromLibrary()} style={({ pressed }) => [s.cameraUnavailableButton, pressed && s.pressed]}>
        <Text style={s.cameraUnavailableButtonText}>{text('Избери фотографија', 'Choose a photo')}</Text>
      </Pressable>
    </View> : <>
      <View pointerEvents="none" style={[s.cameraShadeTop, { height: insets.top + 122 }]} />
      <View pointerEvents="none" style={[s.cameraShadeBottom, { height: insets.bottom + (tabMode ? 230 : 142) }]} />
      <View pointerEvents="none" style={[s.cameraGuide, { top: insets.top + 132, bottom: insets.bottom + (tabMode ? 238 : 150) }]}>
        <View style={[s.guideCorner, s.guideTopLeft]} />
        <View style={[s.guideCorner, s.guideTopRight]} />
        <View style={[s.guideCorner, s.guideBottomLeft]} />
        <View style={[s.guideCorner, s.guideBottomRight]} />
      </View>
      {subjectSelected && previewSize.width > 0 && <View pointerEvents="none" style={[
        s.subjectTarget,
        { left: subjectPoint.x * previewSize.width - 25, top: subjectPoint.y * previewSize.height - 25 },
      ]}>
        <View style={s.subjectTargetDot} />
      </View>}
      <View pointerEvents="none" style={[s.cameraInstruction, { top: insets.top + 68 }]}>
        <Text style={s.cameraInstructionTitle}>{detailPrompt
          ? text('Фотографирај го бараниот детал', 'Photograph the requested detail')
          : text('Постави еден предмет во рамката', 'Place one item inside the frame')}</Text>
        <Text style={s.cameraInstructionBody}>{detailPrompt
          ? detailPrompt
          : text('Допрете го предметот, па фотографирајте. Потоа потврдете ја рамката.', 'Tap the item, take a photo, then confirm the selection box.')}</Text>
      </View>
    </>}

    <View style={[s.cameraTopControls, tabMode && s.cameraTopControlsTab, { top: insets.top + 10 }]}>
      {!tabMode && <CameraControl label={text('Затвори', 'Close')} icon="close" onPress={onClose} />}
    </View>

    {!cameraError && <View style={[s.cameraBottomControls, { bottom: tabMode ? insets.bottom + 94 : insets.bottom + 18 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text('Избери фотографија', 'Choose a photo')}
        disabled={libraryBusy || capturing}
        onPress={() => void pickFromLibrary()}
        style={({ pressed }) => [s.cameraSideAction, (pressed || libraryBusy) && s.pressed]}
      >
        <Icon name="images-outline" size={25} color="white" />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text('Фотографирај', 'Take photo')}
        accessibilityState={{ disabled: !ready || capturing }}
        disabled={!ready || capturing || libraryBusy}
        onPress={() => void capture()}
        style={({ pressed }) => [s.shutter, (pressed || !ready || capturing) && s.pressed]}
      >
        {capturing ? <ActivityIndicator color={colors.ink} /> : <View style={s.shutterCore} />}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={flash ? text('Исклучи блиц', 'Turn flash off') : text('Вклучи блиц', 'Turn flash on')}
        accessibilityState={{ selected: flash, disabled: capturing || libraryBusy }}
        disabled={capturing || libraryBusy}
        onPress={() => setFlash(value => !value)}
        style={({ pressed }) => [s.cameraSideAction, (pressed || capturing || libraryBusy) && s.pressed]}
      >
        <Icon name={flash ? 'flash' : 'flash-off'} size={25} color={flash ? colors.lime : 'white'} />
      </Pressable>
    </View>}
  </View>;
}

function CameraControl({ label, icon, onPress }: { label: string; icon: 'close' | 'flash' | 'flash-off'; onPress: () => void }) {
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={onPress}
    style={({ pressed }) => [s.cameraControl, pressed && s.pressed]}
  >
    <Icon name={icon} size={22} color="white" />
  </Pressable>;
}

function CameraAccessState({ canAskAgain, onClose, onOpenSettings, onPickLibrary, onRequest, top, tabMode }: {
  canAskAgain: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onPickLibrary: () => void;
  onRequest: () => void;
  top: number;
  tabMode: boolean;
}) {
  const { text } = useLanguage();
  return <View style={[s.cameraPermission, tabMode && s.cameraPermissionTab]}>
    {!tabMode && <Pressable accessibilityRole="button" accessibilityLabel={text('Затвори', 'Close')} onPress={onClose} style={[s.cameraPermissionClose, { top: top + 10 }]}>
      <Icon name="close" size={22} />
    </Pressable>}
    <View style={s.cameraPermissionArt}><Icon name="camera" size={48} /></View>
    <Text style={s.cameraPermissionTitle}>{text('Камерата е дел од Vredi', 'The camera is part of Vredi')}</Text>
    <Text style={s.cameraPermissionBody}>{text('Дозволи пристап за да фотографираш без да ја напуштиш апликацијата.', 'Allow access to take a photo without leaving the app.')}</Text>
    <Pressable accessibilityRole="button" onPress={canAskAgain ? onRequest : onOpenSettings} style={({ pressed }) => [s.cameraPermissionPrimary, pressed && s.pressed]}>
      <Text style={s.cameraPermissionPrimaryText}>{canAskAgain ? text('Дозволи камера', 'Allow camera') : text('Отвори поставки', 'Open settings')}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" onPress={onPickLibrary} style={({ pressed }) => [s.cameraPermissionSecondary, pressed && s.pressed]}>
      <Text style={s.cameraPermissionSecondaryText}>{text('Избери фотографија', 'Choose a photo')}</Text>
    </Pressable>
  </View>;
}
