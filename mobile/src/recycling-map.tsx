import { useEffect, useMemo, useRef, useState } from 'react';
import { File, Paths } from 'expo-file-system';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import MapView, { Marker, type Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currentCoordinates, type Coordinates } from './device-location';
import { useLanguage } from './language';
import { LocationFacts } from './location-facts';
import { colors, styles as s } from './styles';
import { Icon, type IconName } from './ui';
import type { RoutedWasteType } from './waste-routing';

export { wasteTypeForItem } from './waste-routing';

const RECYCLE_DATA_URL = 'https://www.recycle.mk/assets/data/companies.json';
const RECYCLE_SOURCE_URL = 'https://www.recycle.mk/map.html';
const PAKOMAK_SOURCE_URL = 'https://maps.pakomak.mk/';
const PAKOMAK_QUERY_URL = 'https://maps.pakomak.mk/arcgis/rest/services/PAKOMAK/garbage_containers_public/MapServer/1/query';
const PAKOMAK_PAGE_OFFSETS = [0, 500, 1000];
const LOCATION_CACHE_VERSION = 1;
const LOCATION_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;
export const NULA_OTPAD_MAP_URL = 'https://www.google.com/maps/d/viewer?mid=1IOPRL03VnIE3bA7ZtMxKCjzrSMQmXk8';

export const macedonia: Region = {
  latitude: 41.6086,
  longitude: 21.7453,
  latitudeDelta: 2.15,
  longitudeDelta: 2.1,
};

export const wasteTypes = [
  { key: 'ALL', label: 'Сите', labelEn: 'All', icon: 'layers-outline', color: colors.ink },
  { key: 'GLASS', label: 'Стакло', labelEn: 'Glass', icon: 'wine-outline', color: '#24945C' },
  { key: 'PLASTIC', label: 'Пластика', labelEn: 'Plastic', icon: 'water-outline', color: '#D99C00' },
  { key: 'PAPER', label: 'Хартија', labelEn: 'Paper', icon: 'document-outline', color: '#4F73C9' },
  { key: 'VEHICLES', label: 'Возила', labelEn: 'Vehicles', icon: 'car-sport-outline', color: '#367E6F' },
  { key: 'OIL', label: 'Масло', labelEn: 'Oil', icon: 'flask-outline', color: '#C27A24' },
  { key: 'TIRES', label: 'Гуми', labelEn: 'Tires', icon: 'ellipse-outline', color: colors.coral },
  { key: 'TEXTILE', label: 'Текстил', labelEn: 'Textile', icon: 'shirt-outline', color: '#7564B8' },
  { key: 'ELECTRONICS', label: 'Е-отпад', labelEn: 'E-waste', icon: 'hardware-chip-outline', color: '#087C70' },
  { key: 'BATTERY', label: 'Батерии', labelEn: 'Batteries', icon: 'battery-half-outline', color: '#5F6D35' },
] as const;

export type WasteType = 'ALL' | RoutedWasteType;
type LocationCategory = Exclude<WasteType, 'ALL'>;

export type RecyclingLocation = {
  id: string;
  name: string;
  category: LocationCategory;
  kind: 'Контејнер' | 'Собирно место';
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  source: 'Pakomak' | 'Recycle.mk' | 'Vredi';
  sourceUrl: string;
};

type MarkerGroup = {
  id: string;
  latitude: number;
  longitude: number;
  locations: RecyclingLocation[];
};

type RecyclingDataset = {
  locations: RecyclingLocation[];
  sources: string[];
  partial: boolean;
};

type CachedDataset = RecyclingDataset & {
  version: number;
  savedAt: number;
};

let memoryCache: CachedDataset | undefined;
let refreshPromise: Promise<CachedDataset> | undefined;

const cacheFile = () => new File(Paths.cache, 'recycling-locations-v1.json');

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function cleanAddress(value: unknown) {
  return text(value).replace(/\s*,\s*$/, '');
}

function parseRecycleLocations(value: unknown): RecyclingLocation[] {
  if (!Array.isArray(value)) throw new Error('invalid Recycle.mk response');
  const categories: Record<string, LocationCategory> = {
    MAREKO: 'VEHICLES',
    EKOOIL: 'OIL',
    MATRA: 'TIRES',
    MATRESO: 'TEXTILE',
  };
  return value.flatMap((entry, index) => {
    if (!entry || typeof entry !== 'object') return [];
    const row = entry as Record<string, unknown>;
    const latitude = Number(row.lat);
    const longitude = Number(row.lng);
    const category = categories[text(row.category)];
    const name = text(row.name);
    if (!name || !category || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    return [{
      id: `recycle-${text(row.id) || `${name}-${latitude}-${longitude}`}-${index}`,
      name,
      category,
      kind: 'Собирно место' as const,
      city: text(row.city),
      address: cleanAddress(row.address),
      latitude,
      longitude,
      source: 'Recycle.mk' as const,
      sourceUrl: RECYCLE_SOURCE_URL,
    }];
  });
}

function pakomakCategory(value: unknown): LocationCategory | undefined {
  const normalized = text(value).toLocaleLowerCase('mk');
  if (normalized.includes('стак')) return 'GLASS';
  if (normalized.includes('пласт') || normalized.includes('лимен')) return 'PLASTIC';
  if (normalized.includes('харт')) return 'PAPER';
  return undefined;
}

function containerName(category: LocationCategory) {
  if (category === 'GLASS') return 'Контејнер за стакло';
  if (category === 'PAPER') return 'Контејнер за хартија';
  return 'Контејнер за пластика и лименки';
}

function parsePakomakLocations(value: unknown): RecyclingLocation[] {
  if (!value || typeof value !== 'object') throw new Error('invalid Pakomak response');
  const features = (value as { features?: unknown }).features;
  if (!Array.isArray(features)) throw new Error('invalid Pakomak features');
  return features.flatMap(feature => {
    if (!feature || typeof feature !== 'object') return [];
    const item = feature as { attributes?: Record<string, unknown>; geometry?: Record<string, unknown> };
    const attributes = item.attributes ?? {};
    const latitude = Number(item.geometry?.y);
    const longitude = Number(item.geometry?.x);
    const category = pakomakCategory(attributes.garbage_type);
    if (!category || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    const id = text(attributes.objectid) || `${latitude}-${longitude}`;
    return [{
      id: `pakomak-${id}`,
      name: text(attributes.named_location) || containerName(category),
      category,
      kind: 'Контејнер' as const,
      city: text(attributes.settlement_name) || text(attributes.municipality_name),
      address: cleanAddress(attributes.address),
      latitude,
      longitude,
      source: 'Pakomak' as const,
      sourceUrl: PAKOMAK_SOURCE_URL,
    }];
  });
}

async function fetchJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`location request failed: ${response.status}`);
  return response.json() as Promise<unknown>;
}

async function loadPakomak(signal: AbortSignal) {
  const outFields = [
    'objectid', 'named_location', 'address', 'municipality_name',
    'settlement_name', 'garbage_type', 'container_model',
  ].join(',');
  const pages = await Promise.all(PAKOMAK_PAGE_OFFSETS.map(offset => {
    const query = [
      'where=1%3D1',
      `outFields=${encodeURIComponent(outFields)}`,
      'returnGeometry=true',
      'outSR=4326',
      'orderByFields=objectid',
      `resultOffset=${offset}`,
      'resultRecordCount=500',
      'f=pjson',
    ].join('&');
    return fetchJson(`${PAKOMAK_QUERY_URL}?${query}`, signal);
  }));
  const locations = pages.flatMap(parsePakomakLocations);
  if (!locations.length) throw new Error('no Pakomak locations');
  return locations;
}

async function loadRecycle(signal: AbortSignal) {
  const locations = parseRecycleLocations(await fetchJson(RECYCLE_DATA_URL, signal));
  if (!locations.length) throw new Error('no Recycle.mk locations');
  return locations;
}

async function fetchRecyclingLocations(): Promise<CachedDataset> {
  const signal = new AbortController().signal;
  const results = await Promise.allSettled([loadPakomak(signal), loadRecycle(signal)]);
  const locations = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  if (!locations.length) throw new Error('no recycling locations');
  const dataset: CachedDataset = {
    version: LOCATION_CACHE_VERSION,
    savedAt: Date.now(),
    locations,
    sources: [
      results[0].status === 'fulfilled' ? 'Pakomak' : '',
      results[1].status === 'fulfilled' ? 'Recycle.mk' : '',
    ].filter(Boolean),
    partial: results.some(result => result.status === 'rejected'),
  };
  try { cacheFile().write(JSON.stringify(dataset)); } catch { /* The in-memory data is still usable. */ }
  memoryCache = dataset;
  return dataset;
}

function refreshRecyclingLocations() {
  if (!refreshPromise) {
    refreshPromise = fetchRecyclingLocations().finally(() => { refreshPromise = undefined; });
  }
  return refreshPromise;
}

async function readCachedLocations() {
  if (memoryCache) return memoryCache;
  try {
    const file = cacheFile();
    if (!file.exists) return undefined;
    const value = JSON.parse(await file.text()) as Partial<CachedDataset>;
    if (value.version !== LOCATION_CACHE_VERSION || !Number.isFinite(value.savedAt)
      || !Array.isArray(value.locations) || !value.locations.length
      || !Array.isArray(value.sources) || typeof value.partial !== 'boolean') return undefined;
    memoryCache = value as CachedDataset;
    return memoryCache;
  } catch {
    return undefined;
  }
}

export async function loadRecyclingLocations(_signal: AbortSignal, forceRefresh = false): Promise<RecyclingDataset> {
  if (forceRefresh) return refreshRecyclingLocations();
  const cached = await readCachedLocations();
  if (cached) {
    if (Date.now() - cached.savedAt > LOCATION_CACHE_MAX_AGE) {
      void refreshRecyclingLocations().catch(() => undefined);
    }
    return cached;
  }
  return refreshRecyclingLocations();
}

export function categoryMeta(category: WasteType) {
  return wasteTypes.find(type => type.key === category) ?? wasteTypes[0];
}

function groupLocations(locations: RecyclingLocation[], region: Region): MarkerGroup[] {
  const latitudePadding = region.latitudeDelta * 0.62;
  const longitudePadding = region.longitudeDelta * 0.62;
  const visible = locations.filter(location => (
    Math.abs(location.latitude - region.latitude) <= latitudePadding
    && Math.abs(location.longitude - region.longitude) <= longitudePadding
  ));
  const latitudeCell = Math.max(region.latitudeDelta / 10, 0.0007);
  const longitudeCell = Math.max(region.longitudeDelta / 7, 0.0007);
  const groups = new Map<string, RecyclingLocation[]>();
  visible.forEach(location => {
    const key = `${Math.floor(location.latitude / latitudeCell)}:${Math.floor(location.longitude / longitudeCell)}`;
    const group = groups.get(key);
    if (group) group.push(location);
    else groups.set(key, [location]);
  });
  return [...groups.entries()].map(([id, entries]) => ({
    id,
    latitude: entries.reduce((sum, entry) => sum + entry.latitude, 0) / entries.length,
    longitude: entries.reduce((sum, entry) => sum + entry.longitude, 0) / entries.length,
    locations: entries,
  }));
}

export function RecyclingMap({ onClose, initialType = 'ALL' }: { onClose?: () => void; initialType?: WasteType }) {
  const insets = useSafeAreaInsets();
  const { language, text: copy } = useLanguage();
  const map = useRef<MapView>(null);
  const centeredOnUser = useRef(false);
  const [locations, setLocations] = useState<RecyclingLocation[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [activeType, setActiveType] = useState<WasteType>(initialType);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState<Region>(macedonia);
  const [selected, setSelected] = useState<RecyclingLocation>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [partial, setPartial] = useState(false);
  const [reload, setReload] = useState(0);
  const [user, setUser] = useState<Coordinates>();
  const [mapReady, setMapReady] = useState(false);
  const specialistType = activeType === 'ELECTRONICS' || activeType === 'BATTERY';

  useEffect(() => {
    setActiveType(initialType);
    setSelected(undefined);
  }, [initialType]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setPartial(false);
    loadRecyclingLocations(controller.signal, reload > 0)
      .then(result => {
        if (controller.signal.aborted) return;
        setLocations(result.locations);
        setSources(result.sources);
        setPartial(result.partial);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    let active = true;
    currentCoordinates().then(coordinates => {
      if (active) setUser(coordinates);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!mapReady || !user || centeredOnUser.current) return;
    centeredOnUser.current = true;
    map.current?.animateToRegion({
      latitude: user.latitude,
      longitude: user.longitude,
      latitudeDelta: 0.035,
      longitudeDelta: 0.035,
    }, 320);
  }, [mapReady, user]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('mk');
    return locations.filter(location => {
      if (activeType !== 'ALL' && location.category !== activeType) return false;
      if (!needle) return true;
      return `${location.name} ${location.city} ${location.address}`
        .toLocaleLowerCase('mk')
        .includes(needle);
    });
  }, [activeType, locations, query]);

  const markerGroups = useMemo(() => groupLocations(filtered, region), [filtered, region]);

  useEffect(() => {
    if (query.trim().length < 2 || !filtered.length) return;
    map.current?.fitToCoordinates(
      filtered.slice(0, 500).map(location => ({ latitude: location.latitude, longitude: location.longitude })),
      { edgePadding: { top: 260, left: 42, right: 42, bottom: 110 }, animated: true },
    );
  }, [filtered, query]);

  function chooseType(type: WasteType) {
    setActiveType(type);
    setSelected(undefined);
  }

  function centerOnUser() {
    if (!user) return;
    setSelected(undefined);
    map.current?.animateToRegion({
      latitude: user.latitude,
      longitude: user.longitude,
      latitudeDelta: 0.035,
      longitudeDelta: 0.035,
    }, 260);
  }

  function chooseGroup(group: MarkerGroup) {
    if (group.locations.length === 1 || region.latitudeDelta < 0.008) {
      setSelected(group.locations[0]);
      return;
    }
    map.current?.animateToRegion({
      latitude: group.latitude,
      longitude: group.longitude,
      latitudeDelta: Math.max(0.006, region.latitudeDelta * 0.42),
      longitudeDelta: Math.max(0.006, region.longitudeDelta * 0.42),
    }, 280);
  }

  function openDirections(location: RecyclingLocation) {
    const coordinates = `${location.latitude},${location.longitude}`;
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${coordinates}`);
  }

  return <View style={s.mapScreen}>
    <MapView
      initialRegion={macedonia}
      loadingEnabled
      onMapReady={() => setMapReady(true)}
      onPress={() => setSelected(undefined)}
      onRegionChangeComplete={setRegion}
      ref={map}
      rotateEnabled={false}
      showsCompass={false}
      showsMyLocationButton={false}
      showsUserLocation={!!user}
      style={s.mapCanvas}
    >
      {markerGroups.map(group => {
        const single = group.locations.length === 1 ? group.locations[0] : undefined;
        return <Marker
          key={`${activeType}-${group.id}-${group.locations.length}`}
          coordinate={{ latitude: group.latitude, longitude: group.longitude }}
          onPress={event => {
            event.stopPropagation();
            chooseGroup(group);
          }}
          tracksViewChanges={false}
        >
          {single
            ? <View style={[s.mapPin, { backgroundColor: categoryMeta(single.category).color }]}><View style={s.mapPinCore} /></View>
            : <View style={s.mapCluster}><Text style={s.mapClusterText}>{group.locations.length}</Text></View>}
        </Marker>;
      })}
    </MapView>

    {user && !selected && <Pressable
      accessibilityRole="button"
      accessibilityLabel={copy('Центрирај на мојата локација', 'Center on my location')}
      onPress={centerOnUser}
      style={({ pressed }) => [s.mapLocate, { bottom: insets.bottom + 107 }, pressed && s.pressed]}
    >
      <Icon name="navigate" size={20} color={colors.ink} />
    </Pressable>}

    <View style={[s.mapControls, { paddingTop: insets.top + 7 }]}>
      <View style={s.mapSearch}>
        {onClose && <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy('Назад кон резултатот', 'Back to results')}
          onPress={onClose}
          style={({ pressed }) => [s.mapResultBack, pressed && s.pressed]}
        >
          <Icon name="chevron-back" size={19} />
        </Pressable>}
        <Icon name="search" size={18} color={colors.muted} />
        <TextInput
          accessibilityLabel={copy('Пребарај локација', 'Search locations')}
          onChangeText={setQuery}
          placeholder={copy('Град, адреса или место', 'City, address or place')}
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          style={s.mapSearchInput}
          value={query}
        />
        {!!query && <Pressable accessibilityRole="button" accessibilityLabel={copy('Исчисти пребарување', 'Clear search')} onPress={() => setQuery('')}>
          <Icon name="close-circle" size={20} color={colors.muted} />
        </Pressable>}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.mapFilters}>
        {wasteTypes.map(type => {
          const active = activeType === type.key;
          return <Pressable
            key={type.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => chooseType(type.key)}
            style={({ pressed }) => [s.mapFilter, active && s.mapFilterActive, pressed && s.pressed]}
          >
            <Icon name={type.icon as IconName} size={16} color={active ? colors.canvas : type.color} />
            <Text style={[s.mapFilterText, active && s.mapFilterTextActive]}>{language === 'mk' ? type.label : type.labelEn}</Text>
          </Pressable>;
        })}
      </ScrollView>
    </View>

    {specialistType && <View style={[s.mapSpecialist, { top: insets.top + 166 }]}>
      <View style={s.mapSpecialistIcon}>
        <Icon name={activeType === 'BATTERY' ? 'battery-half-outline' : 'hardware-chip-outline'} size={22} color={colors.teal} />
      </View>
      <View style={s.flex}>
        <Text style={s.cardTitle}>{activeType === 'BATTERY'
          ? copy('Пунктови за отпадни батерии', 'Waste-battery collection points')
          : copy('Пунктови за електричен отпад', 'Electrical-waste collection points')}</Text>
        <Text style={s.small}>{copy(
          'Овој отпад не оди во контејнер за амбалажа. Отвори ја официјалната мапа на Нула Отпад.',
          'This waste does not belong in a packaging bin. Open the official Nula Otpad map.',
        )}</Text>
      </View>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={copy('Отвори мапа на Нула Отпад', 'Open the Nula Otpad map')}
        onPress={() => void Linking.openURL(NULA_OTPAD_MAP_URL)}
        style={({ pressed }) => [s.mapRetry, pressed && s.pressed]}
      >
        <Icon name="open-outline" size={19} />
      </Pressable>
    </View>}

    {loading && !specialistType && <View style={s.mapLoading}>
      <ActivityIndicator color={colors.teal} />
      <Text style={s.mapLoadingText}>{copy('Ги вчитуваме локациите…', 'Loading locations…')}</Text>
    </View>}

    {error && !loading && !specialistType && <View style={[s.mapError, { top: insets.top + 166 }]}>
      <Icon name="cloud-offline-outline" size={22} />
      <View style={s.flex}>
        <Text style={s.cardTitle}>{copy('Мапата моментално не се вчитува', 'The map is not loading right now')}</Text>
        <Text style={s.small}>{copy('Провери ја врската и пробај повторно.', 'Check your connection and try again.')}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={copy('Пробај повторно', 'Try again')} onPress={() => setReload(value => value + 1)} style={s.mapRetry}>
        <Icon name="refresh" size={19} />
      </Pressable>
    </View>}

    {partial && !loading && !specialistType && <View style={[s.mapNotice, { top: insets.top + 166 }]}>
      <Icon name="information-circle" size={18} />
      <Text style={s.mapNoticeText}>{copy('Еден од изворите не е достапен. Прикажани се останатите локации.', 'One source is unavailable. The remaining locations are shown.')}</Text>
    </View>}

    {!loading && !error && !selected && !specialistType && <View style={[s.mapCount, { bottom: insets.bottom + 107 }]}>
      <View style={s.mapCountIcon}><Icon name="location" size={17} color={colors.canvas} /></View>
      <View>
        <Text style={s.mapCountText}>{filtered.length} {copy('места', 'places')}</Text>
        <Text style={s.mapCountSource}>{sources.join(' · ')}</Text>
      </View>
    </View>}

    {selected && <View style={[s.mapLocationCard, { bottom: 98, maxHeight: '55%', paddingBottom: insets.bottom + 14 }]}>
      <ScrollView showsVerticalScrollIndicator contentContainerStyle={{ paddingBottom: 4 }}>
        <View style={s.mapLocationTop}>
          <View style={[s.mapLocationIcon, { backgroundColor: `${categoryMeta(selected.category).color}1F` }]}>
            <Icon name={categoryMeta(selected.category).icon as IconName} size={22} color={categoryMeta(selected.category).color} />
          </View>
          <View style={s.flex}>
            <Text style={s.mapLocationType}>{language === 'mk' ? selected.kind : selected.kind === 'Контејнер' ? 'Bin' : 'Collection point'} · {language === 'mk' ? categoryMeta(selected.category).label : categoryMeta(selected.category).labelEn}</Text>
            <Text numberOfLines={2} style={s.mapLocationName}>{selected.name}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={copy('Затвори детали', 'Close details')} onPress={() => setSelected(undefined)} style={s.mapCardClose}>
            <Icon name="close" size={18} />
          </Pressable>
        </View>
        <Text numberOfLines={2} style={s.mapLocationAddress}>{[selected.city, selected.address].filter(Boolean).join(' · ') || copy('Адресата не е наведена во изворот.', 'No address listed by the source.')}</Text>
        <LocationFacts material={language === 'mk' ? categoryMeta(selected.category).label : categoryMeta(selected.category).labelEn}
          source={selected.source} sourceUrl={selected.sourceUrl} />
        <Pressable accessibilityRole="button" onPress={() => openDirections(selected)} style={({ pressed }) => [s.mapDirections, pressed && s.pressed]}>
          <Icon name="navigate" size={19} color={colors.canvas} />
          <Text style={s.mapDirectionsText}>{copy('Отвори насоки', 'Open directions')}</Text>
        </Pressable>
      </ScrollView>
    </View>}
  </View>;
}
