import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { AppButton, StatusChip } from '@/components/ui';
import type { LatLng, Pickup } from '@/data/model';
import { estimateEta, formatEta, openNavigation, type Eta } from '@/lib/navigation';
import { colors, fonts, tabular, type } from '@/theme';

const SIDE = 20; // space to the left of the focused card
const GAP = 12; // space between cards
const PEEK = 28; // how much of the next card shows, so it's clear the row scrolls

/**
 * Today's stops as a row of cards you swipe sideways. The card in focus is the selected stop: it is
 * outlined in hi-vis yellow and full size, the others sit a little smaller. Swiping to another card
 * selects that stop (the map flies there); picking a stop any other way, such as tapping its pin,
 * slides its card into view.
 */
export function StopCarousel({
  pickups,
  selectedId,
  nextId,
  me,
  selectedEta,
  noLocationNote,
  bottomInset,
  onSelect,
  onHeight,
}: {
  pickups: Pickup[];
  selectedId: string | undefined;
  nextId: string | undefined;
  /** The driver's position, if known. */
  me: LatLng | undefined;
  /** Drive distance and time for the selected stop (from the Routes API, or an estimate). */
  selectedEta: Eta | undefined;
  /** What to say instead of a distance when we don't know where the driver is. */
  noLocationNote: string;
  /** Room to leave at the bottom for the floating tab bar. */
  bottomInset: number;
  onSelect: (id: string) => void;
  /** Reports how tall the whole strip is, so the map can keep its content above it. */
  onHeight: (height: number) => void;
}) {
  const { width } = useWindowDimensions();
  const cardW = width - SIDE - GAP - PEEK;
  const interval = cardW + GAP;
  const listRef = useRef<FlatList<Pickup>>(null);
  const index = Math.max(
    pickups.findIndex((p) => p.id === selectedId),
    0,
  );

  // Slide the chosen card into view when the selection changes from outside (a pin was tapped, the
  // map was opened from a pickup). The list opens on the selected card by itself, so the first run
  // has nothing to do, and after a swipe the list is already there.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) listRef.current?.scrollToOffset({ offset: index * interval, animated: true });
    opened.current = true;
  }, [index, interval]);

  // Only a scroll the driver started with a finger may select a stop. Scrolling the list from code
  // (above) also reports "momentum ended", sometimes part-way, and treating that as a swipe would
  // select the wrong card and send the map to the wrong stop.
  const dragging = useRef(false);
  const settleAt = (x: number) => {
    dragging.current = false;
    const i = Math.min(Math.max(Math.round(x / interval), 0), pickups.length - 1);
    const p = pickups[i];
    if (p && p.id !== selectedId) onSelect(p.id);
  };
  const onSettle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (dragging.current) settleAt(e.nativeEvent.contentOffset.x);
  };
  // A drag let go exactly on a card has nothing left to slide, so no "momentum ended" follows it.
  const onDragEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    if (dragging.current && Math.abs(x - Math.round(x / interval) * interval) < 1) settleAt(x);
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: bottomInset }]}
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
    >
      <FlatList
        ref={listRef}
        data={pickups}
        keyExtractor={(p) => p.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        // One card per swipe, snapping so the focused card always sits at the same place.
        snapToInterval={interval}
        snapToAlignment="start"
        decelerationRate="fast"
        disableIntervalMomentum
        // Opens already on the selected card, so there's no flash of the first one.
        initialScrollIndex={index}
        getItemLayout={(_, i) => ({ length: interval, offset: interval * i, index: i })}
        // Room on the right so the last card can scroll to the same spot as the others.
        contentContainerStyle={[styles.row, { paddingRight: width - SIDE - interval }]}
        onScrollBeginDrag={() => {
          dragging.current = true;
        }}
        onScrollEndDrag={onDragEnd}
        onMomentumScrollEnd={onSettle}
        accessibilityLabel="Today's stops. Swipe sideways to choose a stop."
        renderItem={({ item }) => {
          const eta =
            me && item.coords
              ? item.id === selectedId && selectedEta
                ? selectedEta
                : estimateEta(me, item.coords)
              : undefined;
          return (
            <View style={{ width: cardW, marginRight: GAP }}>
              <StopCard
                pickup={item}
                total={pickups.length}
                selected={item.id === selectedId}
                isNext={item.id === nextId}
                eta={eta}
                note={item.coords ? noLocationNote : 'No map position for this stop.'}
                onSelect={() => onSelect(item.id)}
              />
            </View>
          );
        }}
      />
    </View>
  );
}

function StopCard({
  pickup,
  total,
  selected,
  isNext,
  eta,
  note,
  onSelect,
}: {
  pickup: Pickup;
  total: number;
  selected: boolean;
  isNext: boolean;
  eta: Eta | undefined;
  note: string;
  onSelect: () => void;
}) {
  // The chosen card springs up to full size; the others settle a little smaller.
  const [scale] = useState(() => new Animated.Value(selected ? 1 : 0.94));
  useEffect(() => {
    Animated.spring(scale, { toValue: selected ? 1 : 0.94, friction: 7, tension: 140, useNativeDriver: true }).start();
  }, [selected, scale]);

  const shown = eta ? formatEta(eta) : undefined;

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onSelect}
        accessibilityLabel={`${isNext ? 'Next stop' : 'Stop'} ${pickup.stop} of ${total}, ${pickup.customer}${selected ? ', selected' : ''}`}
        accessibilityState={{ selected }}
        style={[styles.card, selected && styles.cardSelected]}
      >
        <View style={styles.rowBetween}>
          <Text style={type.label}>
            {isNext ? 'Next stop' : 'Stop'} · {pickup.stop} of {total}
          </Text>
          <StatusChip status={pickup.status} size="sm" />
        </View>
        <View style={{ gap: 2 }}>
          <Text style={styles.customer} numberOfLines={1}>
            {pickup.customer}
          </Text>
          <Text style={[styles.address, tabular]} numberOfLines={1}>
            {pickup.address} · {pickup.window}
          </Text>
        </View>
        {shown ? (
          <View
            style={{ flexDirection: 'row', alignItems: 'baseline', gap: 18 }}
            accessibilityLabel={`${shown.km} kilometres, about ${shown.min} minutes`}
          >
            <Text style={[styles.distance, tabular]}>{shown.km} km</Text>
            <Text style={[styles.distance, tabular]}>~{shown.min} min</Text>
            {eta?.approx && <Text style={styles.approx}>estimate</Text>}
          </View>
        ) : (
          <Text style={styles.address}>{note}</Text>
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <AppButton
            label="Start navigation"
            icon="navigate"
            variant="hiVis"
            style={{ flex: 1 }}
            onPress={() => openNavigation(pickup)}
          />
          <AppButton
            label="Details"
            variant="outline"
            onPress={() => router.push({ pathname: '/pickup/[id]', params: { id: pickup.id } })}
          />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  row: { paddingLeft: SIDE, paddingVertical: 6 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 16,
    gap: 12,
    // A fixed-width outline that's invisible until the card is selected, so selecting never shifts the layout.
    borderWidth: 3,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  cardSelected: { borderColor: colors.hiVis },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  customer: { fontFamily: fonts.condBold, fontSize: 28, lineHeight: 31, color: colors.ink },
  address: { fontFamily: fonts.regular, fontSize: 16, color: colors.muted },
  distance: { fontFamily: fonts.condBold, fontSize: 30, color: colors.distance },
  approx: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted },
});
