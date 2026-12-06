import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, BackHandler, Linking, Modal, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, Text, View } from 'react-native';
import { GlassView } from 'expo-glass-effect';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmbeddedCamera } from './src/camera-screen';
import { SubjectPicker } from './src/subject-picker';
import type { SubjectPoint, SubjectSelection } from './src/subject-selection';
import { GlassTabBar, RootTab } from './src/glass-tab-bar';
import { answerScan, answerScanWithPhoto, isScanQuestion, scanPhoto, type ScanQuestion, type ScanResult } from './src/pipeline';
import { ProgressiveBlur } from './src/progressive-blur';
import { RecyclingMap, type WasteType } from './src/recycling-map';
import { Busy, ErrorScreen, Question, Result } from './src/screens';
import { Home } from './src/home-screen';
import { History } from './src/history-screen';
import { HistoryDetail } from './src/history-detail';
import { historyStore } from './src/history';
import type { HistoryEntry } from './src/history-store';
import { LanguageProvider, useLanguage, type Language } from './src/language';
import { styles as s } from './src/styles';
import { Button, Icon } from './src/ui';

type Screen = RootTab | 'map' | 'question' | 'detail-camera' | 'select-subject' | 'result' | 'busy' | 'error';

// Covers the server's bounded model retry without leaving the UI waiting forever.
const PIPELINE_TIMEOUT_MS = 300_000;

const previews: [Screen, string][] = [
  ['question', 'Едно прашање'],
  ['busy', 'Се обработува'],
  ['error', 'Грешка'],
];

const previewQuestion: ScanQuestion = {
  scan_id: 'design-preview',
  question: 'Прашањето од анализата ќе се прикаже тука.',
  question_number: 1,
  max_questions: 2,
  allows_photo: true,
  input_kind: 'either',
  photo_target: 'model_label',
  photos_used: 1,
  max_photos: 3,
  answer_kind: 'identity',
  suggestions: [],
  item: {
    category: 'other', item_type: 'предмет', identity_confidence: 'low',
    make: null, model: null, material: null, condition: null,
    resale_plausible: true, identity_candidates: [], unknowns: [],
  },
  notices: [],
};

export default function App() {
  return <SafeAreaProvider><LanguageProvider><Vredi /></LanguageProvider></SafeAreaProvider>;
}

function Vredi() {
  const { language, text } = useLanguage();
  const insets = useSafeAreaInsets();
  const [screen, setScreen] = useState<Screen>('home');
  const [photo, setPhoto] = useState<string>();
  const [subjectPoint, setSubjectPoint] = useState<SubjectPoint>();
  const [scanQuestion, setScanQuestion] = useState<ScanQuestion>();
  const [scanResult, setScanResult] = useState<ScanResult>();
  const [savedResult, setSavedResult] = useState(false);
  const [savedEntry, setSavedEntry] = useState<HistoryEntry>();
  const [error, setError] = useState(() => text('Нема врска. Провери ја конекцијата и пробај повторно.', 'No connection. Check your connection and try again.'));
  const [busyDestination, setBusyDestination] = useState<Exclude<Screen, 'busy'>>();
  const [previewMode, setPreviewMode] = useState(false);
  const [previewMenu, setPreviewMenu] = useState(false);
  const [picking, setPicking] = useState(false);
  const [mapReturn, setMapReturn] = useState<'home' | 'result'>('home');
  const [mapType, setMapType] = useState<WasteType>('ALL');
  const [tabCompact, setTabCompact] = useState(false);
  const [topBlurVisible, setTopBlurVisible] = useState(false);
  const pickerLock = useRef(false);
  const questionRequestLock = useRef(false);
  const request = useRef<AbortController | null>(null);
  const scroll = useRef<ScrollView>(null);
  const lastScrollY = useRef(0);
  const scrollTravel = useRef(0);
  const topBlurOpacity = useRef(new Animated.Value(0)).current;

  function home() {
    setSavedResult(false);
    setSavedEntry(undefined);
    request.current?.abort();
    request.current = null;
    questionRequestLock.current = false;
    setScreen('home');
    setPhoto(undefined);
    setScanQuestion(undefined);
    setScanResult(undefined);
    setBusyDestination(undefined);
    setPreviewMode(false);
  }

  function openCamera() {
    setSavedResult(false);
    setSavedEntry(undefined);
    request.current?.abort();
    request.current = null;
    questionRequestLock.current = false;
    setPhoto(undefined);
    setScanQuestion(undefined);
    setScanResult(undefined);
    setBusyDestination(undefined);
    setScreen('camera');
    setPreviewMode(false);
  }

  function openMap(returnTo: 'home' | 'result' = 'home', type: WasteType = 'ALL') {
    request.current?.abort();
    request.current = null;
    setBusyDestination(undefined);
    setPreviewMode(false);
    setMapReturn(returnTo);
    setMapType(type);
    setScreen('map');
  }

  function closeMap() {
    if (mapReturn === 'result' && scanResult) {
      setScreen('result');
      return;
    }
    home();
  }

  function openTab(tab: RootTab) {
    if (tab === 'camera') {
      openCamera();
      return;
    }
    if (tab === 'home') {
      home();
      return;
    }
    setBusyDestination(undefined);
    setScreen('history');
    setPreviewMode(false);
  }

  // Reopen the original estimate without another upload, AI call or history entry.
  function openSavedResult(entry: HistoryEntry) {
    request.current?.abort();
    request.current = null;
    setPhoto(entry.photoUri);
    setScanResult(entry.result);
    setScanQuestion(undefined);
    setBusyDestination(undefined);
    setPreviewMode(false);
    setSavedResult(true);
    setSavedEntry(entry);
    setScreen('result');
  }

  async function saveCompletedScan(uri: string, result: ScanResult) {
    try {
      await historyStore.save(uri, result);
    } catch {
      // A storage error must not turn a successful analysis into an API error.
      Alert.alert(text('Проверката не е зачувана', 'Check not saved'), text('Резултатот е готов, но не можеше да се зачува во историјата. Провери дали има слободен простор.', 'The result is ready, but it could not be saved to history. Check that the device has free space.'), [
        { text: text('Затвори', 'Close'), style: 'cancel' },
        { text: text('Пробај повторно', 'Try again'), onPress: () => { void saveCompletedScan(uri, result); } },
      ]);
    }
  }

  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [screen]);

  useEffect(() => {
    lastScrollY.current = 0;
    scrollTravel.current = 0;
    setTabCompact(false);
    setTopBlurVisible(false);
  }, [screen]);

  useEffect(() => {
    Animated.timing(topBlurOpacity, {
      toValue: topBlurVisible ? 1 : 0,
      duration: topBlurVisible ? 180 : 120,
      useNativeDriver: true,
    }).start();
  }, [topBlurOpacity, topBlurVisible]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'home') return false;
      if (screen === 'select-subject') {
        openCamera();
        return true;
      }
      if (screen === 'map') {
        closeMap();
        return true;
      }
      if (screen === 'detail-camera' && scanQuestion) {
        setScreen('busy');
        return true;
      }
      if (screen === 'result' && savedResult) openTab('history');
      else home();
      return true;
    });
    return () => subscription.remove();
  }, [mapReturn, savedResult, scanResult, screen]);

  function selectPhoto(uri: string, point?: SubjectPoint) {
    setPhoto(uri);
    setSubjectPoint(point);
    setScreen('select-subject');
  }

  async function analyzePhoto(uri: string, selection?: SubjectSelection) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    questionRequestLock.current = false;
    setPhoto(uri);
    setScanQuestion(undefined);
    setScanResult(undefined);
    setBusyDestination(undefined);
    setPreviewMode(false);
    setScreen('busy');
    const timeout = setTimeout(() => controller.abort(), PIPELINE_TIMEOUT_MS);
    try {
      const response = await scanPhoto(uri, controller.signal, language, undefined, selection);
      if (request.current !== controller) return;
      if (isScanQuestion(response)) {
        setScanQuestion(response);
      } else {
        // Only final results are saved; questions remain unfinished scans.
        await saveCompletedScan(uri, response);
        // Navigation may have cancelled this request while disk I/O was pending.
        if (request.current !== controller) return;
        setScanResult(response);
        setBusyDestination('result');
      }
    } catch (caught) {
      if (request.current !== controller) return;
      setError(controller.signal.aborted
        ? text('Анализата траеше предолго. Пробај повторно.', 'The analysis took too long. Please try again.')
        : caught instanceof Error ? caught.message : text('Нема врска со анализата. Пробај повторно.', 'Could not connect to the analysis. Please try again.'));
      setBusyDestination('error');
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  }

  async function completeQuestion(answer?: string, detailPhoto?: string) {
    if (!scanQuestion) return;
    if (!answer && !detailPhoto) return;
    if (questionRequestLock.current) return;
    questionRequestLock.current = true;
    const pendingQuestion = scanQuestion;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusyDestination(undefined);
    setScanQuestion(undefined);
    setScreen('busy');
    const timeout = setTimeout(() => controller.abort(), PIPELINE_TIMEOUT_MS);
    try {
      const response = detailPhoto
        ? await answerScanWithPhoto(pendingQuestion.scan_id, detailPhoto, controller.signal, language)
        : await answerScan(pendingQuestion.scan_id, answer!, controller.signal, language);
      if (request.current !== controller) return;
      if (isScanQuestion(response)) {
        setScanQuestion(response);
        return;
      }
      // A follow-up answer completes the original photo's single history entry.
      if (photo) await saveCompletedScan(photo, response);
      if (request.current !== controller) return;
      setScanResult(response);
      setScanQuestion(undefined);
      setBusyDestination('result');
    } catch (caught) {
      if (request.current !== controller) return;
      setError(controller.signal.aborted
        ? text('Одговорот траеше предолго. Скенирај го предметот повторно.', 'The answer took too long. Scan the item again.')
        : caught instanceof Error ? caught.message : text('Одговорот не се испрати. Пробај повторно.', 'The answer was not sent. Please try again.'));
      setBusyDestination('error');
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        questionRequestLock.current = false;
      }
    }
  }

  useEffect(() => {
    let active = true;
    ImagePicker.getPendingResultAsync().then(result => {
      if (!active || !result) return;
      if ('code' in result) {
        setError(text('Фотографијата не можеше да се отвори. Избери друга слика.', 'The photo could not be opened. Choose another image.'));
        setScreen('error');
      } else if (!result.canceled && result.assets?.[0]) {
        selectPhoto(result.assets[0].uri);
      }
    }).catch(() => {
      if (active) {
        setError(text('Фотографијата не можеше да се отвори.', 'The photo could not be opened.'));
        setScreen('error');
      }
    });
    return () => { active = false; };
  }, []);

  async function pickLibrary(): Promise<string | undefined> {
    if (pickerLock.current) return undefined;
    pickerLock.current = true;
    setPicking(true);

    try {
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: false,
      };
      const result = await ImagePicker.launchImageLibraryAsync(options);
      return !result.canceled && result.assets[0] ? result.assets[0].uri : undefined;
    } catch {
      setPreviewMode(false);
      setError(text('Фотографијата не можеше да се отвори. Обиди се со друга слика.', 'The photo could not be opened. Try another image.'));
      setScreen('error');
      return undefined;
    } finally {
      pickerLock.current = false;
      setPicking(false);
    }
  }

  function openSettings() {
    Linking.openSettings().catch(() => {
      Alert.alert(text('Поставки', 'Settings'), text('Отвори ги поставките на телефонот и дозволи пристап до камерата за Vredi.', 'Open the phone settings and allow camera access for Vredi.'));
    });
  }

  function trackPageScroll(event: NativeSyntheticEvent<NativeScrollEvent>, rootTab: boolean) {
    const y = Math.max(0, event.nativeEvent.contentOffset.y);
    setTopBlurVisible(y > 6);
    if (!rootTab) return;
    const delta = y - lastScrollY.current;
    if (delta && Math.sign(delta) !== Math.sign(scrollTravel.current)) scrollTravel.current = 0;
    scrollTravel.current += delta;
    if (y < 20) {
      setTabCompact(false);
      scrollTravel.current = 0;
    } else if (scrollTravel.current > 18) {
      setTabCompact(true);
      scrollTravel.current = 0;
    } else if (scrollTravel.current < -10) {
      setTabCompact(false);
      scrollTravel.current = 0;
    }
    lastScrollY.current = y;
  }

  if (screen === 'busy') {
    return <View style={s.safe}>
      <StatusBar style="dark" />
      <Busy
        ready={busyDestination !== undefined}
        question={scanQuestion}
        onAnswer={completeQuestion}
        onDetailPhoto={scanQuestion?.allows_photo ? () => setScreen('detail-camera') : undefined}
        onCancel={home}
        onComplete={() => {
          if (!busyDestination) return;
          const destination = busyDestination;
          setBusyDestination(undefined);
          setScreen(destination);
        }}
      />
    </View>;
  }

  if (screen === 'select-subject' && photo) {
    return <SubjectPicker key={photo} uri={photo} initialPoint={subjectPoint}
      onBack={openCamera} onConfirm={selection => void analyzePhoto(photo, selection)} />;
  }

  if (screen === 'detail-camera') {
    return <SafeAreaView edges={['bottom']} style={s.cameraTabSafe}>
      <StatusBar style="light" />
      <EmbeddedCamera
        libraryBusy={picking}
        onClose={() => setScreen('busy')}
        onCapture={uri => void completeQuestion(undefined, uri)}
        onOpenSettings={openSettings}
        onPickLibrary={pickLibrary}
        tabMode={false}
        detailPrompt={scanQuestion?.question}
      />
    </SafeAreaView>;
  }
  if (screen === 'map') {
    return <SafeAreaView edges={['bottom']} style={s.safe}>
      <StatusBar style="dark" />
      <View style={{ flex: 1 }}>
        <RecyclingMap initialType={mapType} onClose={closeMap} />
      </View>
    </SafeAreaView>;
  }

  const rootTab: RootTab | undefined = screen === 'home' || screen === 'camera' || screen === 'history'
    ? screen
    : screen === 'result' ? (savedResult ? 'history' : 'camera') : undefined;
  const isRootTab = rootTab !== undefined;
  const completedHistoryEntry = savedResult && savedEntry?.status && savedEntry.status !== 'pending' ? savedEntry : undefined;
  const isCamera = screen === 'camera';
  const isStandalone = screen === 'question' || screen === 'error';

  return <View style={[s.safe, isCamera && s.cameraTabSafe]}>
    <StatusBar style={isCamera ? 'light' : 'dark'} />

    {isCamera ? <View style={s.cameraTabContent}>
      <EmbeddedCamera
        libraryBusy={picking}
        onClose={home}
        onCapture={selectPhoto}
        onOpenSettings={openSettings}
        onPickLibrary={pickLibrary}
        tabMode
      />
      <View pointerEvents="none" style={[s.cameraTopBlur, { height: insets.top + 84 }]}><EdgeBlurLayers dark edge="top" /></View>
    </View> : <View style={s.safe}>
      <View style={[s.shell, isStandalone && { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {previewMode && <View style={s.previewBanner}>
        <Text style={s.previewText}>Пример за дизајн · не е анализа на предмет</Text>
      </View>}

      {screen === 'question' && <Question
        data={scanQuestion || previewQuestion}
        photo={photo}
        onAnswer={previewMode ? home : answer => void completeQuestion(answer)}
        onDetailPhoto={!previewMode && scanQuestion?.allows_photo ? () => setScreen('detail-camera') : undefined}
        onBack={previewMode ? home : openCamera}
      />}

      {screen === 'error' && <ErrorScreen
        message={error}
        photo={photo}
        onPhoto={openCamera}
        onReset={home}
        disabled={picking}
      />}

      {!isStandalone && <ScrollView
        ref={scroll}
        contentContainerStyle={[isRootTab ? s.content : s.contentNoTabs, { paddingTop: insets.top }]}
        onScroll={event => trackPageScroll(event, isRootTab)}
        scrollEventThrottle={16}
      >
        <Header onHome={home} disabled={picking} />
        {screen === 'home' && <Home onPhoto={openCamera} onMap={() => openMap('home')} disabled={picking} />}
        {screen === 'history' && <History onOpen={openSavedResult} />}
        {screen === 'result' && savedResult && <>
          {!completedHistoryEntry && <Text style={s.small}>{text('Зачуван резултат · процената е од времето на проверката.', 'Saved result · the estimate is from the time of the check.')}</Text>}
        </>}
        {screen === 'result' && completedHistoryEntry && <HistoryDetail entry={completedHistoryEntry} />}
        {screen === 'result' && scanResult && !completedHistoryEntry && <Result
          data={scanResult}
          photo={photo}
          onOpenMap={type => openMap('result', type)}
          onReset={home}
        />}
      </ScrollView>}

      </View>
    </View>}

    {!isCamera && !isStandalone && <Animated.View
      pointerEvents="none"
      style={[s.topEdgeBlur, { height: insets.top + 84, opacity: topBlurOpacity }]}
    >
      <EdgeBlurLayers edge="top" />
    </Animated.View>}

    {rootTab && <View pointerEvents="box-none" style={s.rootTabOverlay}>
      <View pointerEvents="none" style={isCamera ? s.cameraBottomBlur : s.bottomEdgeBlur}>
        <EdgeBlurLayers dark={isCamera} edge="bottom" />
      </View>
      <GlassTabBar
        active={rootTab}
        compact={isCamera || screen === 'result' ? false : tabCompact}
        disabled={picking}
        onInteract={() => setTabCompact(false)}
        onTab={openTab}
      />
    </View>}

    <Modal visible={previewMenu} animationType="slide" onRequestClose={() => setPreviewMenu(false)}>
      <SafeAreaView style={s.safe}>
        <ScrollView contentContainerStyle={s.contentNoTabs}>
          <Text style={s.heading}>Преглед на дизајнот</Text>
          <Text style={s.body}>Примерите се само за изгледот на екраните. Не користат фотографија, анализа или вистински процени.</Text>
          {previews.map(([target, title]) => <Button key={target} label={title} secondary onPress={() => {
            setPreviewMenu(false);
            setPreviewMode(true);
            setBusyDestination(undefined);
            setPhoto(undefined);
            setScanQuestion(target === 'question' ? previewQuestion : undefined);
            setScanResult(undefined);
            setError('Не можам да препознаам предмет на сликата. Пробај поблиску, со подобро светло.');
            setScreen(target);
          }} />)}
          <Button label="Затвори" onPress={() => setPreviewMenu(false)} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </View>;
}

function Header({ onHome, disabled }: { onHome: () => void; disabled: boolean }) {
  const { language, setLanguage, text } = useLanguage();
  return <View style={s.header}>
    <Pressable accessibilityRole="button" accessibilityLabel={text('Vredi почетна', 'Vredi home')} onPress={onHome} style={s.brand} disabled={disabled}>
      <View style={s.brandTile}><Icon name="sparkles" size={20} /></View>
      <Text style={s.brandText}>Vredi</Text>
    </Pressable>
    <LanguageSwitch language={language} onChange={setLanguage} />
  </View>;
}

function LanguageSwitch({ language, onChange }: { language: Language; onChange: (language: Language) => void }) {
  return <GlassView glassEffectStyle="regular" tintColor="rgba(245, 244, 238, 0.38)" style={s.languageSwitch}>
    <View accessibilityRole="radiogroup" style={s.languageSwitchRow}>
      {(['mk', 'en'] as const).map(option => <Pressable
        key={option}
        accessibilityRole="radio"
        accessibilityLabel={option === 'mk' ? 'Македонски' : 'English'}
        accessibilityState={{ checked: language === option }}
        onPress={() => onChange(option)}
        style={[s.languageOption, language === option && s.languageOptionActive]}
      >
        <Text style={[s.languageOptionText, language === option && s.languageOptionTextActive]}>{option.toUpperCase()}</Text>
      </Pressable>)}
    </View>
  </GlassView>;
}

function EdgeBlurLayers({ edge, dark = false }: { edge: 'top' | 'bottom'; dark?: boolean }) {
  return <ProgressiveBlur
    direction={edge}
    tint={dark ? 'dark' : 'light'}
    ground={dark ? '#071713' : '#F5F4EE'}
    intensity={dark ? 48 : 42}
    style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
  />;
}
