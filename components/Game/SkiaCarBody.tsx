import { makePaintMatrix } from "@/src/utils/paintMatrix";
import { carMaps } from '@/src/utils/carMaps';
import { getPaintFinish } from '@/src/utils/carPaints';
import type { PaintFinishId } from '@/src/types/playerTypes';
import {
  Canvas,
  ColorMatrix,
  CubicSampling,
  Group,
  Image as SkiaImage,
  useImage,
} from '@shopify/react-native-skia';
import React, { useMemo } from 'react';
import { StyleProp, ViewStyle } from 'react-native';

type CarKey = keyof typeof carMaps;

type SkiaCarBodyProps = {
  carId: CarKey;
  width: number;
  primaryColor: string;
  secondaryColor: string;
  finishId?: PaintFinishId;
  opacity?: number;
  /**
   * Luminância aproximada do cinza-base usado na arte exportada.
   * 0 = preto, 1 = branco.
   * Ajuste este valor se todas as cores estiverem saindo claras/escuras demais.
   */
  sourcePivot?: number;
  /** Intensidade da leitura de sombras/highlights da arte original. */
  shadingStrength?: number;
  style?: StyleProp<ViewStyle>;
};

function SkiaCarBody({
  carId,
  width,
  primaryColor,
  secondaryColor,
  finishId = 'solid',
  opacity = 1,
  sourcePivot,
  shadingStrength,
  style,
}: SkiaCarBodyProps) {
  const car = carMaps[carId];
  const height = width * (car.baseSize.height / car.baseSize.width);
  const finish = getPaintFinish(finishId);
  const effectivePivot = sourcePivot ?? finish.sourcePivot;
  const effectiveShading = shadingStrength ?? finish.shadingStrength;

  const primaryImage = useImage(car.corpoBrancoFrente as any);
  const secondaryImage = useImage(car.corpoBrancoTras as any);
  const componentsImage = useImage(car.corpoTransparente as any);

  const primaryMatrix = useMemo(
    () => makePaintMatrix(primaryColor, effectivePivot, effectiveShading),
    [primaryColor, effectivePivot, effectiveShading],
  );

  const secondaryMatrix = useMemo(
    () => makePaintMatrix(secondaryColor, effectivePivot, effectiveShading),
    [secondaryColor, effectivePivot, effectiveShading],
  );

  return (
    <Canvas
      pointerEvents="none"
      style={[{ width, height }, style]}
    >
      <Group opacity={opacity}>
        {primaryImage && (
          <SkiaImage
            image={primaryImage}
            x={0}
            y={0}
            width={width}
            height={height}
            fit="contain"
            sampling={CubicSampling}
          >
            <ColorMatrix matrix={primaryMatrix} />
          </SkiaImage>
        )}

        {secondaryImage && (
          <SkiaImage
            image={secondaryImage}
            x={0}
            y={0}
            width={width}
            height={height}
            fit="contain"
            sampling={CubicSampling}
          >
            <ColorMatrix matrix={secondaryMatrix} />
          </SkiaImage>
        )}

        {/* Vidros, faróis, contornos, cromados etc. não recebem recoloração. */}
        {componentsImage && (
          <SkiaImage
            image={componentsImage}
            x={0}
            y={0}
            width={width}
            height={height}
            fit="contain"
            sampling={CubicSampling}
          />
        )}
      </Group>
    </Canvas>
  );
}

export default React.memo(SkiaCarBody);
