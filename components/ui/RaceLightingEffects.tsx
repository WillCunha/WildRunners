import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Image, StyleSheet } from "react-native";

const GLOW = require("@/assets/images/components/effects/race_motion/soft_glow.png");
const SPARK = require("@/assets/images/components/effects/race_motion/speed_streak.png");

export type RaceGroundLightMode = "none" | "nitro" | "brake";
type GroundLightInput = {
  enabled: boolean;
  speedKmh: number;
  grounded: boolean;
  drive?: number;
  nitro?: boolean;
};

export function getRaceGroundLightMode({
  enabled, speedKmh, grounded, drive = 0, nitro = false,
}: GroundLightInput): RaceGroundLightMode {
  if (!enabled || !Number.isFinite(speedKmh) || speedKmh < 12) return "none";
  if (nitro) return "nitro";
  return grounded && speedKmh >= 35 && drive < -0.35 ? "brake" : "none";
}

// Reflexo localizado no asfalto. A altura é a mesma do chão existente;
// a coordenada Y do carro controla apenas a opacidade da luz.
export const RaceGroundLight = memo(function RaceGroundLight({
  mode, size, ground, y, x, online = false,
}: {
  mode: RaceGroundLightMode;
  size: number;
  ground: number;
  y: Animated.Value;
  x?: Animated.Value;
  online?: boolean;
}) {
  const nitro = mode === "nitro";
  const rest = online ? 0 : ground - size + 6;
  const motion = useMemo(() => ({
    opacity: y.interpolate({
      inputRange: [rest - 75, rest - 25, rest],
      outputRange: [0, nitro ? 0.30 : 0, nitro ? 0.98 : 0.92],
      extrapolate: "clamp",
    }),
    transform: [{ translateX: x ?? 0 }],
  }), [y, x, rest, nitro]);
  if (mode === "none") return null;
  // O asfalto ocupa somente 21 dp de altura. Estendemos o reflexo para
  // trás da carroceria, onde a silhueta e a sombra não escondem toda a luz.
  const left = nitro ? -144 : -119;
  const width = nitro ? 254 : 150;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.absolute,
        {
          left,
          top: online ? size - 14 : ground - 14,
          width,
          height: 19,
        },
        motion,
      ]}
    >
      {/* Reflexo difuso à esquerda do carro. Sem camada sobre o HUD. */}
      <Image
        source={GLOW}
        resizeMode="stretch"
        fadeDuration={0}
        style={[
          styles.absolute,
          {
            left: 0,
            top: 2,
            width: nitro ? 164 : 132,
            height: 17,
            tintColor: nitro ? "#37DFFF" : "#FF554B",
            opacity: 0.98,
          },
        ]}
      />
      {/* Núcleo que une o reflexo à posição do próprio carro. */}
      <Image
        source={GLOW}
        resizeMode="stretch"
        fadeDuration={0}
        style={[
          styles.absolute,
          {
            left: nitro ? 77 : 63,
            top: 4,
            width: nitro ? 177 : 87,
            height: 13,
            tintColor: nitro ? "#B5F5FF" : "#FFB08B",
            opacity: 0.76,
          },
        ]}
      />
    </Animated.View>
  );
});

export type RaceImpactKind = "damage" | "armor";
export type RaceImpactEvent = { id: number; kind: RaceImpactKind; at: number };

// Somente impactos físicos confirmados. Ghost/Shield continuam com sua
// apresentação de defesa existente. Óleo não reduz vida e não emite faíscas.
export function getConfirmedRaceImpact(event: {
  kind: string;
  blocked?: boolean;
  defense?: string;
}): RaceImpactKind | null {
  if (!["bullet", "tnt", "tornado"].includes(event.kind)) return null;
  if (event.defense === "armor") return "armor";
  if (event.blocked || event.defense === "shield" || event.defense === "ghost") return null;
  return "damage";
}

// Um evento por corredor; nenhuma fila infinita ou timer de partículas.
// A animação nativa é disparada apenas quando um novo evento chega.
export function useRaceImpactEvents() {
  const sequence = useRef(0);
  const [events, setEvents] = useState<Record<string, RaceImpactEvent | undefined>>({});
  const emit = useCallback((racerId: string, kind: RaceImpactKind) => {
    if (!racerId) return;
    const at = Date.now();
    const next: RaceImpactEvent = { id: ++sequence.current, kind, at };
    setEvents((prev) => {
      const last = prev[racerId];
      if (last?.kind === kind && at - last.at < 100) return prev;
      return { ...prev, [racerId]: next };
    });
  }, []);
  const clear = useCallback(() => setEvents({}), []);
  return { events, emit, clear };
}

const RAYS = [
  { angle: -169, distance: 65, width: 25, height: 4 },
  { angle: -137, distance: 74, width: 28, height: 4 },
  { angle: -100, distance: 54, width: 21, height: 4 },
  { angle: -61, distance: 78, width: 28, height: 5 },
  { angle: -20, distance: 71, width: 24, height: 4 },
  { angle: 14, distance: 58, width: 22, height: 3 },
  { angle: 166, distance: 57, width: 22, height: 3 },
] as const;

const IMPACT_MS = 520;
const MAX_EVENT_AGE_MS = 800;

const ImpactFlash = memo(function ImpactFlash({
  kind, size, liftY,
}: {
  kind: RaceImpactKind;
  size: number;
  liftY?: Animated.Value;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const [finished, setFinished] = useState(false);
  const armor = kind === "armor";
  const motion = useMemo(() => {
    const opacity = progress.interpolate({
      inputRange: [0, 0.08, 0.42, 0.72, 1],
      outputRange: [0.20, 1, 0.90, 0.60, 0],
      extrapolate: "clamp",
    });
    return RAYS.map((ray) => {
      const angle = ray.angle * Math.PI / 180;
      const dx = Math.cos(angle) * ray.distance;
      const dy = Math.sin(angle) * ray.distance;
      return {
        ray,
        opacity,
        transform: [
          { translateX: progress.interpolate({
            inputRange: [0, 0.45, 1],
            outputRange: [dx * 0.12, dx * 0.74, dx],
          }) },
          { translateY: progress.interpolate({
            inputRange: [0, 0.45, 1],
            outputRange: [dy * 0.12, dy * 0.74 + 2, dy + 10],
          }) },
          { rotate: `${ray.angle}deg` },
          { scaleX: progress.interpolate({ inputRange: [0, 0.24, 1], outputRange: [0.68, 1.04, 0.34] }) },
        ],
      };
    });
  }, [progress]);
  const flashMotion = useMemo(() => ({
    opacity: progress.interpolate({
      inputRange: [0, 0.10, 0.36, 0.66, 1],
      outputRange: [0.16, 0.90, 0.42, 0.08, 0],
      extrapolate: "clamp",
    }),
    transform: [{
      scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1.55] }),
    }],
  }), [progress]);

  useEffect(() => {
    let alive = true;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: IMPACT_MS,
      // A curva de deslocamento já desacelera os fragmentos. O tempo linear
      // conserva o pico de brilho pelo intervalo definido nas interpolações.
      easing: Easing.linear,
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start(({ finished: completed }) => {
      if (alive && completed) setFinished(true);
    });
    return () => {
      alive = false;
      animation.stop();
      progress.stopAnimation();
    };
  }, [progress]);

  if (finished) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.anchor,
        { width: size, height: size },
        liftY ? { transform: [{ translateY: liftY }] } : null,
      ]}
    >
      <Animated.Image
        source={GLOW}
        fadeDuration={0}
        resizeMode="stretch"
        style={[
          styles.absolute,
          {
            left: size / 2 - 34,
            top: size * 0.52 - 24,
            width: 68,
            height: 48,
            tintColor: armor ? "#E1EEFF" : "#FFD280",
          },
          flashMotion,
        ]}
      />
      {motion.map(({ ray, opacity, transform }, i) => (
        <Animated.Image
          key={i}
          source={SPARK}
          fadeDuration={0}
          resizeMode="stretch"
          style={[
            styles.absolute,
            {
              left: size / 2 - ray.width / 2,
              top: size * 0.52 - ray.height / 2,
              width: ray.width,
              height: ray.height,
              tintColor: armor
                ? (i % 2 ? "#A9D8FF" : "#F5FAFF")
                : (i % 2 ? "#FF9B35" : "#FFF0A8"),
              opacity,
              transform,
            },
          ]}
        />
      ))}
    </Animated.View>
  );
});

export const RaceImpactBurst = memo(function RaceImpactBurst({
  event, enabled, size, liftY,
}: {
  event?: RaceImpactEvent;
  enabled: boolean;
  size: number;
  liftY?: Animated.Value;
}) {
  if (!enabled || !event || Date.now() - event.at > MAX_EVENT_AGE_MS) return null;
  return <ImpactFlash key={event.id} kind={event.kind} size={size} liftY={liftY} />;
});

const styles = StyleSheet.create({
  absolute: { position: "absolute" },
  anchor: {
    position: "absolute",
    left: 0,
    top: 0,
    overflow: "visible",
    zIndex: 12,
  },
});
