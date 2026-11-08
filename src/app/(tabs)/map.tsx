import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, type MapStyleElement } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { StopCarousel } from '@/components/StopCarousel';
import { useTabBarInset } from '@/components/TabBar';
import { StopMarker } from '@/components/ui';
import type { LatLng, Pickup } from '@/data/model';
import { usePickups } from '@/data/pickups';
import { locationProblem, useDriverLocation } from '@/lib/location';
import { useEta } from '@/lib/navigation';
import { colors, fonts } from '@/theme';

// Downtown Toronto, used until the stops have loaded.
const START_REGION = { latitude: 43.6532, longitude: -79.3832, latitudeDelta: 0.12, longitudeDelta: 0.12 };

// Hide shops, transit and other points of interest so the stops stand out.
const MAP_STYLE: MapStyleElement[] = [
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

// How far the map zooms in on a stop that has been picked. Google Maps (Android) reads this as a zoom
// level and Apple Maps (iOS) as the camera's height above the ground in metres, so each gets the
// one it understands and ignores the other.
const CLOSE_UP = { zoom: 15, altitude: 5000 };

// Screen 4 · Route Map
export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const tabInset = useTabBarInset();
  const { pickups, nextPickup } = usePickups();
  // `stop` says which pickup to open on; `t` changes every time, so opening the same pickup twice still refocuses.
  const { stop: focusId, t: focusNonce } = useLocalSearchParams<{ stop?: string; t?: string }>();
  const { location, coords: me, fix } = useDriverLocation();
  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);
  // How tall the stop cards (and the tab bar under them) are. Zero until they have been measured, and
  // the first view waits for that, so it frames the stops in the space that is really left.
  const [sheetH, setSheetH] = useState(0);
  const [selectedId, setSelectedId] = useState<string | undefined>(focusId);
  // Counts every time a stop is picked, even one that is already selected, so its pin plays the highlight again.
  const [picks, setPicks] = useState(0);

  // Opening the map from a pickup's details selects that pickup.
  const focusKey = focusId ? `${focusId}:${focusNonce ?? ''}` : undefined;
  const [seenFocusKey, setSeenFocusKey] = useState(focusKey);
  if (focusKey !== seenFocusKey) {
    setSeenFocusKey(focusKey);
    setSelectedId(focusId);
    setPicks((n) => n + 1);
  }

  const selected = pickups.find((p) => p.id === selectedId) ?? nextPickup ?? pickups[pickups.length - 1];
  const doneCount = pickups.filter((p) => p.status === 'completed').length;
  const etaResult = useEta(me, selected?.coords);
  const problem = locationProblem(location);
  const noLocationNote = location.state === 'loading' ? 'Finding your location…' : 'Turn on location to see the distance.';

  const stopCoords = useMemo(
    () => pickups.map((p) => p.coords).filter((c): c is LatLng => !!c),
    [pickups],
  );
  // The map keeps its content between the title bar at the top and the cards at the bottom (see
  // `mapPadding` below), so flying to a stop centres it in the space that is left. fitToCoordinates
  // adds its own edge padding on top of that, so this is only the breathing room around the pins:
  // putting the height of the cards in here too counted it twice and squeezed every stop into the top.
  const barH = insets.top + 90;
  const sheetKnown = sheetH > 0;
  // The sides leave room for the "Next · Name" tag, which is wider than the pin it belongs to.
  const padding = { top: 24, right: 64, bottom: 48, left: 64 };

  // Frame every stop, plus the driver if we know where they are.
  const fitAll = (withMe = true) => {
    const points = withMe && me ? [...stopCoords, me] : stopCoords;
    if (points.length) mapRef.current?.fitToCoordinates(points, { edgePadding: padding, animated: true });
  };

  const flyTo = (center: LatLng) => mapRef.current?.animateCamera({ center, ...CLOSE_UP }, { duration: 600 });

  // Picking a stop (tapping its pin or card, or swiping to its card) selects it and flies the camera there.
  const choose = (id: string) => {
    const stop = pickups.find((p) => p.id === id);
    if (!stop) return;
    setSelectedId(id);
    setPicks((n) => n + 1);
    if (stop.coords) flyTo(stop.coords);
  };

  // Arriving from a pickup's details flies to that pickup. Otherwise the first view frames all of
  // today's stops, once the map and the stops have both loaded.
  const focusCoords = pickups.find((p) => p.id === focusId)?.coords;
  const framed = useRef(false);
  const flownFor = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!mapReady || !sheetKnown) return;
    // The map padding is set in the same instant the map becomes ready, and Android drops a camera
    // move that starts then (the map stayed on its starting view, so the stops were never framed).
    // Starting the move a moment later lets the padding settle first.
    const timer = setTimeout(() => {
      if (focusCoords && focusKey) {
        // Once per visit: later changes to the list of stops must not drag the camera back here.
        if (flownFor.current !== focusKey) {
          flownFor.current = focusKey;
          framed.current = true;
          flyTo(focusCoords);
        }
      } else if (!framed.current && stopCoords.length) {
        framed.current = true;
        fitAll();
      }
    }, 400);
    return () => clearTimeout(timer);
    // flyTo and fitAll read the latest padding and position; re-running for those would jump the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, sheetKnown, focusKey, focusCoords?.latitude, focusCoords?.longitude, stopCoords.length]);

  // The location button centres on the driver, or shows every stop when we don't know where they are.
  const recentre = () => {
    if (me) flyTo(me);
    else fitAll(false);
  };

  return (
    <View style={styles.screen}>
      {/* No `provider` on purpose: Android uses Google Maps and iOS uses Apple Maps. Forcing Google on
          iOS needs an iOS Maps key and native setup this project doesn't have, and without it the map
          silently draws nothing (blank grey screen). */}
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={START_REGION}
        customMapStyle={MAP_STYLE}
        showsUserLocation={location.state === 'ready'}
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
        // Setting padding before the native map exists is a known cause of the Android
        // "Attempt to invoke virtual method ... on a null object reference" crash.
        mapPadding={mapReady && sheetKnown ? { top: barH, right: 0, bottom: sheetH, left: 0 } : undefined}
        onMapReady={() => setMapReady(true)}
        accessibilityLabel="Map of today's stops"
      >
        {pickups.map((p) => {
          if (!p.coords) return null;
          const isNext = p.id === nextPickup?.id;
          const isSelected = p.id === selected?.id;
          return (
            <StopPin
              key={`${p.id}${redrawKey(`${p.status}|${isNext}|${isSelected}|${isSelected ? picks : 0}`)}`}
              pickup={p}
              coords={p.coords}
              isNext={isNext}
              selected={isSelected}
              picks={picks}
              onPress={() => choose(p.id)}
            />
          );
        })}
        {nextPickup?.coords && (
          <NextLabel
            key={`next-label${redrawKey(nextPickup.customer)}`}
            coords={nextPickup.coords}
            name={nextPickup.customer.split(' ')[0]}
            onPress={() => choose(nextPickup.id)}
          />
        )}
      </MapView>

      <View style={[styles.topBar, { top: insets.top + 16 }]} pointerEvents="box-none">
        <View style={styles.titleCard}>
          <Text style={styles.title} accessibilityRole="header">
            Today&apos;s route
          </Text>
          <Text style={styles.titleMeta}>
            {pickups.length} stops · {doneCount} done
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={me ? 'Re-centre on my location' : 'Show all stops'}
          onPress={recentre}
          style={({ pressed }) => [styles.locateButton, pressed && { opacity: 0.8 }]}
        >
          <Icon name="locate" size={24} color={colors.location} />
        </Pressable>
      </View>

      {problem && (
        <View style={[styles.banner, { top: insets.top + 96 }]}>
          <Text style={styles.bannerText}>{problem}</Text>
          <Pressable accessibilityRole="button" onPress={fix} hitSlop={8}>
            <Text style={styles.bannerAction}>Turn on</Text>
          </Pressable>
        </View>
      )}

      {selected && (
        // The cards float above the glass tab bar; the map keeps its content above them.
        <StopCarousel
          pickups={pickups}
          selectedId={selected.id}
          nextId={nextPickup?.id}
          me={me}
          selectedEta={etaResult}
          noLocationNote={noLocationNote}
          bottomInset={tabInset}
          onSelect={choose}
          onHeight={(h) => h > 0 && setSheetH(h)}
        />
      )}
    </View>
  );
}

// Google Maps on Android draws a custom marker as a still picture of its view, taken while the marker
// is new. A marker whose content changes afterwards is never redrawn (switching `tracksViewChanges`
// back on does not help), so a pin that changes, say a stop being completed or chosen, must be a
// new marker: a new key remounts it. iOS pins are live views that simply update, and remounting
// one would nudge it off its spot until the map next moves, so there the key stays the same.
const redrawKey = (look: string) => (Platform.OS === 'android' ? `-${look}` : '');

// How long a new marker is watched for changes (the fonts and icon loading, the selection
// animation), then it stops; watching all the time redraws it every frame and the map stutters.
const TRACK_MS = 1600;

function useTrackViewChanges(ms = TRACK_MS) {
  const [tracks, setTracks] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setTracks(false), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return tracks;
}

// Room around the circle inside its marker for the highlight ring and the little bounce.
const PIN_PAD = 10;

// A numbered stop on the map. Its marker is a square centred on the circle, so the circle sits exactly
// on the stop's coordinate on both maps (Apple Maps centres a marker on its position, and
// `anchor` does the same for Google Maps). Picking a stop makes its pin pop, draws a yellow ring
// around it and sends out one ripple, so it's clear which destination was chosen.
function StopPin({
  pickup,
  coords,
  isNext,
  selected,
  picks,
  onPress,
}: {
  pickup: Pickup;
  coords: LatLng;
  isNext: boolean;
  selected: boolean;
  picks: number;
  onPress: () => void;
}) {
  const size = isNext ? 48 : 36; // the circle StopMarker draws
  const box = size + PIN_PAD * 2;
  const [pop] = useState(() => new Animated.Value(1));
  const [ring] = useState(() => new Animated.Value(0));
  const [ripple] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!selected) {
      pop.setValue(1);
      ring.setValue(0);
      ripple.setValue(0);
      return;
    }
    pop.setValue(0.7);
    ring.setValue(0);
    ripple.setValue(0);
    // The JavaScript driver, on purpose: these views live inside a map marker whose picture is taken
    // from their props, and values animated on the native side are not part of those props.
    Animated.parallel([
      Animated.spring(pop, { toValue: 1.12, friction: 4, tension: 160, useNativeDriver: false }),
      Animated.spring(ring, { toValue: 1, friction: 5, tension: 140, useNativeDriver: false }),
      Animated.timing(ripple, { toValue: 1, duration: 800, easing: Easing.out(Easing.quad), useNativeDriver: false }),
    ]).start();
  }, [selected, picks, pop, ring, ripple]);

  const tracks = useTrackViewChanges();

  return (
    <Marker
      coordinate={coords}
      onPress={onPress}
      tracksViewChanges={tracks}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={selected ? 30 : isNext ? 20 : 10}
      accessibilityLabel={`Stop ${pickup.stop}, ${pickup.customer}${pickup.status === 'completed' ? ', completed' : ''}${isNext ? ', next stop' : ''}${selected ? ', selected' : ''}`}
    >
      <View pointerEvents="none" style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
        {selected && (
          <>
            <Animated.View
              style={[
                styles.ripple,
                {
                  width: size,
                  height: size,
                  opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
                  transform: [{ scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [1, 1.4] }) }],
                },
              ]}
            />
            <Animated.View
              style={[
                styles.ring,
                {
                  width: size + 14,
                  height: size + 14,
                  opacity: ring,
                  transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
                },
              ]}
            />
          </>
        )}
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          <StopMarker pickup={pickup} isNext={isNext} />
        </Animated.View>
      </View>
    </Marker>
  );
}

// The "Next · Name" tag floating above the next stop's pin. It is its own marker, centred on the
// stop like the pin is: the tag sits at the top of a taller, otherwise empty box, so its centre (the
// coordinate) is the middle of the box on both maps. It stays under the pins, so it never blocks a tap
// on a stop beside it.
const NEXT_RADIUS = 24; // half of the next stop's pin
const LABEL_H = 28;
const LABEL_GAP = 8;
const LABEL_REACH = NEXT_RADIUS + LABEL_GAP + LABEL_H / 2; // from the coordinate up to the tag's middle

function NextLabel({ coords, name, onPress }: { coords: LatLng; name: string; onPress: () => void }) {
  const tracks = useTrackViewChanges(800);
  return (
    <Marker
      coordinate={coords}
      onPress={onPress}
      tracksViewChanges={tracks}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={5}
      accessible={false}
    >
      <View pointerEvents="none" style={{ height: (LABEL_REACH + LABEL_H / 2) * 2, alignItems: 'center' }}>
        <View style={styles.nextLabel}>
          <Text style={styles.nextLabelText} numberOfLines={1}>
            Next · {name}
          </Text>
        </View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.mapGround, overflow: 'hidden' },
  nextLabel: {
    height: LABEL_H,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: colors.ink,
    justifyContent: 'center',
  },
  nextLabelText: { fontFamily: fonts.bold, fontSize: 13, color: colors.surface },
  // The steady outline that stays on the selected stop after it has bounced in.
  ring: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 4,
    borderColor: colors.hiVis,
  },
  // One ripple that spreads out from the pin and fades.
  ripple: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: colors.hiVis,
  },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  title: { fontFamily: fonts.condBold, fontSize: 22, lineHeight: 25, color: colors.ink },
  titleMeta: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted },
  locateButton: {
    width: 52,
    height: 52,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  banner: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: colors.ink,
  },
  bannerText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.surface },
  bannerAction: { fontFamily: fonts.bold, fontSize: 15, color: colors.hiVis },
});
