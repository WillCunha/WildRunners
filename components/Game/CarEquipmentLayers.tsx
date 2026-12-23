import type { EquippedCarEquipment } from "@/src/types/playerTypes";
import { getEquipmentById, type CarEquipment } from "@/src/utils/carEquipments";
import { getEquipmentAccentColor } from "@/src/utils/equipmentAccent";
import { makePaintMatrix } from "@/src/utils/paintMatrix";
import { Canvas, ColorMatrix, CubicSampling, Image as SkiaImage, useImage } from "@shopify/react-native-skia";
import React, { useMemo } from "react";
import { Image, StyleProp, StyleSheet, View, ViewStyle } from "react-native";

type Props = {
  carId: string;
  width: number;
  height: number;
  equipped?: EquippedCarEquipment;
  style?: StyleProp<ViewStyle>;
};

type SkiaLayerProps = {
  source: CarEquipment["image"];
  width: number;
  height: number;
  color?: string;
  pivot?: number;
  strength?: number;
};

// Hooks são chamados em componentes próprios, nunca dentro do map().
const SkiaEquipmentImage = React.memo(function SkiaEquipmentImage({
  source, width, height, color, pivot = 0.5, strength = 1,
}: SkiaLayerProps) {
  const image = useImage(source as any);
  const matrix = useMemo(
    () => color ? makePaintMatrix(color, pivot, strength) : null,
    [color, pivot, strength],
  );
  if (!image) return null;
  return (
    <SkiaImage image={image} x={0} y={0} width={width} height={height}
      fit="contain" sampling={CubicSampling}>
      {matrix && <ColorMatrix matrix={matrix} />}
    </SkiaImage>
  );
});

/**
 * Todos os assets usam exatamente o canvas da carroceria: mesmo tamanho,
 * origem, e transparência. Não recortar/trimar as camadas.
 *
 * Carros sem peça personalizável preservam o caminho RN Image existente.
 * Se houver uma peça personalizável, um único Canvas agrupa os equipamentos
 * mantendo a mesma ordem de desenho (base + detalhe imediatamente acima).
 */
export default React.memo(function CarEquipmentLayers({
  carId, width, height, equipped, style,
}: Props) {
  if (!equipped || width <= 0 || height <= 0) return null;

  const slots = ["sideSkirt", "decalque", "frontBumper", "rearBumper", "spoiler"] as const;
  const layers = slots.flatMap(slot => {
    const item = getEquipmentById(carId, equipped[slot]);
    return item ? [{ slot, item }] : [];
  });
  const useSkia = layers.some(({ item }) => item.accentImage != null);

  return (
    <View pointerEvents="none" collapsable={false}
      style={[style, styles.layerFrame, { width, height }]}>
      {useSkia ? (
        <Canvas pointerEvents="none" style={{ width, height }}>
          {layers.map(({ slot, item }) => (
            <React.Fragment key={slot}>
              <SkiaEquipmentImage
                source={item.image} width={width} height={height}
                color={slot === "decalque" ? equipped.decalColor ?? "#FFFFFF" : undefined}
                strength={slot === "decalque" ? 0 : undefined}
              />
              {slot !== "decalque" && item.accentImage != null && (
                <SkiaEquipmentImage
                  source={item.accentImage} width={width} height={height}
                  color={getEquipmentAccentColor(equipped, item)}
                  pivot={item.accentSourcePivot}
                  strength={item.accentShadingStrength}
                />
              )}
            </React.Fragment>
          ))}
        </Canvas>
      ) : layers.map(({ slot, item }) => (
        <Image key={slot} source={item.image} resizeMode="contain" fadeDuration={0}
          style={[
            styles.equipmentLayer,
            slot === "decalque" ? { tintColor: equipped.decalColor ?? "#FFFFFF" } : null,
          ]}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  layerFrame: {
    position: "absolute",
    left: 0,
    top: 0,
    zIndex: 1000,
    overflow: "visible",
  },
  equipmentLayer: {
    position: "absolute",
    left: 0,
    top: 0,
    width: "100%",
    height: "100%",
  },
});
