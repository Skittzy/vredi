import * as Location from 'expo-location';

export type Coordinates = { latitude: number; longitude: number };

const LOCATION_MAX_AGE = 5 * 60 * 1000;
let cached: { coordinates: Coordinates; savedAt: number } | undefined;
let pending: Promise<Coordinates> | undefined;
let permissionPending: Promise<boolean> | undefined;
const geocodeCache = new Map<string, Coordinates>();

async function foregroundLocationAllowed() {
  if (permissionPending) return permissionPending;
  permissionPending = (async () => {
    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== 'granted' && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    return permission.status === 'granted';
  })().finally(() => { permissionPending = undefined; });
  return permissionPending;
}

export async function currentCoordinates(): Promise<Coordinates> {
  if (cached && Date.now() - cached.savedAt < LOCATION_MAX_AGE) return cached.coordinates;
  if (pending) return pending;

  pending = (async () => {
    if (!await foregroundLocationAllowed()) throw new Error('location permission denied');

    const last = await Location.getLastKnownPositionAsync({
      maxAge: LOCATION_MAX_AGE,
      requiredAccuracy: 1_000,
    });
    const position = last ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const coordinates = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
    cached = { coordinates, savedAt: Date.now() };
    return coordinates;
  })().finally(() => { pending = undefined; });

  return pending;
}

export async function geocodeAddress(address: string): Promise<Coordinates | undefined> {
  const key = address.trim().toLocaleLowerCase('mk');
  if (!key) return undefined;
  const existing = geocodeCache.get(key);
  if (existing) return existing;
  // Android requires foreground permission before geocoding. The result page
  // already requests this permission to sort collection points by distance.
  if (!await foregroundLocationAllowed()) return undefined;
  const [result] = await Location.geocodeAsync(address);
  if (!result || !Number.isFinite(result.latitude) || !Number.isFinite(result.longitude)) return undefined;
  const coordinates = { latitude: result.latitude, longitude: result.longitude };
  geocodeCache.set(key, coordinates);
  return coordinates;
}
