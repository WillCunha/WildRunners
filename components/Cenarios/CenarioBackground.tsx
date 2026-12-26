import React, { memo, useMemo, useRef } from 'react';
import {
  Animated,
  Image,
  ImageSourcePropType,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

export type CenarioId =
  | 'sao_paulo'
  | 'rio'
  | 'salvador'
  | 'manaus'
  | 'brasilia'
  | 'balneario_camboriu';

export type SkyTheme =
  | 'day'
  | 'night'
  | 'sunset'
  | 'cloudy';

type CenarioAssets = {
  skies: Partial<Record<SkyTheme, ImageSourcePropType>>;

  farCity: ImageSourcePropType;
  landmarks: ImageSourcePropType;
  nearCity: ImageSourcePropType;
};

interface CenarioBackgroundProps {
  // Mantido opcional para compatibilidade com chamadas antigas.
  // O movimento real agora vem de travelX, alimentado pela física do Mapa.
  isMoving?: boolean;
  travelX?: Animated.Value;
  mapId?: CenarioId;
  skyTheme?: SkyTheme;
  groundY: number;
  sceneLift?: number;
}


/* =========================================================
   ASSETS DOS CENÁRIOS
========================================================= */

const CENARIOS: Partial<Record<CenarioId, CenarioAssets>> = {
  sao_paulo: {
    skies: {
      day: require(
        '@/assets/images/components/cenarios/sao_paulo/sky_day.png'
      ),
      /*
      Depois:
      night: require(
        '@/assets/images/components/cenarios/sao_paulo/sky_night.png'
      ),
      sunset: require(
        '@/assets/images/components/cenarios/sao_paulo/sky_sunset.png'
      ),
      cloudy: require(
        '@/assets/images/components/cenarios/sao_paulo/sky_cloudy.png'
      ),
      */
    },
    farCity: require(
      '@/assets/images/components/cenarios/sao_paulo/city_far.png'
    ),
    landmarks: require(
      '@/assets/images/components/cenarios/sao_paulo/landmarks.png'
    ),
    nearCity: require(
      '@/assets/images/components/cenarios/sao_paulo/city_near.png'
    ),
  },
  rio: {
    skies: {
      day: require(
        '@/assets/images/components/cenarios/rio/sky_day.png'
      ),
      /*
      Depois:
      night: require(
        '@/assets/images/components/cenarios/rio/sky_night.png'
      ),
      sunset: require(
        '@/assets/images/components/cenarios/rio/sky_sunset.png'
      ),
      cloudy: require(
        '@/assets/images/components/cenarios/rio/sky_cloudy.png'
      ),
      */
    },
    farCity: require(
      '@/assets/images/components/cenarios/rio/city_far.png'
    ),
    landmarks: require(
      '@/assets/images/components/cenarios/rio/landmarks.png'
    ),
    nearCity: require(
      '@/assets/images/components/cenarios/rio/city_near.png'
    ),
  },
  salvador: {
    skies: {
      day: require(
        '@/assets/images/components/cenarios/salvador/sky_day.png'
      ),
      /*
      Depois:
      night: require(
        '@/assets/images/components/cenarios/salvador/sky_night.png'
      ),
      sunset: require(
        '@/assets/images/components/cenarios/salvador/sky_sunset.png'
      ),
      cloudy: require(
        '@/assets/images/components/cenarios/salvador/sky_cloudy.png'
      ),
      */
    },
    farCity: require(
      '@/assets/images/components/cenarios/salvador/city_far.png'
    ),
    landmarks: require(
      '@/assets/images/components/cenarios/salvador/landmarks.png'
    ),
    nearCity: require(
      '@/assets/images/components/cenarios/salvador/city_near.png'
    ),
  },
  balneario_camboriu: {
    skies: {
      day: require(
        '@/assets/images/components/cenarios/balneario_camboriu/sky_day.png'
      ),
      /*
      Depois:
      night: require(
        '@/assets/images/components/cenarios/balneario_camboriu/sky_night.png'
      ),
      sunset: require(
        '@/assets/images/components/cenarios/balneario_camboriu/sky_sunset.png'
      ),
      cloudy: require(
        '@/assets/images/components/cenarios/balneario_camboriu/sky_cloudy.png'
      ),
      */
    },
    farCity: require(
      '@/assets/images/components/cenarios/balneario_camboriu/city_far.png'
    ),
    landmarks: require(
      '@/assets/images/components/cenarios/balneario_camboriu/landmarks.png'
    ),
    nearCity: require(
      '@/assets/images/components/cenarios/balneario_camboriu/city_near.png'
    ),
  },
  brasilia: {
    skies: {
      day: require(
        '@/assets/images/components/cenarios/brasilia/sky_day.png'
      ),
      /*
      Depois:
      night: require(
        '@/assets/images/components/cenarios/brasilia/sky_night.png'
      ),
      sunset: require(
        '@/assets/images/components/cenarios/brasilia/sky_sunset.png'
      ),
      cloudy: require(
        '@/assets/images/components/cenarios/brasilia/sky_cloudy.png'
      ),
      */
    },
    farCity: require(
      '@/assets/images/components/cenarios/brasilia/city_far.png'
    ),
    landmarks: require(
      '@/assets/images/components/cenarios/brasilia/landmarks.png'
    ),
    nearCity: require(
      '@/assets/images/components/cenarios/brasilia/city_near.png'
    ),
  },
  manaus: {
    skies: {
      day: require(
        '@/assets/images/components/cenarios/manaus/sky_day.png'
      ),
      /*
      Depois:
      night: require(
        '@/assets/images/components/cenarios/manaus/sky_night.png'
      ),
      sunset: require(
        '@/assets/images/components/cenarios/manaus/sky_sunset.png'
      ),
      cloudy: require(
        '@/assets/images/components/cenarios/manaus/sky_cloudy.png'
      ),
      */
    },
    farCity: require(
      '@/assets/images/components/cenarios/manaus/city_far.png'
    ),
    landmarks: require(
      '@/assets/images/components/cenarios/manaus/landmarks.png'
    ),
    nearCity: require(
      '@/assets/images/components/cenarios/manaus/city_near.png'
    ),
  },
};


/* =========================================================
   COMPONENTE
========================================================= */

// Preserva o ritmo da cidade próxima e separa melhor os planos distantes.
const FAR_PARALLAX_FACTOR = 0.12;
const LANDMARK_PARALLAX_FACTOR = 0.38;
const NEAR_PARALLAX_FACTOR = 1.0;

// Máscara alfa estática compartilhada: sem blur, shaders ou timers extras.
const DEPTH_GRADIENT = require('@/assets/images/components/cenarios/shared/depth_gradient.png');
const ATMOSPHERE: Record<SkyTheme, { farOpacity: number; haze: string; hazeOpacity: number; contact: string }> = {
  day:    { farOpacity: 0.61, haze: '#A9DDFF', hazeOpacity: 0.20, contact: '#263343' },
  night:  { farOpacity: 0.58, haze: '#536A96', hazeOpacity: 0.15, contact: '#0D1428' },
  sunset: { farOpacity: 0.62, haze: '#FFD2A4', hazeOpacity: 0.17, contact: '#453040' },
  cloudy: { farOpacity: 0.59, haze: '#C2D3DA', hazeOpacity: 0.19, contact: '#303F4A' },
};

const CenarioBackground: React.FC<CenarioBackgroundProps> = ({
  travelX,
  mapId = 'sao_paulo',
  skyTheme = 'day',
  groundY,
  sceneLift = 0,
}) => {
  const {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  } = useWindowDimensions();

  // Fallback mantém o componente seguro caso alguma tela antiga ainda não envie travelX.
  const fallbackTravelX = useRef(new Animated.Value(0)).current;
  const travel = travelX ?? fallbackTravelX;
  const loopWidth = Math.max(1, SCREEN_WIDTH);

  // Só recalculamos os estilos geométricos quando a tela/solo mudarem.
  // Deslocamento de parallax permanece inteiramente no Animated.Value externo.
  const skyStyle = useMemo(
    () => [styles.fullScreen, { width: SCREEN_WIDTH, height: SCREEN_HEIGHT }],
    [SCREEN_WIDTH, SCREEN_HEIGHT],
  );
  const cityHeight = Math.max(0, groundY - sceneLift);
  const clipStyle = useMemo(
    () => [styles.cityClip, { height: cityHeight }],
    [cityHeight],
  );

  const cenario =
    CENARIOS[mapId] ??
    CENARIOS.sao_paulo!;

  // Se o céu solicitado ainda não possui arte, usa a paleta do céu real.
  // Assim, os cenários diurnos existentes não recebem uma névoa noturna.
  const effectiveSkyTheme: SkyTheme = cenario.skies[skyTheme] ? skyTheme : 'day';
  const skySource = cenario.skies[effectiveSkyTheme] ?? cenario.skies.day!;
  const atmosphere = ATMOSPHERE[effectiveSkyTheme];
  const hazeStyle = useMemo(() => [
    styles.depthGradient,
    {
      height: Math.round(cityHeight * 0.56),
      tintColor: atmosphere.haze,
      opacity: atmosphere.hazeOpacity,
    },
  ], [cityHeight, atmosphere]);
  const contactStyle = useMemo(() => [
    styles.depthGradient,
    {
      height: Math.min(14, cityHeight),
      tintColor: atmosphere.contact,
      opacity: 0.30,
    },
  ], [cityHeight, atmosphere]);

  /* =========================================================
     PARALLAX LIGADO À VELOCIDADE REAL

     travelX é incrementado pelo loop de física do Mapa usando
     playerSpeed.current. Não existe setState nem Animated.loop aqui.

     Cada camada deriva do MESMO deslocamento com uma profundidade:
     - far:       12%
     - landmarks: 38%
     - near:      100%

     Animated.modulo mantém duas imagens repetidas em loop sem salto.
  ========================================================= */
  const farX = useMemo(
    () =>
      Animated.multiply(
        Animated.modulo(
          Animated.multiply(travel, FAR_PARALLAX_FACTOR),
          loopWidth,
        ),
        -1,
      ),
    [travel, loopWidth],
  );

  const landmarkX = useMemo(
    () =>
      Animated.multiply(
        Animated.modulo(
          Animated.multiply(travel, LANDMARK_PARALLAX_FACTOR),
          loopWidth,
        ),
        -1,
      ),
    [travel, loopWidth],
  );

  const nearX = useMemo(
    () =>
      Animated.multiply(
        Animated.modulo(
          Animated.multiply(travel, NEAR_PARALLAX_FACTOR),
          loopWidth,
        ),
        -1,
      ),
    [travel, loopWidth],
  );

  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
      {/* CÉU permanece parado: é nossa referência visual de profundidade. */}
      <Image
        source={skySource}
        resizeMode="cover"
        fadeDuration={0}
        style={skyStyle}
      />

      {/* ÁREA RECORTADA: nada passa da linha da pista */}
      <View
        pointerEvents="none"
        style={clipStyle}
      >
        <ParallaxLayer
          source={cenario.farCity}
          translateX={farX}
          width={SCREEN_WIDTH}
          height={SCREEN_HEIGHT}
          lift={sceneLift}
          opacity={atmosphere.farOpacity}
        />

        {/* Perspectiva atmosférica afeta só o céu e a cidade distante.
            Os marcos e a cidade próxima continuam opacos e nítidos. */}
        <Image
          source={DEPTH_GRADIENT}
          resizeMode="stretch"
          fadeDuration={0}
          style={hazeStyle}
        />

        <ParallaxLayer
          source={cenario.landmarks}
          translateX={landmarkX}
          width={SCREEN_WIDTH}
          height={SCREEN_HEIGHT}
          lift={sceneLift}
          opacity={1}
        />

        <ParallaxLayer
          source={cenario.nearCity}
          translateX={nearX}
          width={SCREEN_WIDTH}
          height={SCREEN_HEIGHT}
          lift={sceneLift}
          opacity={1}
        />

        {/* Escurecimento discreto no encontro entre cidade e pista.
            Fica atrás dos veículos e não toca na geometria da colisão. */}
        <Image
          source={DEPTH_GRADIENT}
          resizeMode="stretch"
          fadeDuration={0}
          style={contactStyle}
        />
      </View>
    </View>
  );
};


/* =========================================================
   CAMADA REPETÍVEL
========================================================= */

interface ParallaxLayerProps {
  source: ImageSourcePropType;
  // O nó é produzido por Animated.multiply (e inclui Animated.modulo).
  translateX: ReturnType<typeof Animated.multiply>;
  width: number;
  height: number;
  lift?: number;
  opacity?: number;
}

/**
 * Apenas o CONTÊINER se move. As duas cópias da imagem são estáticas.
 * React.memo evita remonta-las quando a tela-pai atualiza o HUD/estado.
 * O efeito de loop e a posição/escala dos PNGs continuam os mesmos.
 */
const ParallaxLayer = memo(function ParallaxLayer({
  source,
  translateX,
  width,
  height,
  lift = 0,
  opacity = 1,
}: ParallaxLayerProps) {
  const imageStyle = useMemo(() => ({ width, height }), [width, height]);
  const stripStyle = useMemo(
    () => [
      styles.parallaxStrip,
      {
        width: width * 2,
        top: -lift,
        height,
        opacity,
        transform: [{ translateX }],
      },
    ],
    [width, height, lift, opacity, translateX],
  );

  return (
    <Animated.View style={stripStyle} pointerEvents="none">
      <Image source={source} resizeMode="cover" fadeDuration={0} style={imageStyle} />
      <Image source={source} resizeMode="cover" fadeDuration={0} style={imageStyle} />
    </Animated.View>
  );
});


/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  fullScreen: {
    position: 'absolute',
    top: 0,
    left: 0,
  },

  cityClip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },

  depthGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
  },

  parallaxStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    flexDirection: 'row',
  },
});


export default memo(CenarioBackground);
