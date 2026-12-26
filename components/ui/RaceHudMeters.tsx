import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { raceHudColors as C } from './raceHudTheme';

type BoostProps = { value: number; max: number; lives?: number };
type VacuumProps = { percent: number; ready: boolean; label: string };

const clamp01 = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const percentWidth = (value: number): `${number}%` => `${clamp01(value) * 100}%`;
const BOOST_SEGMENTS = 10;

const RaceBoostMeter = memo(function RaceBoostMeter({ value, max, lives }: BoostProps) {
  const fraction = clamp01(max > 0 ? value / max : 0);
  return (
    <View pointerEvents="none" style={styles.boost}>
      <View style={styles.boostHeader}>
        <Text style={styles.boostLabel}>BOOST</Text>
        <Text numberOfLines={1} style={styles.boostValue}>
          {value}/{max}{lives !== undefined ? `   ·   ♥ ${lives}` : ''}
        </Text>
      </View>
      <View style={styles.segments}>
        {Array.from({ length: BOOST_SEGMENTS }, (_, index) => (
          <View key={index} style={styles.segment}>
            <View style={[
              styles.segmentFill,
              { width: percentWidth(fraction * BOOST_SEGMENTS - index) },
            ]} />
          </View>
        ))}
      </View>
    </View>
  );
});

const RaceVacuumMeter = memo(function RaceVacuumMeter({ percent, ready, label }: VacuumProps) {
  const fraction = clamp01(percent / 100);
  const accent = ready ? C.nitro : C.yellow;
  return (
    <View pointerEvents="none" style={[styles.vacuum, ready && styles.vacuumReady]}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.vacuumLabel}>
        {label}
      </Text>
      <Text style={[styles.vacuumValue, { color: accent }]}>
        {Math.round(fraction * 100)}%
      </Text>
      <View style={styles.vacuumTrack}>
        <View style={[styles.vacuumFill, { width: percentWidth(fraction), backgroundColor: accent }]} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  boost: { height: 27, marginTop: 3, paddingHorizontal: 2, justifyContent: 'center', gap: 3 },
  boostHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  boostLabel: { color: C.muted, fontWeight: '800', fontSize: 8, letterSpacing: 1 },
  boostValue: { flexShrink: 1, color: C.text, fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'] },
  segments: { height: 7, flexDirection: 'row', gap: 3 },
  segment: { flex: 1, backgroundColor: C.surface, overflow: 'hidden', borderRadius: 2 },
  segmentFill: { height: '100%', backgroundColor: C.boost },
  vacuum: {
    flexShrink: 1, width: 57, minWidth: 43, height: 52,
    paddingHorizontal: 5, paddingVertical: 5, gap: 3,
    justifyContent: 'center', alignItems: 'center',
    backgroundColor: C.surfaceDeep, borderWidth: 1, borderColor: C.stroke, borderRadius: 7,
  },
  vacuumReady: { borderColor: C.nitro },
  vacuumLabel: { color: C.muted, fontSize: 7, fontWeight: '800', textTransform: 'uppercase' },
  vacuumValue: { fontSize: 14, lineHeight: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  vacuumTrack: { width: '100%', height: 4, borderRadius: 2, backgroundColor: C.surface, overflow: 'hidden' },
  vacuumFill: { height: '100%', borderRadius: 2 },
});

export { RaceBoostMeter, RaceVacuumMeter };
