import React, { memo, useEffect, useMemo, useRef } from "react";
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";

const SMOKE_PUFF = require("@/assets/images/components/effects/race_motion/smoke_puff.png");
const SPEED_STREAK = require("@/assets/images/components/effects/race_motion/speed_streak.png");

export type RaceTrailMode = "none" | "smoke" | "nitro";

type TrailInput = {
  enabled: boolean;
  speedKmh: number;
  grounded: boolean;
  drive?: number;
  oil?: boolean;
  nitro?: boolean;
};

// Somente apresentação. Nunca altera velocidade, dano, boost ou cooldowns.
export function getRaceTrailMode({
  enabled, speedKmh, grounded, drive = 0, oil = false, nitro = false,
}: TrailInput): RaceTrailMode {
  if (!enabled || !Number.isFinite(speedKmh) || speedKmh < 12) return "none";
  if (grounded && oil) return "smoke";
  if (nitro) return "nitro";
  if (!grounded) return "none";
  if (drive < -0.35 && speedKmh >= 35) return "smoke";
  if (drive > 0.70 && speedKmh < 80) return "smoke";
  return "none";
}

// Um único relógio nativo de animação por corrida, compartilhado por todos
// os emissores. Sem setState por partícula, timers JS ou arrays que crescem.
export function useRaceMotionClock(enabled: boolean): Animated.Value {
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!enabled) return;
    phase.setValue(0);
    const loop = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: 720,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
      phase.stopAnimation();
    };
  }, [enabled, phase]);
  return phase;
}

const STREAM_LAYOUT = [
  { x: 0.06, y: 0.43, width: 64, height: 3 },
  { x: 0.46, y: 0.61, width: 98, height: 4 },
  { x: 0.18, y: 0.76, width: 118, height: 4 },
  { x: 0.73, y: 0.88, width: 72, height: 3 },
];

export function getRaceStreakOpacity(enabled: boolean, speedKmh: number, nitro: boolean): number {
  if (!enabled || !Number.isFinite(speedKmh) || speedKmh < 20) return 0;
  const intensity = Math.min(1, Math.max(0, (speedKmh - 90) / 100));
  return nitro ? Math.min(0.68, 0.34 + intensity * 0.34) : intensity * 0.38;
}

// As linhas de vento usam o MESMO deslocamento do cenário: seguem a velocidade
// real e ficam atrás dos carros e abaixo da camada do HUD.
export const RaceSpeedStreaks = memo(function RaceSpeedStreaks({
  ground, travel, enabled, speedKmh, nitro,
}: {
  ground: number;
  travel: Animated.Value;
  enabled: boolean;
  speedKmh: number;
  nitro: boolean;
}) {
  const { width } = useWindowDimensions();
  const height = Math.max(0, ground);
  const period = Math.max(280, Math.round(width * 0.58));
  const copies = Math.ceil(width / period) + 1;
  const translateX = useMemo(
    () => Animated.multiply(Animated.modulo(Animated.multiply(travel, 3.2), period), -1),
    [travel, period],
  );
  const opacity = getRaceStreakOpacity(enabled, speedKmh, nitro);
  if (opacity <= 0 || height <= 0) return null;
  return (
    <View pointerEvents="none" style={[styles.streamClip, { height, opacity }]}>
      <Animated.View style={[
        styles.streamStrip,
        { width: period * copies, height, transform: [{ translateX }] },
      ]}>
        {Array.from({ length: copies }, (_, i) => (
          <View key={i} style={{ width: period, height }}>
            {STREAM_LAYOUT.map((line, j) => (
              <Image
                key={j}
                source={SPEED_STREAK}
                fadeDuration={0}
                resizeMode="stretch"
                style={{
                  position: "absolute",
                  top: height * line.y,
                  left: Math.round(period * line.x),
                  width: line.width,
                  height: line.height,
                  tintColor: nitro ? "#A9EAFF" : "#EDF9FF",
                  opacity: j % 2 === 0 ? 0.58 : 0.85,
                }}
              />
            ))}
          </View>
        ))}
      </Animated.View>
    </View>
  );
});

type ParticleProps = {
  phase: Animated.Value;
  offset: number;
  nitro: boolean;
  rearX: number;
  size: number;
  index: number;
};

// Partículas recicláveis de vida finita. As extremidades da curva têm
// opacidade zero, portanto o reinício do relógio não cria um salto visível.
const TrailParticle = memo(function TrailParticle({
  phase, offset, nitro, rearX, size, index,
}: ParticleProps) {
  const motion = useMemo(() => {
    const p = Animated.modulo(Animated.add(phase, offset), 1);
    const interp = (outputRange: number[]) =>
      p.interpolate({ inputRange: [0, 1], outputRange, extrapolate: "clamp" });
    return {
      opacity: p.interpolate({
        inputRange: [0, 0.12, 0.36, 1],
        outputRange: nitro ? [0, 0.88, 0.70, 0] : [0, 0.66, 0.44, 0],
        extrapolate: "clamp",
      }),
      transform: [
        { translateX: interp([0, nitro ? -46 : -53]) },
        { translateY: interp([0, nitro ? (index % 2 ? -3 : 3) : -15 - index * 2]) },
        { scaleX: interp(nitro ? [0.55, 1.18] : [0.50, 1.35]) },
        { scaleY: interp(nitro ? [0.78, 0.55] : [0.50, 1.22]) },
      ],
    };
  }, [phase, offset, nitro, index]);
  const width = nitro ? 64 + index * 5 : 26 + index * 3;
  const height = nitro ? 5 + index % 2 : 24 + index * 2;
  return (
    <Animated.Image
      source={nitro ? SPEED_STREAK : SMOKE_PUFF}
      fadeDuration={0}
      resizeMode="stretch"
      style={[
        styles.particle,
        {
          left: nitro ? rearX - width + 6 : rearX - width / 2,
          top: nitro ? size - 18 + index * 4 : size - 8 - height / 2,
          width,
          height,
          tintColor: nitro ? (index === 0 ? "#F0FDFF" : "#49D8FF") : "#E0E6EE",
        },
        motion,
      ]}
    />
  );
});

export const RaceVehicleTrail = memo(function RaceVehicleTrail({
  phase, mode, size, renderWidth, rival = false,
}: {
  phase: Animated.Value;
  mode: RaceTrailMode;
  size: number;
  renderWidth: number;
  rival?: boolean;
}) {
  if (mode === "none") return null;
  const nitro = mode === "nitro";
  const count = rival ? 2 : nitro ? 3 : 4;
  // Origem aproximada relativa ao lado traseiro. A fase não depende de
  // um ponto de escapamento específico de cada carro ou equipamento.
  const rearX = size / 2 - Math.min(renderWidth * 0.25, 46);
  return (
    <View
      pointerEvents="none"
      style={[styles.trailAnchor, { width: size, height: size }]}
    >
      {Array.from({ length: count }, (_, i) => (
        <TrailParticle
          key={i}
          phase={phase}
          offset={i / count + (rival ? 0.13 : 0)}
          nitro={nitro}
          rearX={rearX}
          size={size}
          index={i}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  streamClip: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    overflow: "hidden",
    zIndex: 1,
  },
  streamStrip: {
    position: "absolute",
    top: 0,
    left: 0,
    flexDirection: "row",
  },
  trailAnchor: {
    position: "absolute",
    left: 0,
    top: 0,
    overflow: "visible",
  },
  particle: {
    position: "absolute",
  },
});
