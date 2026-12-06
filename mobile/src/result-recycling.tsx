import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import MapView, { Marker, type Region } from 'react-native-maps';

import { currentCoordinates, geocodeAddress, type Coordinates } from './device-location';
import {
  categoryMeta,
  loadRecyclingLocations,
  macedonia,
  NULA_OTPAD_MAP_URL,
  type RecyclingLocation,
  type WasteType,
  wasteTypeForItem,
} from './recycling-map';
import { useLanguage } from './language';
import { LocationFacts } from './location-facts';
import type { Destination } from './pipeline';
import { colors, styles as s } from './styles';
import { Icon } from './ui';

function distanceKm(from: Coordinates, to: Coordinates) {
  const radians = (value: number) => value * Math.PI / 180;
  const latitude = radians(to.latitude - from.latitude);
  const longitude = radians(to.longitude - from.longitude);
  const a = Math.sin(latitude / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude))
    * Math.sin(longitude / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function distanceLabel(distance: number) {
  if (distance < 1) return `${Math.max(1, Math.round(distance * 1000))} м`;
  return `${distance.toFixed(distance < 10 ? 1 : 0)} км`;
}

function directions(location: RecyclingLocation) {
  const coordinates = `${location.latitude},${location.longitude}`;
  void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${coordinates}`);
}

export function ResultRecycling({ itemCategory, itemMaterial, itemType, destinations, onOpenMap }: {
  itemCategory: string;
  itemMaterial?: string | null;
  itemType?: string | null;
  destinations: Destination[];
  onOpenMap: (type: WasteType) => void;
}) {
  const { language, text } = useLanguage();
  const active = useRef(true);
  const [locations, setLocations] = useState<RecyclingLocation[]>([]);
  const [user, setUser] = useState<Coordinates>();
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(true);
  const [locationDenied, setLocationDenied] = useState(false);
  const [failed, setFailed] = useState(false);
  const preferredType = wasteTypeForItem(itemCategory, itemMaterial, itemType);
  const specialistType = preferredType === 'ELECTRONICS' || preferredType === 'BATTERY';

  async function locate() {
    setLocating(true);
    try {
      const position = await currentCoordinates();
      if (active.current) {
        setLocationDenied(false);
        setUser(position);
      }
    } catch {
      if (active.current) setLocationDenied(true);
    } finally {
      if (active.current) setLocating(false);
    }
  }

  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    setFailed(false);
    if (!preferredType) {
      setLoading(false);
      setLocating(false);
      return () => {
        active.current = false;
        controller.abort();
      };
    }
    if (specialistType) {
      setLoading(true);
      void locate();
      void (async () => {
        const specialistLocations: RecyclingLocation[] = [];
        // Geocode the small verified directory sequentially; Expo documents
        // geocoding as resource-intensive and discourages parallel bursts.
        for (const destination of destinations) {
          if (!destination.address) continue;
          try {
            const coordinates = await geocodeAddress(destination.address);
            if (!coordinates || controller.signal.aborted) continue;
            specialistLocations.push({
              id: `directory-${destination.id}`,
              name: destination.name,
              category: preferredType,
              kind: 'Собирно место',
              city: '',
              address: destination.address,
              latitude: coordinates.latitude,
              longitude: coordinates.longitude,
              source: 'Vredi',
              sourceUrl: destination.url || NULA_OTPAD_MAP_URL,
            });
          } catch {
            // The verified contact remains visible below even if native
            // geocoding cannot place its address on this device.
          }
        }
        if (active.current && !controller.signal.aborted) setLocations(specialistLocations);
      })().finally(() => {
        if (active.current && !controller.signal.aborted) setLoading(false);
      });
      return () => {
        active.current = false;
        controller.abort();
      };
    }
    setLoading(true);
    setLocating(true);
    void locate();
    loadRecyclingLocations(controller.signal)
      .then(result => {
        if (active.current) setLocations(result.locations);
      })
      .catch(() => {
        if (active.current) setFailed(true);
      })
      .finally(() => {
        if (active.current) setLoading(false);
      });
    return () => {
      active.current = false;
      controller.abort();
    };
  }, [destinations, preferredType, specialistType]);

  const relevant = useMemo(() => preferredType
    ? locations.filter(location => location.category === preferredType)
    : [], [locations, preferredType]);

  const nearby = useMemo(() => {
    if (!user) return [];
    return relevant
      .map(location => ({ location, distance: distanceKm(user, location) }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 3);
  }, [relevant, user]);

  const previewLocations = user ? nearby.map(entry => entry.location) : relevant.slice(0, 24);
  const latitudeDistance = nearby[0] ? Math.abs(nearby[0].location.latitude - (user?.latitude ?? 0)) * 2.4 : 0;
  const longitudeDistance = nearby[0] ? Math.abs(nearby[0].location.longitude - (user?.longitude ?? 0)) * 2.4 : 0;
  const maximumDelta = specialistType ? 2.15 : 0.055;
  const region: Region = user ? {
    latitude: user.latitude,
    longitude: user.longitude,
    latitudeDelta: Math.min(maximumDelta, Math.max(0.025, latitudeDistance)),
    longitudeDelta: Math.min(maximumDelta, Math.max(0.025, longitudeDistance)),
  } : macedonia;

  if (!preferredType) {
    return <View style={s.resultEmptyState}>
      <Text style={s.resultEmptyTitle}>{text('Потребно е специјализирано преземање', 'Specialist collection is needed')}</Text>
      <Text style={[s.small, s.resultSpecialistBody]}>{text(
        'Овој предмет не е амбалажа, затоа не прикажуваме погрешни контејнери за стакло, пластика или хартија. Провери ги потврдените опции подолу.',
        'This item is not packaging, so we do not show incorrect glass, plastic or paper bins. Check the verified options below.',
      )}</Text>
    </View>;
  }

  if (loading) {
    return <View style={s.resultMapLoading}>
      <ActivityIndicator color={colors.teal} />
      <Text style={s.resultMapLoadingText}>{text('Ги наоѓаме собирните места…', 'Finding collection points…')}</Text>
    </View>;
  }

  if (failed && !specialistType) {
    return <View style={s.resultEmptyState}>
      <Text style={s.resultEmptyTitle}>{text('Мапата моментално не е достапна', 'The map is currently unavailable')}</Text>
      <Text style={s.small}>{text('Отвори ја целата мапа и пробај повторно.', 'Open the full map and try again.')}</Text>
      <Pressable onPress={() => onOpenMap(preferredType)} style={({ pressed }) => [s.resultInlineAction, pressed && s.pressed]}>
        <Text style={s.resultInlineActionText}>{text('Отвори мапа', 'Open map')}</Text>
        <Icon name="arrow-forward" size={18} color={colors.canvas} />
      </Pressable>
    </View>;
  }

  const battery = preferredType === 'BATTERY';
  const openFullMap = () => specialistType
    ? void Linking.openURL(NULA_OTPAD_MAP_URL)
    : onOpenMap(preferredType);

  return <>
    {specialistType && <View style={s.resultEmptyState}>
      <View style={s.resultSpecialistHeading}>
        <View style={s.resultSpecialistIcon}>
          <Icon name={battery ? 'battery-half-outline' : 'hardware-chip-outline'} size={21} color={colors.teal} />
        </View>
        <Text style={[s.resultEmptyTitle, s.flex]}>{battery
          ? text('Пунктови за отпадни батерии', 'Waste-battery collection points')
          : text('Пунктови за електричен отпад', 'Electrical-waste collection points')}</Text>
      </View>
      <Text style={[s.small, s.resultSpecialistBody]}>{text(
        battery
          ? 'Батериите се носат во означен пункт или кај специјализиран преземач.'
          : 'Електрониката се носи во пункт за е-отпад или кај специјализиран преземач.',
        battery
          ? 'Take batteries to a marked battery point or specialist collector.'
          : 'Take electronics to an e-waste point or specialist collector.',
      )}</Text>
      <Pressable accessibilityRole="link" onPress={openFullMap}
        style={({ pressed }) => [s.resultInlineAction, pressed && s.pressed]}>
        <Text style={s.resultInlineActionText}>{text('Официјална мапа на пунктови', 'Official collection-point map')}</Text>
        <Icon name="open-outline" size={18} color={colors.canvas} />
      </Pressable>
    </View>}
    <View style={s.resultMapSection}>
    <View style={s.resultSectionHeading}>
      <View style={s.flex}>
        <Text style={s.resultSectionTitle}>{user ? text('Најблиску до тебе', 'Closest to you') : text('Собирни места', 'Collection points')}</Text>
        <Text style={s.resultSectionBody}>{user
          ? text('Подредени според твојата моментална локација.', 'Sorted using your current location.')
          : text('Дозволи локација за да ги подредиме по близина.', 'Allow location to sort by distance.')}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={text('Отвори цела мапа', 'Open full map')} onPress={openFullMap} style={({ pressed }) => [s.resultMapOpen, pressed && s.pressed]}>
        <Icon name="expand-outline" size={19} />
      </Pressable>
    </View>

    <View style={s.resultMapFrame}>
      <MapView
        key={user ? 'nearby-map' : 'country-map'}
        initialRegion={region}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        showsCompass={false}
        showsUserLocation={!!user}
        style={s.resultMapCanvas}
      >
        {previewLocations.map(location => <Marker
          key={location.id}
          coordinate={{ latitude: location.latitude, longitude: location.longitude }}
          tracksViewChanges={false}
        >
          <View style={[s.resultMapPin, { backgroundColor: categoryMeta(location.category).color }]}>
            <View style={s.mapPinCore} />
          </View>
        </Marker>)}
      </MapView>
      <View pointerEvents="none" style={s.resultMapFade} />
      <Pressable accessibilityRole="button" accessibilityLabel={text('Отвори цела мапа', 'Open full map')} onPress={openFullMap} style={({ pressed }) => [s.resultMapBadge, pressed && s.pressed]}>
        <Icon name="map-outline" size={15} color={colors.canvas} />
        <Text style={s.resultMapBadgeText}>{text('Цела мапа', 'Full map')}</Text>
      </Pressable>
    </View>

    {(locating || locationDenied) && !user && <Pressable
      accessibilityRole="button"
      disabled={locating}
      onPress={() => void locate()}
      style={({ pressed }) => [s.locationPrompt, pressed && s.pressed]}
    >
      {locating ? <ActivityIndicator size="small" color={colors.teal} /> : <Icon name="navigate-outline" size={19} />}
      <View style={s.flex}>
        <Text style={s.locationPromptTitle}>{locating ? text('Ја бараме твојата локација', 'Finding your location') : text('Прикажи ги најблиските места', 'Show the nearest places')}</Text>
        {!locating && <Text style={s.small}>{text('Локацијата се користи само додека ја гледаш мапата.', 'Your location is used only while viewing the map.')}</Text>}
      </View>
      {!locating && <Icon name="chevron-forward" size={18} color={colors.muted} />}
    </Pressable>}

    {!!nearby.length && <View style={s.nearbyList}>
      {nearby.map(({ location, distance }, index) => <View key={location.id} style={index > 0 && s.divider}>
        <Pressable
        accessibilityRole="link"
        onPress={() => directions(location)}
        style={({ pressed }) => [s.nearbyRow, pressed && s.pressed]}
      >
        <View style={s.nearbyDistance}><Text style={s.nearbyDistanceText}>{distanceLabel(distance)}</Text></View>
        <View style={s.flex}>
          <Text style={s.cardTitle}>{location.name}</Text>
          <Text numberOfLines={2} style={s.small}>{[location.city, location.address].filter(Boolean).join(' · ') || location.kind}</Text>
        </View>
        <Icon name="navigate-outline" size={19} />
        </Pressable>
        <View style={{ paddingHorizontal: 13 }}>
          <LocationFacts material={language === 'mk' ? categoryMeta(location.category).label : categoryMeta(location.category).labelEn}
            source={location.source} sourceUrl={location.sourceUrl} />
        </View>
      </View>)}
    </View>}
    </View>
  </>;
}
