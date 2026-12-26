import { useEffect, useMemo, useRef } from "react";
import { Animated, Easing } from "react-native";
import type { RaceImpactEvent } from "./RaceLightingEffects";

// Zoom é uma diferença sobre a escala 1.0; nunca reduz o tamanho da cena.
// As curvas abaixo preservam margem suficiente nos quatro limites da tela.
const IMPACT_KEYS = [0, 0.10, 0.24, 0.42, 0.64, 0.82, 1];
const IMPACT_ZOOM = [0, 0.020, 0.015, 0.012, 0.007, 0.003, 0];
const IMPACT_PAN = [0, -0.008, 0.006, -0.0047, 0.0026, -0.0011, 0];
const SPEED_PAN_FACTOR = 0.23;

export function getRaceCameraZoom(enabled: boolean, speedKmh: number, nitro: boolean): number {
  if (!enabled || !Number.isFinite(speedKmh) || speedKmh < 20) return 0;
  const pace = Math.min(1, Math.max(0, (speedKmh - 75) / 115));
  const target = nitro ? 0.035 + pace * 0.015 : pace * 0.014;
  // Evita reiniciar uma animação nativa em cada snapshot de velocidade.
  return Math.round(target * 500) / 500;
}

// Útil para conferir a folga do enquadramento sem executar o motor de física.
export function getRaceCameraFraming(width: number, height: number, ground: number,
  speedZoom: number, impactZoom: number, impactPanFraction: number) {
  const zoom = speedZoom + impactZoom;
  return {
    scale: 1 + zoom,
    translateX: width * (-SPEED_PAN_FACTOR * speedZoom + impactPanFraction),
    translateY: (height / 2 - ground) * zoom,
  };
}

type CameraOptions = {
  enabled: boolean;
  width: number;
  height: number;
  ground: number;
  speedKmh: number;
  nitro: boolean;
  impact?: RaceImpactEvent;
};

// A câmera é somente uma camada de apresentação. Os mesmos nós Animated
// são usados pelo fundo, pista e arena; o HUD permanece fora das camadas.
export function useRaceCinematicCamera({
  enabled, width, height, ground, speedKmh, nitro, impact,
}: CameraOptions) {
  const speedZoom = useRef(new Animated.Value(0)).current;
  const impactProgress = useRef(new Animated.Value(1)).current;
  const impactGain = useRef(new Animated.Value(1)).current;
  const previousTarget = useRef(0);
  const consumedImpactId = useRef<number | null>(null);
  const target = getRaceCameraZoom(enabled, speedKmh, nitro);

  useEffect(() => {
    if (!enabled) {
      speedZoom.stopAnimation();
      speedZoom.setValue(0);
      previousTarget.current = 0;
      return;
    }
    const duration = target > previousTarget.current ? 270 : 430;
    previousTarget.current = target;
    const animation = Animated.timing(speedZoom, {
      toValue: target,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [enabled, speedZoom, target]);

  useEffect(() => {
    if (!enabled) {
      impactProgress.stopAnimation();
      impactProgress.setValue(1);
      if (impact) consumedImpactId.current = impact.id;
      return;
    }
    if (!impact) {
      impactProgress.stopAnimation();
      impactProgress.setValue(1);
      return;
    }
    if (consumedImpactId.current === impact.id) return;
    consumedImpactId.current = impact.id;
    // Não reproduzir um golpe antigo ao retomar a corrida/reconectar.
    if (Date.now() - impact.at > 650) {
      impactProgress.setValue(1);
      return;
    }
    impactGain.setValue(impact.kind === "armor" ? 0.62 : 1);
    impactProgress.setValue(0);
    const animation = Animated.timing(impactProgress, {
      toValue: 1,
      duration: impact.kind === "armor" ? 265 : 335,
      easing: Easing.linear,
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [enabled, impact, impactGain, impactProgress]);

  return useMemo(() => {
    const impulseZoom = Animated.multiply(
      impactProgress.interpolate({
        inputRange: IMPACT_KEYS,
        outputRange: IMPACT_ZOOM,
        extrapolate: "clamp",
      }),
      impactGain,
    );
    const impulsePan = Animated.multiply(
      impactProgress.interpolate({
        inputRange: IMPACT_KEYS,
        outputRange: IMPACT_PAN,
        extrapolate: "clamp",
      }),
      impactGain,
    );
    const zoom = Animated.add(speedZoom, impulseZoom);
    const safeWidth = Math.max(0, Number.isFinite(width) ? width : 0);
    const safeHeight = Math.max(0, Number.isFinite(height) ? height : 0);
    const safeGround = Math.min(safeHeight, Math.max(0, Number.isFinite(ground) ? ground : 0));

    // A ordenação T * S mantém a linha de colisões no mesmo Y visual.
    // |panX| <= width * zoom / 2, inclusive durante a transição.
    const translateX = Animated.multiply(
      Animated.add(Animated.multiply(speedZoom, -SPEED_PAN_FACTOR), impulsePan),
      safeWidth,
    );
    const translateY = Animated.multiply(zoom, safeHeight / 2 - safeGround);
    const scale = Animated.add(zoom, 1);
    return { transform: [{ translateX }, { translateY }, { scale }] };
  }, [speedZoom, impactProgress, impactGain, width, height, ground]);
}
