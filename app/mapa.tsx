// OFFLINE E TUTORIAL: preservar o effect de inicialização para montar bots, cronômetro e largada.
import Carro from "@/components/Carro";
import CenarioBackground, {
    CenarioId,
    SkyTheme,
} from "@/components/Cenarios/CenarioBackground";
import BubbleLiftVisual from "@/components/Decks/BubbleLiftVisual";
import ChainsEffect from "@/components/Decks/ChainsEffect";
import DefenseCardVisual, {
    DefenseVisualEvent,
    DefenseVisualKind,
} from "@/components/Decks/DefenseCardVisual";
import EmpPulseVisual from "@/components/Decks/EmpPulseVisual";
import GuidedBulletEffect from "@/components/Decks/GuidedBulletEffect";
import OilSpitVisual from "@/components/Decks/OilSpitVisual";
import SlowSlowVisual from "@/components/Decks/SlowSlowVisual";
import SwapEffect from "@/components/Decks/SwapEffect";
import TornadoEffect from "@/components/Decks/TornadoEffect";
import CorrenteVisual from "@/components/ui/CorrenteVisual";
import ExplosionVisual from "@/components/ui/ExplosionVisual";
import GuidedBulletVisual from "@/components/ui/GuidedBulletVisual";
import RaceFinishTransition from "@/components/ui/RaceFinishTransition";
import {
    getRaceTrailMode,
    RaceSpeedStreaks,
    RaceVehicleTrail,
    type RaceTrailMode,
    useRaceMotionClock,
} from "@/components/ui/RaceMotionEffects";
import {
    getConfirmedRaceImpact,
    getRaceGroundLightMode,
    RaceGroundLight,
    RaceImpactBurst,
    useRaceImpactEvents,
} from "@/components/ui/RaceLightingEffects";
import { useRaceCinematicCamera } from "@/components/ui/useRaceCinematicCamera";
import { RaceBoostMeter, RaceVacuumMeter } from "@/components/ui/RaceHudMeters";
import { raceHudColors as HUD } from "@/components/ui/raceHudTheme";
import RaceObjectivesHUD from "@/components/ui/RaceObjectivesHUD";
import RaceTutorialOverlay, {
    type TutorialStep,
} from "@/components/ui/RaceTutorialOverlay";
import TornadoVisual from "@/components/ui/TornadoVisual";
import { AudioContext } from "@/context/AudioContext";
import { useCarSelection } from "@/context/CarContext";
import { useLanguage } from "@/context/LanguageContext";
import {
    getOfflineRaceSelection,
    getOnlineRaceMapSelection,
} from "@/src/online/selectedRaceMap";
import {
    clearWildAlpha9Room,
    getWildAlpha9Room,
} from "@/src/online/wildOnlineAlpha9Session";
import { WILD_CAR_IDS, type WildCarId } from "@/src/online/wildOnlineCarStats";
import { WildPositionSmoother } from "@/src/online/wildOnlineSmoothing";
import { showConfirmedOnlineRace } from "@/src/services/firebase/cloudOnlineRaceRewards";
import { raceRewardsService } from "@/src/services/raceRewardsService";
import { useLoadingStore } from "@/src/store/LoadingStore";
import { usePlayerStore } from "@/src/store/playerStore";
import { useTutorialStore } from "@/src/store/tutorialStore";
import {
    ALL_CARDS,
    CARD_CATEGORIES,
    CARD_MAP,
    getCardDefinition,
    type CardId,
} from "@/src/utils/cardMap";
import { carMaps } from "@/src/utils/carMaps";
import {
    evaluateRaceObjectivesLive,
    selectRaceObjectives,
    type RaceObjectiveId,
    type RaceObjectiveResult,
    type RacePerformanceStats,
} from "@/src/utils/progression";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, {
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
} from "react";
import {
    Animated,
    BackHandler,
    Image,
    PanResponder,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from "react-native";

type CarKey = keyof typeof carMaps;

type PartType = "motor" | "spray" | "engrenagem" | "chips";

// Os CHIPs de drop são moeda de compra; NÃO são o boost das cartas.
const CHIP_DROP_CHANCE = 0.18;
const MAX_DROPPED_ITEMS = 110;
const MAGNET_DURATION_FRAMES = 60 * 5;
const MAGNET_RADIUS = 210;
const MAGNET_RADIUS_SQ = MAGNET_RADIUS * MAGNET_RADIUS;
const MAGNET_PICKUP_RADIUS_SQ = 42 * 42;

type DroppedPiece = {
  id: string;
  x: number;
  y: number;
  type: PartType;
  velY: number;
};

interface MapaProps {
  initialDeck?: string[];
}

const MAP_MUSIC = require("@/assets/audio/maps/level_one.mp3");

// O cenário não precisa renderizar novamente a cada snapshot da física.
// Ele só atualiza quando isMoving ou mapImage realmente mudam.
const MemoCenarioBackground = React.memo(CenarioBackground);
// As carrocerias são caras para React reconstruir a cada atualização do HUD.
// O deslocamento real continua sendo controlado pelos Animated.Value externos.
const MemoOfflineCarro = React.memo(Carro);

/* ================= CONFIGURAÇÕES DA FÍSICA E VELOCIDADE ================= */
const GRAVITY = 0.8;
const JUMP_FORCE = -15;
const PLAYER_SIZE = 50;

// HUD inferior / pista: mantemos a linha da pista acima do painel para os carros
// nunca ficarem escondidos atrás dos controles.
const BOTTOM_HUD_HEIGHT = 118;
const BOTTOM_HUD_BOTTOM = 0;
const TRACK_TO_HUD_GAP = 5;
const ROAD_SURFACE_RISE = 16;

// ================= VELOCIDADE / PILOTAGEM =================
// O carMaps guarda os valores que o jogador entende como km/h.
// A física do Mapa trabalha numa escala menor para não deslocar centenas de pixels por tick.
const KMH_PER_PHYSICS_UNIT = 18;
const MAX_MOTOR_LEVEL = 10;
const INITIAL_SPEED_RATIO = 0.55; // velocidade ao iniciar a corrida
const BRAKE_MIN_SPEED_RATIO = 0.35; // piso do freio, proporcional ao carro
const NITRO_SPEED_MULTIPLIER = 1.3;
const NITRO_CARD_SPEED_MULTIPLIER = 1.25;
const SLOW_SPEED_MULTIPLIER = 0.4;
// OIL SPIT: trap temporário, sem tirar vidas. 60 Hz, sem animação JS adicional.
const OIL_PUDDLE_FRAMES = 60 * 5;
const OIL_ARM_FRAMES = 12;
const OIL_SLIP_FRAMES = 60 * 2;
const OIL_SPEED_MULTIPLIER = 0.6;
const OIL_MAX_PUDDLES = 8;
// EMP PULSE: bloqueio eletrônico individual, sem dano ou alteração de posição.
const EMP_DURATION_FRAMES = 60 * 2;

// Distância visual do cenário por unidade de velocidade física/tick.
// Um único Animated.Value alimenta as três camadas do parallax.
const SCENARIO_TRAVEL_SCALE = 0.35;
// ALPHA 16.3.3: parallax ONLINE na mesma escala visual do OFFLINE.
// Offline: playerSpeed (km/h / 18) somado por tick ~60 Hz.
// Online: player.x da AWS já é acumulado por segundo em unidades de velocidade.
// Este fator afeta SOMENTE o fundo: nunca x, speed, ranking ou colisões da AWS.
const ONLINE_SCENARIO_TRAVEL_SCALE =
  SCENARIO_TRAVEL_SCALE * (60 / KMH_PER_PHYSICS_UNIT);

// Constantes legadas mantidas apenas para efeitos/compatibilidade ainda existentes.
const MAX_SPEED = 12;
const MIN_SPEED = 3;
const IMPULSE_FORCE = 1.5;
const ACCELERATION = 0.3;
const FRICTION = 0.15;

// Controle analógico horizontal. O centro mantém a velocidade atual;
// direita acelera e esquerda freia de forma proporcional ao deslocamento.
const ANALOG_DEAD_ZONE = 0.08;
const ANALOG_KNOB_SIZE = 34;
const NITRO_DURATION = 60 * 3;

/* ================= CORES DISPONÍVEIS ================= */
const AVAILABLE_BOT_COLORS = [
  "#FF3B30",
  "#34C759",
  "#007AFF",
  "#FFCC00",
  "#FF9500",
  "#AF52DE",
  "#1C1C1E",
  "#F2F2F7",
];

type BotDifficulty = "easy" | "balanced" | "rival";

// Balanceamento da IA: 2 bots mais acessíveis, 2 equilibrados e 1 rival forte.
const BOT_DIFFICULTIES: BotDifficulty[] = [
  "easy",
  "easy",
  "balanced",
  "balanced",
  "rival",
];
const BOT_CATCHUP_DISTANCE = 180;
const BOT_CATCHUP_MULTIPLIER = 1.02;
const BOT_PLAYER_TARGET_CHANCE = 0.35;
const BOT_LEADER_TARGET_CHANCE = 0.72;
const BOT_CLOSE_LEADER_DISTANCE = 420;
const BOT_TNT_REAR_RANGE = 360;
const BOT_DEFENSE_REACTION_CHANCE = 0.75;
const NITRO_POWER_MULTIPLIER = 1.25;

const roadColors = {
  day: ["#474F5B", "#FF773D"],
  sunset: ["#514350", "#FFB455"],
  cloudy: ["#414B55", "#83DCE2"],
  night: ["#23293C", "#42E7FF"],
};

const RaceRoad = React.memo(function RaceRoad({ ground, travel, theme }: {
  ground: number;
  travel: Animated.Value;
  theme?: SkyTheme;
}) {
  const { width } = useWindowDimensions();
  const [asphalt, accent] = roadColors[theme ?? "day"] ?? roadColors.day;
  const period = 144;
  const translateX = React.useMemo(() => Animated.multiply(
    Animated.modulo(Animated.multiply(travel, 1 / SCENARIO_TRAVEL_SCALE), period), -1
  ), [travel]);
  const count = Math.ceil(width / period) + 1;
  return (
    <View pointerEvents="none" style={{position:"absolute", left:0, right:0,
      top:ground - ROAD_SURFACE_RISE, bottom:0, overflow:"hidden", zIndex:1, backgroundColor:"#141A25"}}>
      <View style={{height:4, backgroundColor:"#252B38", borderTopWidth:1, borderTopColor:"#BAC4CA"}} />
      <View style={{height:17, backgroundColor:asphalt, borderTopWidth:2, borderTopColor:"#0003",
        borderBottomWidth:2, borderBottomColor:"#FFFFFF24"}} />
      <Animated.View style={{position:"absolute", top:0, left:0, width:period*count,
        height:21, flexDirection:"row", transform:[{translateX}]}}>
        {Array.from({length:count}, (_, i) => (
          <View key={i} style={{width:period}}>
            <View style={{left:3, width:49, height:4, backgroundColor:accent, transform:[{skewX:"-28deg"}]}} />
            <View style={{left:55, top:-4, width:18, height:4, backgroundColor:"#EFF3F6", transform:[{skewX:"-28deg"}]}} />
            <View style={{position:"absolute", top:8, left:78, width:52, height:2, backgroundColor:"#FFFFFF85", transform:[{skewX:"-35deg"}]}} />
            <View style={{position:"absolute", top:14, left:18, width:26, height:1, backgroundColor:"#0002"}} />
          </View>
        ))}
      </Animated.View>
    </View>
  );
});

const TireShadow = React.memo(function TireShadow({x, y, ground, online = false}: {
  x?: Animated.Value;
  y: Animated.Value;
  ground: number;
  online?: boolean;
}) {
  const rest = online ? 0 : ground - PLAYER_SIZE + 6;
  const motion = React.useMemo(() => {
    const range = {inputRange:[rest - 85, rest], extrapolate:"clamp" as const};
    return {
      opacity:y.interpolate({...range, outputRange:[0.12, 0.58]}),
      transform:[{translateX:x ?? 0}, {scaleX:y.interpolate({...range, outputRange:[0.48, 1]})}],
    };
  }, [x,y,rest]);
  return (
    <Animated.View pointerEvents="none" style={{position:"absolute", left:-9,
      top:online ? PLAYER_SIZE - 2 : ground - 1, width:PLAYER_SIZE + 18, height:6,
      borderRadius:34, backgroundColor:"#050914", ...motion}} />
  );
});

// O mesmo slot visual é usado em offline e online. A arte fica montada
// durante toda a corrida; só a camada de estado muda.
type RaceCardTileProps = {
  card: NonNullable<ReturnType<typeof getCardDefinition>>;
  cost: number;
  onPress: () => void;
  disabled?: boolean;
  locked?: boolean;
  seconds?: number;
  status?: string;
  tutorialHighlight?: boolean;
};

const RaceCardTile = React.memo(function RaceCardTile({
  card, cost, onPress, disabled = false, locked = false,
  seconds = 0, status, tutorialHighlight = false,
}: RaceCardTileProps) {
  const cooling = seconds > 0;
  const shaded = locked || cooling || Boolean(status) || disabled;
  return (
    <TouchableOpacity
      activeOpacity={1}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={card.name}
      accessibilityState={{ disabled }}
      style={[styles.dynamicCardBtn, tutorialHighlight && styles.tutorialControlHighlight]}
    >
      <View pointerEvents="none" collapsable={false} style={styles.cardVisualLayers}>
        <Image
          source={card.image}
          resizeMode="contain"
          fadeDuration={0}
          style={styles.deckCardImage}
        />
        <View
          collapsable={false}
          style={[styles.cardShade, shaded && styles.cardShadeActive]}
        >
          {(locked || cooling || status) && (
            <View style={styles.cardStateRow}>
              {locked && (
                <View style={styles.lockPlate}>
                  <View style={styles.lockLoop} />
                  <View style={styles.lockBody}>
                    <View style={styles.lockHole} />
                  </View>
                </View>
              )}
              {cooling ? (
                <Text style={styles.cardStatus}>{seconds}s</Text>
              ) : !locked && status ? (
                <Text style={styles.cardStatus}>{status}</Text>
              ) : null}
            </View>
          )}
        </View>
        <View style={styles.cardCostBadge}>
          <Text style={styles.cardCostText}>💧{cost}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

function OfflineMapa({
  initialDeck = ["swap", "bullet", "chains", "tnt"],
}: MapaProps) {
  const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = useWindowDimensions();
  const GROUND_Y =
    SCREEN_HEIGHT - (BOTTOM_HUD_HEIGHT + BOTTOM_HUD_BOTTOM + TRACK_TO_HUD_GAP);
  const router = useRouter();

  const showLoading = useLoadingStore((state) => state.showLoading);
  const hideLoading = useLoadingStore((state) => state.hideLoading);
  useFocusEffect(
    useCallback(() => {
      showLoading();
    }, [showLoading]),
  );

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          /*
           * Uma corrida em andamento NÃO
           * pode ser abandonada acidentalmente.
           */
          return true;
        },
      );

      return () => {
        subscription.remove();
      };
    }, []),
  );

  const params = useLocalSearchParams<{
    deck?: string;
    mapId?: string;
    skyTheme?: string;
    mode?: string;
  }>();

  const isTutorial = params.mode === "tutorial";
  // Replay offline (RaceResult -> /mapa) não recebe parâmetros da rota.
  // Nunca aplicar seleção prévia ao tutorial de um cadastro novo.
  const offlineReplay = isTutorial ? null : getOfflineRaceSelection();
  const selectedMapId =
    (params.mapId as CenarioId) || offlineReplay?.mapId || "sao_paulo";
  const selectedSkyTheme =
    (params.skyTheme as SkyTheme) || offlineReplay?.skyTheme || "day";

  const markTutorialCompleted = useTutorialStore(
    (state) => state.markCompleted,
  );

  const [tutorialStep, setTutorialStep] =
    useState<TutorialStep>("perfect_start");

  const [tutorialVisible, setTutorialVisible] = useState(isTutorial);

  // Durante uma dica, a engine continua montada, mas a simulação fica congelada.
  // O ref permite ao game loop enxergar a pausa imediatamente sem depender de render.
  const [tutorialPaused, setTutorialPaused] = useState(isTutorial);
  const tutorialPausedRef = useRef(isTutorial);

  const setTutorialPause = useCallback((paused: boolean) => {
    tutorialPausedRef.current = paused;
    setTutorialPaused(paused);
  }, []);

  const [tutorialPerfectStartHits, setTutorialPerfectStartHits] = useState(0);

  // O PanResponder é criado uma única vez. Por isso o tutorial usa refs
  // para que o analógico sempre enxergue a etapa atual, sem closure velha.
  const tutorialModeRef = useRef(isTutorial);
  const tutorialStepRef = useRef<TutorialStep>("perfect_start");
  const tutorialDoneRef = useRef(false);

  const moveTutorialTo = useCallback(
    (expectedStep: TutorialStep, nextStep: TutorialStep) => {
      if (!tutorialModeRef.current) return;
      if (tutorialDoneRef.current) return;
      if (tutorialStepRef.current !== expectedStep) return;

      tutorialStepRef.current = nextStep;
      setTutorialStep(nextStep);

      // Cada nova explicação congela a corrida até o jogador tocar CONTINUAR.
      setTutorialVisible(true);
      setTutorialPause(true);
    },
    [setTutorialPause],
  );

  const finishTutorial = useCallback(() => {
    if (!tutorialModeRef.current) return;
    if (tutorialDoneRef.current) return;

    tutorialDoneRef.current = true;
    tutorialModeRef.current = false;
    setTutorialVisible(false);
    setTutorialPause(false);
    markTutorialCompleted();
  }, [markTutorialCompleted, setTutorialPause]);

  const {
    selectedCar,
    selectedColorFront,
    selectedColorBack,
    selectedFinishId,
    selectedEquipment,
  } = useCarSelection();

  const fallbackDeck = ["swap", "bullet", "chains", "tnt"];
  // Um parâmetro de rota corrompido não deve derrubar o tutorial ou o modo offline.
  const finalDeck: string[] = (() => {
    if (!params.deck) {
      const replayDeck = offlineReplay?.deck;
      return replayDeck?.length === 4 &&
        replayDeck.every(
          (id) => typeof id === "string" && !!getCardDefinition(id),
        )
        ? replayDeck
        : fallbackDeck;
    }
    try {
      const parsed: unknown = JSON.parse(params.deck as string);
      return Array.isArray(parsed) &&
        parsed.length === 4 &&
        parsed.every(
          (id): id is string =>
            typeof id === "string" && Boolean(getCardDefinition(id)),
        )
        ? parsed
        : fallbackDeck;
    } catch {
      return fallbackDeck;
    }
  })();

  const profile = usePlayerStore((state) => state.profile);

  const carKey = (selectedCar || "buggy") as string;

  const carStats = profile?.garage?.[carKey as any] || {
    motor: { speedLevel: 1, accelerationLevel: 1, jumpPowerLevel: 1 },
    engrenagem: { defenseLevel: 1 },
  };

  // O MODELO do carro define a faixa de desempenho; o upgrade define onde o player
  // está dentro dessa faixa. Assim, um supercarro continua superior mesmo no neutro/freio.
  const selectedCarDefinition = carMaps[carKey as CarKey] ?? carMaps.buggy;

  const clampUpgradeLevel = (level: number | undefined) =>
    Math.max(1, Math.min(MAX_MOTOR_LEVEL, Number(level) || 1));

  const speedLevel = clampUpgradeLevel(carStats.motor.speedLevel);
  const accelerationLevel = clampUpgradeLevel(carStats.motor.accelerationLevel);

  const speedUpgradeProgress = (speedLevel - 1) / (MAX_MOTOR_LEVEL - 1);
  const accelerationUpgradeProgress =
    (accelerationLevel - 1) / (MAX_MOTOR_LEVEL - 1);

  // Valor oficial mostrado no velocímetro quando o carro chega ao seu teto normal.
  const DYNAMIC_TOP_SPEED_KMH =
    selectedCarDefinition.stats.speed.base +
    (selectedCarDefinition.stats.speed.maxUpgrade -
      selectedCarDefinition.stats.speed.base) *
      speedUpgradeProgress;

  // Aceleração também respeita modelo + upgrade. Esse valor é um stat de balanceamento;
  // convertemos abaixo para incremento da escala física por tick.
  const DYNAMIC_ACCELERATION_STAT =
    selectedCarDefinition.stats.acceleration.base +
    (selectedCarDefinition.stats.acceleration.maxUpgrade -
      selectedCarDefinition.stats.acceleration.base) *
      accelerationUpgradeProgress;

  const DYNAMIC_MAX_SPEED = DYNAMIC_TOP_SPEED_KMH / KMH_PER_PHYSICS_UNIT;
  const DYNAMIC_INITIAL_SPEED = DYNAMIC_MAX_SPEED * INITIAL_SPEED_RATIO;
  const DYNAMIC_MIN_SPEED = DYNAMIC_MAX_SPEED * BRAKE_MIN_SPEED_RATIO;
  const DYNAMIC_NITRO_SPEED = DYNAMIC_MAX_SPEED * NITRO_SPEED_MULTIPLIER;

  // Escala de resposta do acelerador. Carros com acceleration maior chegam ao teto antes.
  // Mantemos a faixa pequena porque stepGame roda ~60 vezes por segundo.
  const DYNAMIC_ACCELERATION_PER_TICK =
    0.02 + Math.min(1, DYNAMIC_ACCELERATION_STAT / 220) * 0.06;

  const DYNAMIC_JUMP_FORCE =
    JUMP_FORCE - (carStats.motor.jumpPowerLevel - 1) * 0.6;
  // Alpha 16.4.1: mesma curva de defesa da AWS (WildGarageRules.ts).
  // Níveis 1–3=5 vidas; 4–6=6; 7–9=7; 10=8.
  const balancedMaxLives = (defenseLevel: number) =>
    5 + Math.floor((clampUpgradeLevel(defenseLevel) - 1) / 3);
  // Proteção pós-hit em frames (60 Hz): +0,03s a cada nível.
  const defenseGraceFrames = (defenseLevel: number) =>
    Math.round((clampUpgradeLevel(defenseLevel) - 1) * 0.03 * 60);
  const INITIAL_LIVES = isTutorial
    ? 8
    : balancedMaxLives(carStats.engrenagem.defenseLevel);

  const BASE_PLAYER_X = SCREEN_WIDTH * 0.4;
  const GAP_BETWEEN_RACERS = 130;
  const TOTAL_RACERS = 6;

  type CardEffect = CardId | "score_boost";

  type OilPuddle = {
    id: number;
    callerId: string;
    x: number;
    remainingFrames: number;
    armFrames: number;
  };

  type TNTBox = {
    id: string;
    callerId: string;
    x: number;
    y: number;
    timer: number;
    state: "counting" | "exploding";
  };

  const BOT_NAMES = [
    "Relâmpago",
    "Marquinhos",
    "Trovão",
    "Faísca",
    "Brisa",
    "Ventania",
    "Cometa",
    "Nitro",
    "Sombra",
    "Turbina",
    "Rex",
  ];

  const COOLDOWNS = { HEAVY: 60 * 15, LIGHT: 60 * 8, DEFENSE: 60 * 12 };

  const defaultStatus = {
    gravityMultiplier: 1,
    controlsInverted: false,
    isBlind: false,
    isPanicking: false,
    isGhost: false,
    scoreMultiplier: 1,
    isStunned: false,
    isSlowed: false,
    oilSlipTimer: 0,
    empTimer: 0,
    invincibleTimer: 0,
    isLevitating: false,
    bubbleLiftStartY: null as number | null,
    shieldCharges: 0,
    armorCharges: 0,
    secondChanceReady: false,
  };

  const playerStatus = useRef({ ...defaultStatus });
  const activeEffectsTimers = useRef<Partial<Record<CardEffect, number>>>({});

  const isCrouchingRef = useRef(false);
  const [isCrouching, setIsCrouching] = useState(false);

  const playerSpeed = useRef(DYNAMIC_INITIAL_SPEED);

  // Parallax dirigido pela velocidade real do player.
  // Ref acumula distância; Animated.Value entrega ao cenário sem re-render React.
  const scenarioTravelRef = useRef(0);
  const scenarioTravelAnim = useRef(new Animated.Value(0)).current;

  // -1 = freio máximo | 0 = neutro | +1 = aceleração máxima.
  // Fica em ref para o gesto não provocar re-render durante a corrida.
  const analogInputRef = useRef(0);
  const analogKnobX = useRef(new Animated.Value(0)).current;
  const analogTrackWidthRef = useRef(0);
  const analogDragStartXRef = useRef(0);

  const nitroCharge = useRef(0);
  const isNitroActive = useRef(false);
  const nitroTimer = useRef(0);

  const y = useRef(SCREEN_HEIGHT / 2);
  const playerXRef = useRef(BASE_PLAYER_X);
  const velocity = useRef(0);
  const isGrounded = useRef(false);
  const gameTime = useRef(0);
  // Relógio independente dos FPS: o tempo da corrida é medido em milissegundos
  // efetivamente transcorridos, sem contar as pausas explicativas do tutorial.
  const raceElapsedMsRef = useRef(0);

  const raceTimeRef = useRef(0);
  const timeRemainingRef = useRef(0);

  const isCountingRef = useRef(false);
  const {
    playBeep,
    playMusic,
    pauseMusic,
    playRaceTick,
    playFinal30Warning,
    playCardSfx,
  } = useContext(AudioContext);

  const clampAnalogKnobX = (value: number) => {
    const maxTravel = Math.max(
      0,
      (analogTrackWidthRef.current - ANALOG_KNOB_SIZE) / 2,
    );
    if (maxTravel <= 0) return 0;
    return Math.max(-maxTravel, Math.min(maxTravel, value));
  };

  const updateAnalogFromKnob = (knobX: number) => {
    const maxTravel = Math.max(
      0,
      (analogTrackWidthRef.current - ANALOG_KNOB_SIZE) / 2,
    );
    analogInputRef.current =
      maxTravel > 0 ? Math.max(-1, Math.min(1, knobX / maxTravel)) : 0;
  };

  const releaseAnalogControl = () => {
    analogInputRef.current = 0;
    analogDragStartXRef.current = 0;
    Animated.spring(analogKnobX, {
      toValue: 0,
      stiffness: 260,
      damping: 22,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  };

  const analogPanResponder = useRef(
    PanResponder.create({
      // O controle só é renderizado durante a corrida. Não usamos `started`/`gameOver`
      // aqui porque o PanResponder é criado uma única vez e prenderia os valores
      // iniciais desses states no closure (started=false).
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) =>
        Math.abs(gestureState.dx) > 1,
      onPanResponderGrant: () => {
        analogKnobX.stopAnimation((currentX: number) => {
          analogDragStartXRef.current = currentX || 0;
        });
      },
      onPanResponderMove: (_, gestureState) => {
        if (isNitroActive.current) return;
        const nextX = clampAnalogKnobX(
          analogDragStartXRef.current + gestureState.dx,
        );
        analogKnobX.setValue(nextX);
        updateAnalogFromKnob(nextX);

        if (
          tutorialModeRef.current &&
          tutorialStepRef.current === "accelerate" &&
          analogInputRef.current >= 0.45
        ) {
          moveTutorialTo("accelerate", "brake");
        }

        if (
          tutorialModeRef.current &&
          tutorialStepRef.current === "brake" &&
          analogInputRef.current <= -0.35
        ) {
          moveTutorialTo("brake", "card");
        }
      },
      onPanResponderRelease: releaseAnalogControl,
      onPanResponderTerminate: releaseAnalogControl,
      onPanResponderTerminationRequest: () => true,
    }),
  ).current;

  const getRandomColor = () =>
    AVAILABLE_BOT_COLORS[
      Math.floor(Math.random() * AVAILABLE_BOT_COLORS.length)
    ];

  // Inicialização LAZY: antes, os 5 decks/stats/cores eram sorteados em
  // TODA renderização do Mapa, mesmo sendo ignorados pelo useRef.
  const [initialBots] = useState(() =>
    ["bot1", "bot2", "bot3", "bot4", "bot5"].map((id, index) => {
      const bStats = generateBotsStats(
        carStats,
        BOT_DIFFICULTIES[index] ?? "balanced",
      );
      const skins = ["default", "gangster", "ninja", "pirate", "surger"];

      return {
        id,
        name: getRandomName(),
        lives: bStats.maxLives,
        maxLives: bStats.maxLives,
        isDead: false,
        deck: generateRandomDeck(),
        angle: 0,
        x: 0,
        y: SCREEN_HEIGHT / 2,
        speed: 0,
        targetSpeed: bStats.maxSpeed,
        stats: bStats,
        difficulty: BOT_DIFFICULTIES[index] ?? "balanced",
        skin: skins[index],
        isCrouching: false,
        velocity: 0,
        score: 0,
        thinkTimer: 0,
        status: { ...defaultStatus },
        activeEffectsTimers: {} as Partial<Record<CardEffect, number>>,
        carType: bStats.carType,
        carColorFront: getRandomColor(),
        carColorBack: getRandomColor(),
      };
    }),
  );
  const botsRef = useRef(initialBots);

  // ---- CRONOMETRO DA PARTIDA ---- //
  const [timeRemaining, setTimeRemaining] = useState(0);
  const timerPulseAnim = useRef(new Animated.Value(1)).current;
  const final30WarningPlayedRef = useRef(false);

  // ---- NITRO ---- //
  const [nitroPercent, setNitroPercent] = useState(0);
  const [isNitroReady, setIsNitroReady] = useState(false);
  const isNitroReadyRef = useRef(false);
  const setNitroReady = (ready: boolean) => {
    if (isNitroReadyRef.current === ready) return;
    isNitroReadyRef.current = ready;
    setIsNitroReady(ready);
  };
  // ---- DADOS DO PLAYER  ---- //
  // Posição/ângulo visuais NÃO ficam mais em state.
  // A física escreve nos refs; Animated.Value move o carro sem re-render do React.
  const [playerLives, setPlayerLives] = useState(INITIAL_LIVES);
  const playerLivesRef = useRef(INITIAL_LIVES);
  const playerIsDead = useRef(false);

  // ---- DECK ---- //

  const [boost, setBoost] = useState<number>(5);
  const MAX_BOOST = 10;
  const [playerDeck, setPlayerDeck] = useState<string[]>(finalDeck);

  // Snapshot React leve para HUD, minimapa e efeitos que ainda usam JSX.
  // Movimento dos carros não depende deste tick.
  const [, setRaceSnapshotTick] = useState(0);

  // COMEÇO DE CORRIDA
  const [started, setStarted] = useState(false);

  // FIM DE CORRIDA
  const [gameOver, setGameOver] = useState(false);
  const [showFinishTransition, setShowFinishTransition] = useState(false);

  const [countdownStep, setCountdownStep] = useState<number | string | null>(
    null,
  );

  // ---- MINI-GAME DE LARGADA ---- //
  const [miniGameVisible, setMiniGameVisible] = useState(false);
  const [miniGamePos, setMiniGamePos] = useState({ top: 0, left: 0 });
  const miniGameClicksRef = useRef(0);

  // A música acompanha a pausa didática. playMusic sem restart retoma do ponto
  // em que foi pausada, então a dica realmente congela a sensação da corrida.
  useEffect(() => {
    if (!isTutorial || !started || gameOver) return;

    if (tutorialPaused) {
      pauseMusic();
      return;
    }

    playMusic(MAP_MUSIC, {
      volume: 0.5,
      loop: true,
      restart: false,
    });
  }, [gameOver, isTutorial, pauseMusic, playMusic, started, tutorialPaused]);

  const cameraTransformRef = useRef({ x: 0, scale: 1 });
  const angleRenderRef = useRef(0);

  // ================= VISUAL 60 FPS SEM RE-RENDER =================
  // O game loop continua no JS, mas posição/câmera vão direto para nós Animated.
  const cameraXAnim = useRef(new Animated.Value(0)).current;
  const cameraScaleAnim = useRef(new Animated.Value(1)).current;

  const playerXAnim = useRef(new Animated.Value(BASE_PLAYER_X)).current;
  const playerYAnim = useRef(new Animated.Value(SCREEN_HEIGHT / 2)).current;
  const playerAngleAnim = useRef(new Animated.Value(0)).current;
  const playerSkidXAnim = useRef(new Animated.Value(0)).current;
  const lastPlayerSkidXRef = useRef(0);

  type RacerVisual = {
    x: Animated.Value;
    y: Animated.Value;
    angle: Animated.Value;
    skidX: Animated.Value;
    lastSkidX: number;
    lastX: number;
    lastY: number;
    lastAngle: number;
  };

  const botVisualsRef = useRef<Record<string, RacerVisual>>({});

  if (Object.keys(botVisualsRef.current).length === 0) {
    botsRef.current.forEach((bot) => {
      botVisualsRef.current[bot.id] = {
        x: new Animated.Value(bot.x),
        y: new Animated.Value(bot.y),
        angle: new Animated.Value(bot.angle || 0),
        skidX: new Animated.Value(0),
        lastSkidX: 0,
        lastX: bot.x,
        lastY: bot.y,
        lastAngle: bot.angle || 0,
      };
    });
  }

  // Cache visual: evita atravessar a ponte JS/native com valores idênticos a cada tick.
  const lastCameraVisualRef = useRef({ x: Number.NaN, scale: Number.NaN });
  const lastPlayerVisualRef = useRef({
    x: Number.NaN,
    y: Number.NaN,
    angle: Number.NaN,
  });

  // Evita setState de arrays vazios a 30 FPS.
  // Quando um efeito existe, ele continua recebendo snapshots a 30 FPS.
  const lastDynamicRenderCountRef = useRef({
    pieces: 0,
    bullets: 0,
    tnts: 0,
    bubbles: 0,
    oil: 0,
  });
  const [focusedDriver, setFocusedDriver] = useState<number | string | null>(
    null,
  );

  const [leaderboard, setLeaderboard] = useState<
    { id: string; name: string }[]
  >([]);
  const lastOrderRef = useRef("");

  // Roster fixo da corrida para o HUD continuar mostrando quem foi eliminado.
  const [raceRoster, setRaceRoster] = useState<
    Array<{
      id: string;
      name: string;
      color: string;
      isPlayer: boolean;
    }>
  >([]);

  const [isBlindActive, setIsBlindActive] = useState(false);

  const [isCameraLocked, setIsCameraLocked] = useState(false);

  // ---- DECKS ---- //
  // SWAP
  const SWAP_COOLDOWN = CARD_MAP.swap.cooldownMs;
  const [activeSwap, setActiveSwap] = useState<{
    callerId: string;
    targetId?: string;
  } | null>(null);
  // Ref usada pelo game loop para não depender de closures antigas do React.
  const activeSwapRef = useRef<{ callerId: string; targetId?: string } | null>(
    null,
  );
  const [currentSwapTarget, setCurrentSwapTarget] = useState<string | null>(
    null,
  );
  const [swapCooldown, setSwapCooldown] = useState(0);
  const swapScaleAnim = useRef(new Animated.Value(1)).current;

  // CHAINS
  const CHAINS_COOLDOWN = CARD_MAP.chains.cooldownMs;
  const [activeChains, setActiveChains] = useState<{ callerId: string } | null>(
    null,
  );
  const [activeChainsState, setActiveChainsState] = useState<{
    callerId: string;
    targetId: string;
    duration: number;
  } | null>(null);
  const activeChainsStateRef = useRef<{
    callerId: string;
    targetId: string;
    duration: number;
  } | null>(null);
  const [chainsCooldown, setChainsCooldown] = useState(0);

  // GUIDED BULLET
  const BULLET_COOLDOWN = CARD_MAP.bullet.cooldownMs;
  const activeBulletsRef = useRef<
    {
      id: string;
      callerId: string;
      targetId: string;
      x: number;
      y: number;
      angle: number;
    }[]
  >([]);
  const [activeBulletEffect, setActiveBulletEffect] = useState<{
    callerId: string;
  } | null>(null);
  const [bulletCooldown, setBulletCooldown] = useState(0);
  const [bulletsToRender, setBulletsToRender] = useState(
    activeBulletsRef.current,
  );

  // OIL SPIT: estado mutável na engine; snapshots somente quando há poças.
  const OIL_SPIT_COOLDOWN = CARD_MAP.oil_spit.cooldownMs;
  const activeOilRef = useRef<OilPuddle[]>([]);
  const oilSequenceRef = useRef(0);
  const [oilSpitCooldown, setOilSpitCooldown] = useState(0);

  // MAGNET: duração por corredor, sem novos setState no loop de física.
  const MAGNET_COOLDOWN = CARD_MAP.magnet.cooldownMs;
  const [magnetCooldown, setMagnetCooldown] = useState(0);

  // EMP PULSE: timer da interferência vive no status de cada corredor.
  const EMP_PULSE_COOLDOWN = CARD_MAP.emp_pulse.cooldownMs;
  const [empPulseCooldown, setEmpPulseCooldown] = useState(0);
  const [oilsToRender, setOilsToRender] = useState<OilPuddle[]>([]);

  // TNT BOX
  const TNT_COOLDOWN = CARD_MAP.tnt.cooldownMs;
  const activeTNTRef = useRef<TNTBox[]>([]);
  const [tntCooldown, setTntCooldown] = useState(0);
  const [tntsToRender, setTntsToRender] = useState<TNTBox[]>([]);

  // TORNADO
  const TORNADO_COOLDOWN = CARD_MAP.tornado.cooldownMs;
  const [tornadoCooldown, setTornadoCooldown] = useState(0);
  const [activeTornado, setActiveTornado] = useState<{
    callerId: string;
  } | null>(null);
  const [tornadosToRender, setTornadosToRender] = useState<
    {
      id: string;
      callerId: string;
      callerX: number;
      callerY: number;
      victims: { id: string; x: number; y: number }[];
    }[]
  >([]);

  // SLOW SLOW
  const SLOW_COOLDOWN = CARD_MAP.slow_slow.cooldownMs;
  const [slowCooldown, setSlowCooldown] = useState(0);
  const [isSlowActive, setIsSlowActive] = useState(false);

  // NITRO POWER
  const NITRO_COOLDOWN = CARD_MAP.nitro_power.cooldownMs;
  const [nitroCooldown, setNitroCooldown] = useState(0);
  const [isNitroPowerActive, setIsNitroPowerActive] = useState(false);

  // BUBBLE LIFT
  const BUBBLE_COOLDOWN = CARD_MAP.bubble_lift.cooldownMs;
  const BUBBLE_DURATION = 60 * 3;
  const BUBBLE_RISE_DURATION = 30;
  const BUBBLE_LIFT_HEIGHT = 120;
  const BUBBLE_SPEED = 18;
  const activeBubblesRef = useRef<
    {
      id: string;
      callerId: string;
      targetId: string;
      x: number;
      y: number;
      angle: number;
      life: number;
    }[]
  >([]);
  const [bubbleCooldown, setBubbleCooldown] = useState(0);
  const [bubblesToRender, setBubblesToRender] = useState(
    activeBubblesRef.current,
  );

  // PROTEÇÃO E SOBREVIVÊNCIA
  const SHIELD_COOLDOWN = CARD_MAP.shield.cooldownMs;
  const QUICK_REPAIR_COOLDOWN = CARD_MAP.quick_repair.cooldownMs;
  const GHOST_COOLDOWN = CARD_MAP.ghost.cooldownMs;
  const SECOND_CHANCE_COOLDOWN = CARD_MAP.second_chance.cooldownMs;
  const ARMOR_COOLDOWN = CARD_MAP.armor.cooldownMs;
  const [shieldCooldown, setShieldCooldown] = useState(0);
  const [quickRepairCooldown, setQuickRepairCooldown] = useState(0);
  const [ghostCooldown, setGhostCooldown] = useState(0);
  const [secondChanceCooldown, setSecondChanceCooldown] = useState(0);
  const [armorCooldown, setArmorCooldown] = useState(0);

  // Snapshot leve do estado defensivo usado somente pelo HUD.
  // Atualiza apenas quando uma proteção realmente muda.
  const [playerProtectionHud, setPlayerProtectionHud] = useState({
    shieldCharges: 0,
    armorCharges: 0,
    secondChanceReady: false,
    isGhost: false,
  });

  const syncPlayerProtectionHud = useCallback(() => {
    const status = playerStatus.current;
    const next = {
      shieldCharges: status.shieldCharges,
      armorCharges: status.armorCharges,
      secondChanceReady: status.secondChanceReady,
      isGhost: status.isGhost,
    };

    setPlayerProtectionHud((prev) =>
      prev.shieldCharges === next.shieldCharges &&
      prev.armorCharges === next.armorCharges &&
      prev.secondChanceReady === next.secondChanceReady &&
      prev.isGhost === next.isGhost
        ? prev
        : next,
    );
  }, []);

  // EVENTOS VISUAIS DAS CARTAS DEFENSIVAS.
  // Um único evento por corredor é suficiente: o componente executa a animação
  // quando o ID muda, sem adicionar animações ao game loop.
  const { events: offlineImpactEvents, emit: emitOfflineImpact, clear: clearOfflineImpacts } = useRaceImpactEvents();
  const defenseVisualIdRef = useRef(0);
  const [defenseVisualEvents, setDefenseVisualEvents] = useState<
    Record<string, DefenseVisualEvent | undefined>
  >({});

  const triggerDefenseVisual = (
    racerId: string,
    type: DefenseVisualKind,
    amount?: number,
  ) => {
    defenseVisualIdRef.current += 1;

    setDefenseVisualEvents((prev) => ({
      ...prev,
      [racerId]: {
        id: defenseVisualIdRef.current,
        type,
        amount,
      },
    }));
  };

  //PEÇAS
  const activePiecesRef = useRef<DroppedPiece[]>([]);
  const [piecesToRender, setPiecesToRender] = useState<DroppedPiece[]>([]);

  // Caixa da corrida; CHIPs serão creditados na carteira somente ao concluir a partida.
  const sessionPartsRef = useRef({
    motor: 0,
    spray: 0,
    engrenagem: 0,
    chips: 0,
  });
  const [sessionPartsHud, setSessionPartsHud] = useState({
    motor: 0,
    spray: 0,
    engrenagem: 0,
    chips: 0,
  });

  // ID da partida
  const raceIdRef = useRef("");
  // Evita creditar a mesma partida mais de uma vez.
  const gameOverHandledRef = useRef(false);

  // Métricas objetivas usadas pelo XP e pelo catálogo dinâmico de missões.
  // Recursos coletados são cumulativos: perder loot ao tomar dano NÃO desfaz
  // progresso de uma missão de coleta.
  const racePerformanceRef = useRef({
    successfulAttacks: 0,
    successfulDefenses: 0,
    overtakes: 0,
    livesLost: 0,
    worstPosition: 1,
    bestPosition: TOTAL_RACERS,
    timeInTop3Seconds: 0,
    timeInFirstSeconds: 0,
    cardsUsed: 0,
    offensiveCardsUsed: 0,
    defensiveCardsUsed: 0,
    uniqueCardsUsed: [] as string[],
    uniqueOffensiveCardsUsed: [] as string[],
    opponentsEliminated: 0,
    collectedMotor: 0,
    collectedSpray: 0,
    collectedGears: 0,
    collectedTotal: 0,
  });

  // A posição é amostrada junto do leaderboard. Quando ela melhora,
  // contabilizamos quantas posições o player ganhou naquele intervalo.
  const lastSampledPlayerPositionRef = useRef<number | null>(null);
  const currentPlayerPositionRef = useRef(TOTAL_RACERS);

  // Os 3 IDs são sorteados UMA VEZ por corrida e ficam congelados até o resultado.
  const selectedObjectiveIdsRef = useRef<RaceObjectiveId[]>([]);
  const [raceObjectivesHud, setRaceObjectivesHud] = useState<
    RaceObjectiveResult[]
  >([]);

  const buildObjectivePerformanceSnapshot = (): RacePerformanceStats => ({
    perfectStart: miniGameClicksRef.current >= 3,
    successfulAttacks: racePerformanceRef.current.successfulAttacks,
    successfulDefenses: racePerformanceRef.current.successfulDefenses,
    overtakes: racePerformanceRef.current.overtakes,
    livesLost: racePerformanceRef.current.livesLost,
    worstPosition: racePerformanceRef.current.worstPosition,
    survived: !playerIsDead.current,
    bestPosition: racePerformanceRef.current.bestPosition,
    timeInTop3Seconds: racePerformanceRef.current.timeInTop3Seconds,
    timeInFirstSeconds: racePerformanceRef.current.timeInFirstSeconds,
    cardsUsed: racePerformanceRef.current.cardsUsed,
    offensiveCardsUsed: racePerformanceRef.current.offensiveCardsUsed,
    defensiveCardsUsed: racePerformanceRef.current.defensiveCardsUsed,
    uniqueCardsUsed: [...racePerformanceRef.current.uniqueCardsUsed],
    uniqueOffensiveCardsUsed: [
      ...racePerformanceRef.current.uniqueOffensiveCardsUsed,
    ],
    opponentsEliminated: racePerformanceRef.current.opponentsEliminated,
    collectedMotor: racePerformanceRef.current.collectedMotor,
    collectedSpray: racePerformanceRef.current.collectedSpray,
    collectedGears: racePerformanceRef.current.collectedGears,
    collectedTotal: racePerformanceRef.current.collectedTotal,
    selectedObjectiveIds: [...selectedObjectiveIdsRef.current],
  });

  const syncRaceObjectivesHud = (
    position = currentPlayerPositionRef.current,
  ) => {
    currentPlayerPositionRef.current = position;

    const next = evaluateRaceObjectivesLive(
      position,
      TOTAL_RACERS,
      buildObjectivePerformanceSnapshot(),
      selectedObjectiveIdsRef.current,
    );

    setRaceObjectivesHud((prev) => {
      const signature = (items: RaceObjectiveResult[]) =>
        items
          .map(
            (item) =>
              `${item.id}:${item.current}:${item.completed}:${item.progressText}`,
          )
          .join("|");

      return signature(prev) === signature(next) ? prev : next;
    });
  };

  const registerPlayerCardUse = (effect: string) => {
    racePerformanceRef.current.cardsUsed += 1;

    if (!racePerformanceRef.current.uniqueCardsUsed.includes(effect)) {
      racePerformanceRef.current.uniqueCardsUsed.push(effect);
    }

    if (getCardDefinition(effect)?.category === "attack") {
      racePerformanceRef.current.offensiveCardsUsed += 1;
      if (
        !racePerformanceRef.current.uniqueOffensiveCardsUsed.includes(effect)
      ) {
        racePerformanceRef.current.uniqueOffensiveCardsUsed.push(effect);
      }
    }

    if (getCardDefinition(effect)?.category === "defense") {
      racePerformanceRef.current.defensiveCardsUsed += 1;
    }

    if (tutorialModeRef.current && tutorialStepRef.current === "card") {
      moveTutorialTo("card", "draft");
    }

    syncRaceObjectivesHud();
  };

  const registerSuccessfulAttack = (sourceId: string, targetId: string) => {
    if (sourceId === "player" && targetId !== "player") {
      racePerformanceRef.current.successfulAttacks += 1;
      syncRaceObjectivesHud();
    }
  };

  const registerSuccessfulDefense = (racerId: string, sourceId?: string) => {
    if (racerId === "player" && sourceId && sourceId !== "player") {
      racePerformanceRef.current.successfulDefenses += 1;
      syncRaceObjectivesHud();
    }
  };

  const getTrophyReward = (position: number, didFinish: boolean) => {
    if (didFinish && position === 1) {
      return 1;
    }

    return 0;
  };

  /* ================= CORES DE VIDAS QUE IRÃO PARA O PLACAR DE POSIÇÕES ================= */
  const getLifeColor = (lives: number) => {
    if (lives >= 4) return "#00D084"; // Verde (Saudável)
    if (lives === 3) return "#FFD700"; // Amarelo (Atenção)
    if (lives === 2) return "#FF8C00"; // Laranja (Perigo)
    if (lives === 1) return "#FF4500"; // Vermelho (Por um fio)
    return "#888888"; // Cinza (Eliminado)
  };

  /* ================= MATCHMAKING + FISICA DOS BOTS ================= */
  function getCarSpeedKmhAtLevel(carType: CarKey, level: number) {
    const definition = carMaps[carType];
    const safeLevel = clampUpgradeLevel(level);
    const progress = (safeLevel - 1) / (MAX_MOTOR_LEVEL - 1);

    return (
      definition.stats.speed.base +
      (definition.stats.speed.maxUpgrade - definition.stats.speed.base) *
        progress
    );
  }

  function getCarAccelerationAtLevel(carType: CarKey, level: number) {
    const definition = carMaps[carType];
    const safeLevel = clampUpgradeLevel(level);
    const progress = (safeLevel - 1) / (MAX_MOTOR_LEVEL - 1);

    return (
      definition.stats.acceleration.base +
      (definition.stats.acceleration.maxUpgrade -
        definition.stats.acceleration.base) *
        progress
    );
  }

  function pickMatchedBotCarType(
    difficulty: BotDifficulty,
    botSpeedLevel: number,
  ): CarKey {
    const allCars = Object.keys(carMaps) as CarKey[];
    const playerTier = Number(selectedCarDefinition.tier ?? 1);

    // Easy/balanced ficam na mesma faixa de progressao visual do player.
    // Apenas o rival pode aparecer com um carro do proximo tier, e mesmo assim
    // sua velocidade REAL sera limitada logo abaixo para a corrida continuar justa.
    const maxTier = playerTier + (difficulty === "rival" ? 1 : 0);
    const maxNaturalRatio =
      difficulty === "easy" ? 1.05 : difficulty === "balanced" ? 1.18 : 1.35;

    const candidates = allCars.filter((carType) => {
      const definition = carMaps[carType];
      const candidateTier = Number(definition.tier ?? 1);
      const candidateTopSpeed = getCarSpeedKmhAtLevel(carType, botSpeedLevel);

      return (
        candidateTier <= maxTier &&
        candidateTopSpeed <= DYNAMIC_TOP_SPEED_KMH * maxNaturalRatio
      );
    });

    const pool = candidates.length > 0 ? candidates : [carKey as CarKey];
    const targetRatio =
      difficulty === "easy" ? 0.9 : difficulty === "rival" ? 1.08 : 0.98;

    const ranked = [...pool].sort((a, b) => {
      const aRatio =
        getCarSpeedKmhAtLevel(a, botSpeedLevel) /
        Math.max(1, DYNAMIC_TOP_SPEED_KMH);
      const bRatio =
        getCarSpeedKmhAtLevel(b, botSpeedLevel) /
        Math.max(1, DYNAMIC_TOP_SPEED_KMH);
      return Math.abs(aRatio - targetRatio) - Math.abs(bRatio - targetRatio);
    });

    // Sorteia entre os 3 carros mais adequados para manter variedade sem criar
    // grids absurdos como Buggy vs Ferrari/Lamborghini/Monster no inicio.
    const shortlist = ranked.slice(0, Math.min(3, ranked.length));
    return (
      shortlist[Math.floor(Math.random() * shortlist.length)] ??
      (carKey as CarKey)
    );
  }

  function generateBotsStats(
    playerStats: typeof carStats,
    difficulty: BotDifficulty = "balanced",
  ) {
    const getLevelOffset = () => {
      const roll = Math.random();

      if (difficulty === "easy") return roll < 0.75 ? -1 : 0;
      if (difficulty === "rival") return roll < 0.65 ? 0 : 1;
      if (roll < 0.2) return -1;
      if (roll < 0.8) return 0;
      return 1;
    };

    const botSpeedLevel = clampUpgradeLevel(
      playerStats.motor.speedLevel + getLevelOffset(),
    );
    const botAccelLevel = clampUpgradeLevel(
      playerStats.motor.accelerationLevel + getLevelOffset(),
    );
    const botJumpLevel = clampUpgradeLevel(
      playerStats.motor.jumpPowerLevel + getLevelOffset(),
    );
    const botDefenseLevel = clampUpgradeLevel(
      playerStats.engrenagem.defenseLevel + getLevelOffset(),
    );

    const botCarType = pickMatchedBotCarType(difficulty, botSpeedLevel);
    const naturalTopSpeedKmh = getCarSpeedKmhAtLevel(botCarType, botSpeedLevel);

    // Limite competitivo relativo ao player. O modelo ainda importa, mas nenhum bot
    // recebe uma vantagem estrutural gigantesca por ter sorteado um supercarro.
    const competitiveCap =
      DYNAMIC_TOP_SPEED_KMH *
      (difficulty === "easy" ? 0.95 : difficulty === "rival" ? 1.06 : 1.0);

    const finalTopSpeedKmh = Math.min(naturalTopSpeedKmh, competitiveCap);
    const maxSpeed = finalTopSpeedKmh / KMH_PER_PHYSICS_UNIT;

    const accelerationStat = getCarAccelerationAtLevel(
      botCarType,
      botAccelLevel,
    );
    const accelMultiplier =
      difficulty === "easy" ? 0.92 : difficulty === "rival" ? 1.03 : 0.98;
    const accelerationPerTick =
      (0.02 + Math.min(1, accelerationStat / 220) * 0.06) * accelMultiplier;

    return {
      carType: botCarType,
      maxSpeed,
      initialSpeed: maxSpeed * INITIAL_SPEED_RATIO,
      minSpeed: maxSpeed * BRAKE_MIN_SPEED_RATIO,
      accelerationPerTick,
      jumpForce: JUMP_FORCE - (botJumpLevel - 1) * 0.6,
      maxLives: balancedMaxLives(botDefenseLevel),
      defenseLevel: botDefenseLevel,
      cruiseMinRatio:
        difficulty === "easy" ? 0.82 : difficulty === "rival" ? 0.94 : 0.88,
    };
  }

  /* ================= SETA AS POSIÇÕES DE MODO ALEATORIO ================= */
  const setupPositions = () => {
    const positions = Array.from(
      { length: TOTAL_RACERS },
      (_, i) => BASE_PLAYER_X - i * GAP_BETWEEN_RACERS,
    );
    for (let i = positions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [positions[i], positions[j]] = [positions[j], positions[i]];
    }

    playerXRef.current = positions[0];
    playerXAnim.setValue(positions[0]);
    playerLivesRef.current = INITIAL_LIVES;
    setPlayerLives(INITIAL_LIVES);
    playerIsDead.current = false;
    playerStatus.current = { ...defaultStatus };
    activeEffectsTimers.current = {};
    activeOilRef.current = [];
    activePiecesRef.current = [];
    setPiecesToRender([]);
    lastDynamicRenderCountRef.current.pieces = 0;
    oilSequenceRef.current = 0;
    setOilsToRender([]);
    lastDynamicRenderCountRef.current.oil = 0;
    playerSkidXAnim.setValue(0);
    lastPlayerSkidXRef.current = 0;
    setOilSpitCooldown(0);
    setEmpPulseCooldown(0);
    setMagnetCooldown(0);
    setPlayerProtectionHud({
      shieldCharges: 0,
      armorCharges: 0,
      secondChanceReady: false,
      isGhost: false,
    });
    setDefenseVisualEvents({});
    clearOfflineImpacts();
    setIsSlowActive(false);
    playerSpeed.current = DYNAMIC_INITIAL_SPEED;
    scenarioTravelRef.current = 0;
    scenarioTravelAnim.setValue(0);
    analogInputRef.current = 0;
    analogKnobX.setValue(0);
    gameTime.current = 0;
    raceElapsedMsRef.current = 0;
    racePerformanceRef.current = {
      successfulAttacks: 0,
      successfulDefenses: 0,
      overtakes: 0,
      livesLost: 0,
      worstPosition: 1,
      bestPosition: TOTAL_RACERS,
      timeInTop3Seconds: 0,
      timeInFirstSeconds: 0,
      cardsUsed: 0,
      offensiveCardsUsed: 0,
      defensiveCardsUsed: 0,
      uniqueCardsUsed: [],
      uniqueOffensiveCardsUsed: [],
      opponentsEliminated: 0,
      collectedMotor: 0,
      collectedSpray: 0,
      collectedGears: 0,
      collectedTotal: 0,
    };

    const initialPlayerPosition =
      1 + positions.filter((position) => position > positions[0]).length;

    lastSampledPlayerPositionRef.current = initialPlayerPosition;
    currentPlayerPositionRef.current = initialPlayerPosition;
    racePerformanceRef.current.bestPosition = initialPlayerPosition;
    racePerformanceRef.current.worstPosition = initialPlayerPosition;

    selectedObjectiveIdsRef.current = selectRaceObjectives({
      deck: finalDeck,
      totalRacers: TOTAL_RACERS,
    });

    setRaceObjectivesHud(
      evaluateRaceObjectivesLive(
        initialPlayerPosition,
        TOTAL_RACERS,
        buildObjectivePerformanceSnapshot(),
        selectedObjectiveIdsRef.current,
      ),
    );

    final30WarningPlayedRef.current = false;
    timerPulseAnim.setValue(1);

    const startY = GROUND_Y - PLAYER_SIZE;

    const newBots = [...botsRef.current];
    const raceDifficulties = [...BOT_DIFFICULTIES];
    for (let i = raceDifficulties.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [raceDifficulties[i], raceDifficulties[j]] = [
        raceDifficulties[j],
        raceDifficulties[i],
      ];
    }

    for (let i = 0; i < 5; i++) {
      const refreshedStats = generateBotsStats(
        carStats,
        raceDifficulties[i] ?? "balanced",
      );
      newBots[i].x = positions[i + 1];
      newBots[i].y = startY;
      newBots[i].velocity = 0;
      newBots[i].speed = refreshedStats.initialSpeed;
      newBots[i].stats = refreshedStats;
      newBots[i].difficulty = raceDifficulties[i] ?? "balanced";
      newBots[i].maxLives = refreshedStats.maxLives;
      newBots[i].lives = refreshedStats.maxLives;
      newBots[i].isDead = false;
      newBots[i].status = { ...defaultStatus };
      newBots[i].activeEffectsTimers = {} as Partial<
        Record<CardEffect, number>
      >;
      newBots[i].deck = generateRandomDeck();
      newBots[i].carType = refreshedStats.carType;
      newBots[i].carColorFront = getRandomColor();
      newBots[i].carColorBack = getRandomColor();
      newBots[i].angle = 0;
    }
    botsRef.current = newBots;

    // Sincroniza imediatamente os nós visuais antes da contagem regressiva.
    newBots.forEach((bot) => {
      const visual = botVisualsRef.current[bot.id];
      if (!visual) return;
      visual.x.setValue(bot.x);
      visual.y.setValue(bot.y);
      visual.angle.setValue(bot.angle || 0);
      visual.skidX.setValue(0);
      visual.lastSkidX = 0;
      visual.lastX = bot.x;
      visual.lastY = bot.y;
      visual.lastAngle = bot.angle || 0;
    });

    // Atualiza metadados/HUD uma vez após sortear carros, cores e posições.
    setRaceSnapshotTick((tick) => tick + 1);

    setRaceRoster([
      {
        id: "player",
        name: "Você",
        color: selectedColorFront || "#00D084",
        isPlayer: true,
      },
      ...newBots.map((bot) => ({
        id: bot.id,
        name: bot.name,
        color: bot.carColorFront,
        isPlayer: false,
      })),
    ]);

    const randomSeconds = isTutorial
      ? 90
      : Math.floor(Math.random() * (180 - 60 + 1)) + 60;
    raceTimeRef.current = randomSeconds;
    timeRemainingRef.current = randomSeconds;
    setTimeRemaining(randomSeconds);
  };

  /* ================= USE EFFECT DE PREPARAÇÃO DO INICIO ================= */
  const hasPreparedOfflineRef = useRef(false);
  useEffect(() => {
    // React pode repetir setup/cleanup dos effects em desenvolvimento.
    // A corrida deve ser preparada uma vez, mas o timeout de entrada precisa
    // ser recriado se o primeiro effect tiver sido limpo antes de disparar.
    if (
      !hasPreparedOfflineRef.current &&
      !started &&
      !isCountingRef.current &&
      !gameOver
    ) {
      hasPreparedOfflineRef.current = true;
      sessionPartsRef.current = { motor: 0, spray: 0, engrenagem: 0, chips: 0 };
      setSessionPartsHud({ motor: 0, spray: 0, engrenagem: 0, chips: 0 });
      gameOverHandledRef.current = false;
      setShowFinishTransition(false);

      raceIdRef.current = `race-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 10)}`;

      const startY = GROUND_Y - PLAYER_SIZE;
      y.current = startY;
      playerYAnim.setValue(y.current);
      setupPositions();
    }

    const startDelay = setTimeout(() => {
      hideLoading();
      // Tutorial: o primeiro CONTINUAR aciona a largada.
      // Offline: largada automática depois da preparação.
      if (!isTutorial && !isCountingRef.current && !gameOver) {
        void startRaceSequence();
      }
    }, 2000);

    return () => clearTimeout(startDelay);
    // setupPositions e startRaceSequence usam o estado inicial desta montagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ================= FINALIZAÇÃO ÚNICA DA PARTIDA ================= */

  useEffect(() => {
    if (!gameOver || gameOverHandledRef.current) {
      return;
    }

    gameOverHandledRef.current = true;

    /*
     * Congela a corrida.
     */
    setStarted(false);

    /*
     * Para a música da corrida.
     */
    pauseMusic();

    /* ================================
       1. CLASSIFICAÇÃO FINAL
    ================================ */

    const finalRanking = [
      {
        id: "player",
        x: playerXRef.current,
      },

      ...botsRef.current.map((bot) => ({
        id: bot.id,
        x: bot.x,
      })),
    ].sort((a, b) => b.x - a.x);

    const playerPosition = playerIsDead.current
      ? TOTAL_RACERS
      : finalRanking.findIndex((racer) => racer.id === "player") + 1;

    racePerformanceRef.current.worstPosition = Math.max(
      racePerformanceRef.current.worstPosition,
      playerPosition,
    );

    const performance: RacePerformanceStats = {
      ...buildObjectivePerformanceSnapshot(),
      survived: !playerIsDead.current,
      selectedObjectiveIds: [...selectedObjectiveIdsRef.current],
    };

    /* ================================
       2. RECOMPENSAS
    ================================ */

    const rewards = {
      motor: Math.max(0, sessionPartsRef.current.motor),

      spray: Math.max(0, sessionPartsRef.current.spray),

      engrenagem: Math.max(0, sessionPartsRef.current.engrenagem),

      // CHIPs agora fazem parte da mesma claim idempotente de XP/peças/troféus.
      chips: Math.max(0, sessionPartsRef.current.chips),

      trophies: getTrophyReward(playerPosition, !playerIsDead.current),
    };

    /* ================================
       3. REGISTRA RESULTADO
    ================================ */

    void (async () => {
      try {
        const completion = await raceRewardsService.completeRace({
          raceId: raceIdRef.current,

          position: playerPosition,

          totalRacers: TOTAL_RACERS,

          carId: carKey,

          carVisual: {
            colorFront: selectedColorFront || "#cc0000",

            colorBack: selectedColorBack || "#000000",
          },

          rewards,

          performance,

          unlocks: [],

          finishedAt: Date.now(),

          isNewRecord: false,
        });

        /* ================================
         4. FALLBACK DE SEGURANÇA
      ================================ */

        if (!completion.result) {
          console.warn(
            "[RaceResult] Não foi possível concluir a corrida:",
            completion.status,
          );

          // O onboarding não deve virar um ciclo infinito se o crédito da
          // corrida falhar. Não fingimos prêmio: só liberamos a navegação.
          if (isTutorial) finishTutorial();
          router.replace("/CarSelectionScreen" as any);

          return;
        }

        /* ================================
         5. FINALIZA O ONBOARDING
      ================================ */

        if (isTutorial) {
          finishTutorial();
        }

        /* ================================
         6. TRANSIÇÃO VISUAL
      ================================ */

        setShowFinishTransition(true);
      } catch (error) {
        // Evita deixar offline/tutorial presos no mapa se o serviço lançar erro.
        console.error("[WILD OFFLINE] Falha ao registrar resultado:", error);
        if (isTutorial) finishTutorial();
        router.replace("/CarSelectionScreen" as any);
      }
    })();
  }, [
    gameOver,
    pauseMusic,
    router,
    carKey,
    selectedColorFront,
    selectedColorBack,
    isTutorial,
    finishTutorial,
  ]);

  /* ================= PRESSÃO DOS 30 SEGUNDOS FINAIS ================= */
  const pulseRaceTimer = useCallback(
    (scale: number) => {
      timerPulseAnim.stopAnimation();
      timerPulseAnim.setValue(1);

      Animated.sequence([
        Animated.spring(timerPulseAnim, {
          toValue: scale,
          speed: 28,
          bounciness: 8,
          useNativeDriver: true,
        }),
        Animated.spring(timerPulseAnim, {
          toValue: 1,
          speed: 24,
          bounciness: 5,
          useNativeDriver: true,
        }),
      ]).start();
    },
    [timerPulseAnim],
  );

  useEffect(() => {
    if (!started || gameOver || timeRemaining <= 0 || timeRemaining > 30) {
      return;
    }

    if (timeRemaining === 30) {
      if (!final30WarningPlayedRef.current) {
        final30WarningPlayedRef.current = true;
        playFinal30Warning();
      }

      pulseRaceTimer(1.24);
      return;
    }

    // Um único tick por segundo. Nada deste efeito entra no loop de física de 60 FPS.
    playRaceTick();
    pulseRaceTimer(timeRemaining <= 10 ? 1.18 : 1.1);
  }, [
    started,
    gameOver,
    timeRemaining,
    playRaceTick,
    playFinal30Warning,
    pulseRaceTimer,
  ]);

  /* ================= GAME LOOP ================= */
  useEffect(() => {
    if (!started || gameOver) return;

    let animationFrameId = 0;
    let previousFrameAt = 0;
    let accumulator = 0;
    let lastVisualAt = 0;
    let lastHudSnapshotAt = 0;
    let lastDynamicSnapshotAt = 0;
    const FIXED_STEP_MS = 1000 / 60;
    const VISUAL_STEP_MS = 1000 / 30; // máximo 30 atualizações visuais por segundo

    const stepGame = () => {
      gameTime.current += 1;
      if (playerStatus.current.oilSlipTimer > 0)
        playerStatus.current.oilSlipTimer -= 1;
      if (playerStatus.current.empTimer > 0) playerStatus.current.empTimer -= 1;

      if (gameTime.current % 60 === 0) {
        setBoost((prev) => Math.min(prev + 1, MAX_BOOST));
      }

      if (playerStatus.current.invincibleTimer > 0) {
        playerStatus.current.invincibleTimer -= 1;
      }

      // O cronômetro roda no RAF (tempo real), não nesta física fixa de 60 Hz.
      // Quando a CPU atrasa, o jogo pode descartar ticks; o relógio NÃO atrasa.
      if (!isCameraLocked) {
        const CAMERA_OFFSET_X = SCREEN_WIDTH * 0.35;

        cameraTransformRef.current = {
          x: -playerXRef.current + CAMERA_OFFSET_X,
          scale: 1,
        };
      }

      // ================= VELOCIDADE EFETIVA DO PLAYER =================
      // Slow Slow deixa de ser um clamp aplicado no fim do cálculo. Em vez disso,
      // ele reduz toda a faixa de pilotagem. Assim acelerador e freio continuam
      // respondendo enquanto o debuff está ativo.
      const slowMultiplier = playerStatus.current.isSlowed
        ? SLOW_SPEED_MULTIPLIER
        : 1;

      const effectiveNormalMaxSpeed = DYNAMIC_MAX_SPEED * slowMultiplier;
      const effectiveMinSpeed = effectiveNormalMaxSpeed * BRAKE_MIN_SPEED_RATIO;

      const nitroCardActive = Boolean(
        activeEffectsTimers.current["nitro_power"] &&
        activeEffectsTimers.current["nitro_power"]! > 0,
      );

      if (playerStatus.current.isStunned) {
        playerSpeed.current = 0;
      } else if (nitroCardActive) {
        // Carta Nitro: acelera o teto efetivo. Se houver Slow Slow ao mesmo tempo,
        // o nitro ajuda, mas não apaga completamente o debuff.
        playerSpeed.current =
          effectiveNormalMaxSpeed * NITRO_CARD_SPEED_MULTIPLIER;
      } else if (isNitroActive.current) {
        // Nitro carregado pelo vácuo usa a mesma regra, com multiplicador próprio.
        playerSpeed.current = effectiveNormalMaxSpeed * NITRO_SPEED_MULTIPLIER;

        nitroTimer.current -= 1;
        if (nitroTimer.current <= 0) {
          isNitroActive.current = false;
          nitroCharge.current = 0;
          setNitroReady(false);
          setNitroPercent(0);
          playerSpeed.current = effectiveNormalMaxSpeed;

          // Se o jogador conquistou a largada perfeita, esperamos o impulso
          // terminar de verdade antes de congelar a corrida para ensinar
          // o acelerador. Assim o controle já estará disponível ao continuar.
          if (
            tutorialModeRef.current &&
            tutorialStepRef.current === "perfect_start"
          ) {
            moveTutorialTo("perfect_start", "accelerate");
          }
        }
      } else {
        // ================= CONTROLE ANALÓGICO =================
        // O teto e o piso usados pelo analógico já incluem Slow Slow quando ativo.
        playerSpeed.current = Math.min(
          playerSpeed.current,
          effectiveNormalMaxSpeed,
        );

        const rawAnalogInput = analogInputRef.current;
        const analogInput = playerStatus.current.controlsInverted
          ? -rawAnalogInput
          : rawAnalogInput;

        const magnitude = Math.abs(analogInput);

        if (magnitude > ANALOG_DEAD_ZONE) {
          const intensity = Math.min(
            1,
            (magnitude - ANALOG_DEAD_ZONE) / (1 - ANALOG_DEAD_ZONE),
          );

          if (analogInput > 0) {
            const accelerationPerTick =
              DYNAMIC_ACCELERATION_PER_TICK *
              intensity *
              (playerStatus.current.oilSlipTimer > 0 ? 0.35 : 1);

            playerSpeed.current = Math.min(
              effectiveNormalMaxSpeed,
              playerSpeed.current + accelerationPerTick,
            );
          } else {
            const brakePerTick = Math.max(
              0.055,
              DYNAMIC_ACCELERATION_PER_TICK * 1.55,
            );

            playerSpeed.current = Math.max(
              effectiveMinSpeed,
              playerSpeed.current - brakePerTick * intensity,
            );
          }
        }
        // Neutro = mantém a velocidade atual, inclusive durante Slow Slow.
      }

      if (playerStatus.current.oilSlipTimer > 0) {
        playerSpeed.current = Math.min(
          playerSpeed.current,
          effectiveNormalMaxSpeed * OIL_SPEED_MULTIPLIER,
        );
      }

      const dynamicSpeed = playerSpeed.current;
      let isDrafting = false;
      botsRef.current.forEach((bot) => {
        const distanceToBot = bot.x - playerXRef.current;
        if (
          distanceToBot > 10 &&
          distanceToBot < 120 &&
          Math.abs(bot.y - y.current) < 30
        )
          isDrafting = true;
      });

      if (isDrafting && !isNitroActive.current && nitroCharge.current < 100) {
        if (tutorialModeRef.current && tutorialStepRef.current === "draft") {
          moveTutorialTo("draft", "nitro");
        }

        nitroCharge.current += 0.8;
        if (nitroCharge.current >= 100) {
          nitroCharge.current = 100;
          if (!isNitroReadyRef.current) setNitroReady(true);
        }
        if (gameTime.current % 10 === 0) setNitroPercent(nitroCharge.current);
      } else if (
        !isDrafting &&
        !isNitroActive.current &&
        nitroCharge.current > 0
      ) {
        nitroCharge.current = Math.max(nitroCharge.current - 0.2, 0);
        if (nitroCharge.current < 100 && isNitroReadyRef.current)
          setNitroReady(false);
        if (gameTime.current % 10 === 0) setNitroPercent(nitroCharge.current);
      }

      // Placar e Efeitos (Mantidos Iguais)
      if (gameTime.current % 30 === 0) {
        const allRacers = [
          { id: "player", name: "Você (P1)", x: playerXRef.current },
          ...botsRef.current.map((b) => ({ id: b.id, name: b.name, x: b.x })),
        ].sort((a, b) => b.x - a.x);
        const sampledPlayerPosition =
          allRacers.findIndex((r) => r.id === "player") + 1;
        if (sampledPlayerPosition > 0) {
          racePerformanceRef.current.worstPosition = Math.max(
            racePerformanceRef.current.worstPosition,
            sampledPlayerPosition,
          );
          racePerformanceRef.current.bestPosition = Math.min(
            racePerformanceRef.current.bestPosition,
            sampledPlayerPosition,
          );

          const previousPosition = lastSampledPlayerPositionRef.current;

          if (
            previousPosition !== null &&
            sampledPlayerPosition < previousPosition
          ) {
            racePerformanceRef.current.overtakes +=
              previousPosition - sampledPlayerPosition;
          }

          lastSampledPlayerPositionRef.current = sampledPlayerPosition;
          currentPlayerPositionRef.current = sampledPlayerPosition;
          syncRaceObjectivesHud(sampledPlayerPosition);
        }
        const currentOrder = allRacers.map((r) => r.id).join(",");
        if (currentOrder !== lastOrderRef.current) {
          setLeaderboard(allRacers.map((r) => ({ id: r.id, name: r.name })));
          lastOrderRef.current = currentOrder;
        }
      }

      // Tempo de domínio é contado uma vez por segundo, fora do render.
      if (gameTime.current % 60 === 0 && !playerIsDead.current) {
        const sampledPosition = currentPlayerPositionRef.current;
        if (sampledPosition <= 3)
          racePerformanceRef.current.timeInTop3Seconds += 1;
        if (sampledPosition === 1)
          racePerformanceRef.current.timeInFirstSeconds += 1;
        syncRaceObjectivesHud(sampledPosition);
      }

      for (const [effect, timeLeft] of Object.entries(
        activeEffectsTimers.current,
      )) {
        if (timeLeft && timeLeft > 0) {
          activeEffectsTimers.current[effect as CardEffect] = timeLeft - 1;
          if (timeLeft - 1 === 0) {
            switch (effect) {
              case "heavy_gravity":
                playerStatus.current.gravityMultiplier = 1;
                break;
              case "invert_controls":
                playerStatus.current.controlsInverted = false;
                break;
              case "blind":
                playerStatus.current.isBlind = false;
                setIsBlindActive(false);
                break;
              case "panic":
                playerStatus.current.isPanicking = false;
                break;
              case "ghost":
                playerStatus.current.isGhost = false;
                syncPlayerProtectionHud();
                break;
              case "score_boost":
                playerStatus.current.scoreMultiplier = 1;
                break;
              case "slow_slow":
                playerStatus.current.isSlowed = false;
                setIsSlowActive(false);
                break;
              case "bubble_lift":
                playerStatus.current.isLevitating = false;
                playerStatus.current.bubbleLiftStartY = null;
                velocity.current = 0;
                break;
            }
          }
        }
      }

      if (playerStatus.current.isLevitating) {
        playerSpeed.current = 0;
        velocity.current = 0;
        isGrounded.current = false;

        const remaining = activeEffectsTimers.current.bubble_lift ?? 0;

        const elapsed = BUBBLE_DURATION - remaining;

        const startY = playerStatus.current.bubbleLiftStartY ?? y.current;

        const riseProgress = Math.min(elapsed / BUBBLE_RISE_DURATION, 1);

        // easeOutCubic
        const eased = 1 - Math.pow(1 - riseProgress, 3);

        const targetY = startY - BUBBLE_LIFT_HEIGHT * eased;

        const floating =
          riseProgress >= 1 ? Math.sin(gameTime.current * 0.12) * 6 : 0;

        y.current = targetY + floating;
      } else {
        const currentGravity = GRAVITY * playerStatus.current.gravityMultiplier;

        velocity.current += currentGravity;
        y.current += velocity.current;
      }

      // --- 2. PISTA RETA ---
      // Não existem mais blocos/rampas. O chão inteiro usa GROUND_Y.
      // Isso remove geração procedural, deslocamento de blocos e cálculos de curva
      // do caminho crítico de 60 FPS.

      // --- 3. INTELIGÊNCIA DE CORRIDA DOS BOTS  ---
      botsRef.current.forEach((bot) => {
        if (bot.status.invincibleTimer > 0) bot.status.invincibleTimer -= 1;

        if (bot.status.oilSlipTimer > 0) bot.status.oilSlipTimer -= 1;
        if (bot.status.empTimer > 0) bot.status.empTimer -= 1;

        if (bot.isDead) {
          bot.speed = Math.max(bot.speed - FRICTION, 0);
          bot.x += bot.speed - dynamicSpeed;

          // Mantém o impulso recebido pela explosão e faz o carro destruído girar no ar.
          bot.velocity += GRAVITY;
          bot.y += bot.velocity;
          bot.angle = (bot.angle + 32) % 360;

          return; // ESSE RETURN IMPEDE A IA DO BOT DO LOOP SER EXECUTADA
        }

        // O alvo de velocidade não precisa ser sorteado 60 vezes por segundo por bot.
        // Atualizamos 4x/s: menos Math.random/GC e comportamento menos "nervoso".
        if (gameTime.current % 15 === 0) {
          bot.targetSpeed =
            bot.stats.maxSpeed *
            (bot.stats.cruiseMinRatio +
              Math.random() * (1 - bot.stats.cruiseMinRatio));

          if (bot.x < playerXRef.current - BOT_CATCHUP_DISTANCE) {
            bot.targetSpeed = bot.stats.maxSpeed * BOT_CATCHUP_MULTIPLIER;
          }
        }

        let targetSpeed = bot.targetSpeed;

        // ================= SLOW SLOW =================
        if (bot.status.isSlowed) {
          const slowMaxSpeed = bot.stats.maxSpeed * 0.4;
          targetSpeed = slowMaxSpeed;

          bot.speed = Math.min(bot.speed, slowMaxSpeed);
        }

        // ================= NITRO POWER =================
        else if (
          bot.activeEffectsTimers["nitro_power"] &&
          bot.activeEffectsTimers["nitro_power"] > 0
        ) {
          targetSpeed = bot.stats.maxSpeed * NITRO_POWER_MULTIPLIER;
          bot.speed = targetSpeed;
        }

        if (bot.status.oilSlipTimer > 0) {
          targetSpeed = Math.min(
            targetSpeed,
            bot.stats.maxSpeed * OIL_SPEED_MULTIPLIER,
          );
          bot.speed = Math.min(bot.speed, targetSpeed);
        }

        // ================= ACELERAÇÃO NORMAL =================
        if (bot.speed < targetSpeed) {
          bot.speed += bot.stats.accelerationPerTick;
          bot.speed = Math.min(bot.speed, targetSpeed);
        }

        if (bot.speed > targetSpeed) {
          bot.speed = Math.max(bot.speed - FRICTION, targetSpeed);
        }

        bot.x += bot.speed - dynamicSpeed;

        bot.deck.forEach((card) => {
          if (card.currentCooldown > 0) card.currentCooldown -= 1;
        });

        for (const [effect, timeLeft] of Object.entries(
          bot.activeEffectsTimers,
        )) {
          if (timeLeft && (timeLeft as number) > 0) {
            bot.activeEffectsTimers[effect as CardEffect] =
              (timeLeft as number) - 1;
            if ((timeLeft as number) - 1 === 0) {
              if (effect === "heavy_gravity") bot.status.gravityMultiplier = 1;
              if (effect === "panic") bot.status.isPanicking = false;
              if (effect === "slow_slow") bot.status.isSlowed = false;
              if (effect === "bubble_lift") bot.status.isLevitating = false;
              bot.status.bubbleLiftStartY = null;
              bot.velocity = 0;
              if (effect === "ghost") bot.status.isGhost = false;
            }
          }
        }

        if (bot.status.isLevitating) {
          bot.speed = 0;
          bot.velocity = 0;

          const remaining = bot.activeEffectsTimers.bubble_lift ?? 0;

          const elapsed = BUBBLE_DURATION - remaining;

          const startY = bot.status.bubbleLiftStartY ?? bot.y;

          const riseProgress = Math.min(elapsed / BUBBLE_RISE_DURATION, 1);

          const eased = 1 - Math.pow(1 - riseProgress, 3);

          const targetY = startY - BUBBLE_LIFT_HEIGHT * eased;

          const floating =
            riseProgress >= 1 ? Math.sin(gameTime.current * 0.12) * 6 : 0;

          bot.y = targetY + floating;
        } else {
          const currentBotGravity = GRAVITY * bot.status.gravityMultiplier;

          bot.velocity += currentBotGravity;
          bot.y += bot.velocity;
        }

        const botFootY = bot.y + PLAYER_SIZE;
        let targetBotAngle = 0;

        if (bot.status.isLevitating) {
          targetBotAngle = Math.sin(gameTime.current * 0.06) * 7;
        } else if (bot.status.isStunned) {
          targetBotAngle = (gameTime.current * 35) % 360;
        } else if (bot.status.oilSlipTimer > 0) {
          targetBotAngle = Math.sin(gameTime.current * 0.31) * 17;
        }
        // Pista reta: uma comparação substitui a busca do bloco + trigonometria.
        if (bot.velocity >= 0 && botFootY >= GROUND_Y - 25) {
          bot.y = GROUND_Y - PLAYER_SIZE + 6;
          bot.velocity = 0;
          bot.status.isStunned = false;
        }

        bot.angle = targetBotAngle;
      });

      botsRef.current = botsRef.current.filter(
        (bot) => bot.y <= SCREEN_HEIGHT + 100,
      );

      // --- 4. AVALIAÇÃO DA INTELIGÊNCIA DOS BOTS ---
      if (gameTime.current % 15 === 0) processBotsAI();

      // --- 5. EFEITO DA CORRENTE (CHAINS) ---
      if (
        activeChainsStateRef.current &&
        activeChainsStateRef.current.duration > 0
      ) {
        const { callerId, targetId } = activeChainsStateRef.current;

        const callerX =
          callerId === "player"
            ? playerXRef.current
            : botsRef.current.find((b) => b.id === callerId)?.x || -1000;
        const targetX =
          targetId === "player"
            ? playerXRef.current
            : botsRef.current.find((b) => b.id === targetId)?.x || -1000;

        const distanceBetween = Math.abs(targetX - callerX);

        if (distanceBetween <= 20) {
          activeChainsStateRef.current = null;
          setActiveChainsState(null);
          setActiveChains(null);
        } else {
          const PULL_FORCE = 0.11;
          const POSITION_PULL = 0.4;

          if (callerId === "player") {
            playerSpeed.current += PULL_FORCE;
            playerXRef.current += POSITION_PULL;
          } else {
            const callerBot = botsRef.current.find((b) => b.id === callerId);
            if (callerBot) {
              callerBot.speed += PULL_FORCE;
              callerBot.x += POSITION_PULL;
            }
          }

          if (targetId === "player") {
            playerSpeed.current -= PULL_FORCE;
            if (playerSpeed.current < 1) {
              playerSpeed.current = 1;
            }
            playerXRef.current -= POSITION_PULL;
          } else {
            const targetBot = botsRef.current.find((b) => b.id === targetId);
            if (targetBot) {
              targetBot.speed -= PULL_FORCE;
              if (targetBot.speed < 1) {
                targetBot.speed = 1;
              }
              targetBot.x -= POSITION_PULL;
            }
          }

          // Diminui o tempo diretamente na referência (muito mais performático do que um setState a cada frame)
          activeChainsStateRef.current.duration -= 1;
        }
      } else if (
        activeChainsStateRef.current &&
        activeChainsStateRef.current.duration <= 0
      ) {
        activeChainsStateRef.current = null;
        setActiveChainsState(null);
        setActiveChains(null);
      }

      // --- 5.1. FÍSICA DO MÍSSIL GUIADO ---
      let remainingBullets: typeof activeBulletsRef.current = [];
      activeBulletsRef.current.forEach((bullet) => {
        const getCoords = (id: string) => {
          if (id === "player")
            return {
              x: playerXRef.current + PLAYER_SIZE / 2,
              y: y.current + PLAYER_SIZE / 2,
            };
          const bot = botsRef.current.find((b) => b.id === id);
          return bot
            ? { x: bot.x + PLAYER_SIZE / 2, y: bot.y + PLAYER_SIZE / 2 }
            : null;
        };

        const targetCoords = getCoords(bullet.targetId);

        if (!targetCoords) return;

        const dx = targetCoords.x - bullet.x;
        const dy = targetCoords.y - bullet.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < 25) {
          const JUMP_PENALTY = JUMP_FORCE * 1.2;
          const SPEED_PENALTY = 0;

          const hit = applyDamage(bullet.targetId, bullet.callerId);
          if (!hit) return;

          registerSuccessfulAttack(bullet.callerId, bullet.targetId);

          if (bullet.targetId === "player") {
            playerSpeed.current = SPEED_PENALTY;
            velocity.current = JUMP_PENALTY;
            isGrounded.current = false;
            playerStatus.current.isStunned = true;
          } else {
            const targetBot = botsRef.current.find(
              (b) => b.id === bullet.targetId,
            );
            if (targetBot) {
              targetBot.speed = SPEED_PENALTY;
              targetBot.velocity = JUMP_PENALTY;
              targetBot.status.isStunned = true;
            }
          }
        } else {
          const BULLET_SPEED = 25;
          bullet.angle = Math.atan2(dy, dx) * (180 / Math.PI);
          bullet.x += (dx / distance) * BULLET_SPEED;
          bullet.y += (dy / distance) * BULLET_SPEED;
          remainingBullets.push(bullet);
        }
      });
      activeBulletsRef.current = remainingBullets;

      // --- 5.2. FÍSICA DO TNT  ---
      let remainingTNT: TNTBox[] = [];
      activeTNTRef.current.forEach((tnt) => {
        tnt.x -= dynamicSpeed;

        if (tnt.state === "exploding") {
          tnt.timer -= 1;
          if (tnt.timer > 0) remainingTNT.push(tnt);
        } else {
          tnt.timer -= 1;

          // Pista reta: TNT cai diretamente para a altura fixa do chão.
          if (tnt.y + PLAYER_SIZE < GROUND_Y - 5) {
            tnt.y += GRAVITY * 6;
          } else {
            tnt.y = GROUND_Y - PLAYER_SIZE;
          }

          // --- 6 DETECÇÃO DE COLISÃO POR PROXIMIDADE ---
          let hitRacer = false;
          // Pequena janela de 15 frames (~0.2s) de imunidade para evitar que quem soltou exploda instantaneamente
          const safetyWindow = tnt.timer < 60 * 10 - 15;

          if (safetyWindow) {
            // Distância ao quadrado evita Math.sqrt no loop de física.
            const playerDx = playerXRef.current - tnt.x;
            const playerDy = y.current - tnt.y;
            if (playerDx * playerDx + playerDy * playerDy < 40 * 40)
              hitRacer = true;

            botsRef.current.forEach((bot) => {
              if (!bot.isDead) {
                const botDx = bot.x - tnt.x;
                const botDy = bot.y - tnt.y;
                if (botDx * botDx + botDy * botDy < 40 * 40) hitRacer = true;
              }
            });
          }

          // EXPLOSÃO! (Ativa por tempo limite OU se algum corredor encostar)
          if (tnt.timer <= 0 || hitRacer) {
            tnt.state = "exploding";
            tnt.timer = 34; // ~566 ms: tempo suficiente para os 8 frames da explosão

            const EXPLOSION_RADIUS = 160;
            const JUMP_PENALTY = JUMP_FORCE * 2.0;

            const applyBlast = (racerId: string, rx: number, ry: number) => {
              const dx = rx - tnt.x;
              const dy = ry - tnt.y;
              const distSq = dx * dx + dy * dy;

              if (distSq < EXPLOSION_RADIUS * EXPLOSION_RADIUS) {
                const hit = applyDamage(racerId, tnt.callerId);
                if (!hit) return;

                registerSuccessfulAttack(tnt.callerId, racerId);

                if (racerId === "player") {
                  playerSpeed.current = 0;
                  velocity.current = JUMP_PENALTY;
                  isGrounded.current = false;
                  playerStatus.current.isStunned = true;
                } else {
                  const bot = botsRef.current.find((b) => b.id === racerId);
                  if (bot) {
                    bot.speed = 0;
                    bot.velocity = JUMP_PENALTY;
                    bot.status.isStunned = true;
                  }
                }
              }
            };

            applyBlast("player", playerXRef.current, y.current);
            botsRef.current.forEach((b) => applyBlast(b.id, b.x, b.y));
          }
          remainingTNT.push(tnt);
        }
      });
      activeTNTRef.current = remainingTNT;

      // --- OIL SPIT: poças curtas, fixas na pista e de uso único ---
      // Mesma convenção de coordenadas do TNT. Não muda posição lógica dos carros.
      const remainingOil: OilPuddle[] = [];
      for (const oil of activeOilRef.current) {
        oil.x -= dynamicSpeed;
        oil.remainingFrames -= 1;
        if (oil.armFrames > 0) oil.armFrames -= 1;
        if (oil.remainingFrames <= 0 || oil.x < -100) continue;
        if (oil.armFrames > 0) {
          remainingOil.push(oil);
          continue;
        }

        let consumed = false;
        const playerGrounded =
          Math.abs(y.current + PLAYER_SIZE - (GROUND_Y + 6)) < 20;
        if (
          oil.callerId !== "player" &&
          !playerIsDead.current &&
          playerGrounded &&
          Math.abs(playerXRef.current + PLAYER_SIZE / 2 - oil.x) < 34
        ) {
          consumed = applyOilSpitHit("player", oil.callerId);
        }
        if (!consumed) {
          for (const bot of botsRef.current) {
            const grounded =
              Math.abs(bot.y + PLAYER_SIZE - (GROUND_Y + 6)) < 20;
            if (bot.isDead || !grounded || bot.id === oil.callerId) continue;
            if (Math.abs(bot.x + PLAYER_SIZE / 2 - oil.x) < 34) {
              consumed = applyOilSpitHit(bot.id, oil.callerId);
              if (consumed) break;
            }
          }
        }
        if (!consumed) remainingOil.push(oil);
      }
      activeOilRef.current = remainingOil;

      // --- 5.3 BUBBLE LIFT ---
      // Atualiza uma vez por frame, independentemente da quantidade de TNTs ativas.
      const remainingBubbles: typeof activeBubblesRef.current = [];
      activeBubblesRef.current.forEach((bubble) => {
        const targetCoords =
          bubble.targetId === "player"
            ? {
                x: playerXRef.current + PLAYER_SIZE / 2,
                y: y.current + PLAYER_SIZE / 2,
              }
            : (() => {
                const bot = botsRef.current.find(
                  (b) => b.id === bubble.targetId,
                );
                return bot
                  ? { x: bot.x + PLAYER_SIZE / 2, y: bot.y + PLAYER_SIZE / 2 }
                  : null;
              })();

        if (!targetCoords) return;

        const dx = targetCoords.x - bubble.x;
        const dy = targetCoords.y - bubble.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < 30) {
          applyCardEffect("bubble_lift", bubble.targetId, bubble.callerId);
          return;
        }

        const BUBBLE_SPEED = 18;
        bubble.x += (dx / distance) * BUBBLE_SPEED;
        bubble.y += (dy / distance) * BUBBLE_SPEED;
        remainingBubbles.push(bubble);
      });
      activeBubblesRef.current = remainingBubbles;

      // --- 7. COLISÃO DO PLAYER COM A PISTA RETA ---
      let landedOnGround = false;
      const playerFootY = y.current + PLAYER_SIZE;
      let targetAngle = 0;

      if (playerStatus.current.isLevitating) {
        targetAngle = Math.sin(gameTime.current * 0.06) * 7;
      } else if (playerStatus.current.isStunned) {
        targetAngle = (gameTime.current * 35) % 360;
      } else if (playerStatus.current.oilSlipTimer > 0) {
        targetAngle = Math.sin(gameTime.current * 0.31) * 17;
      }

      if (velocity.current >= 0 && playerFootY >= GROUND_Y - 25) {
        y.current = GROUND_Y - PLAYER_SIZE + 6;
        velocity.current = 0;
        landedOnGround = true;
        playerStatus.current.isStunned = false;
      }

      angleRenderRef.current = targetAngle;
      isGrounded.current = landedOnGround;

      if (y.current > SCREEN_HEIGHT + 100) {
        playerIsDead.current = true;
        setGameOver(true);
        return;
      }

      // --- 6 FÍSICA / LOOT / MAGNET: dados em refs, render de itens a 30 FPS ---
      const remainingPieces: DroppedPiece[] = [];
      const playerMagnet =
        !playerIsDead.current && (activeEffectsTimers.current.magnet ?? 0) > 0;
      const magnetBots = botsRef.current.filter(
        (bot) => !bot.isDead && (bot.activeEffectsTimers.magnet ?? 0) > 0,
      );
      let playerCollected = false;

      activePiecesRef.current.forEach((piece) => {
        piece.x -= dynamicSpeed;
        piece.velY += GRAVITY;
        piece.y += piece.velY;

        if (piece.y + 20 >= GROUND_Y) {
          piece.y = GROUND_Y - 20;
          piece.velY = 0;
        }

        // O ímã mais próximo dentro do raio é o dono da atração deste frame.
        // O drop é sempre o MESMO objeto: nunca duplicamos nem criamos recursos.
        let magnetX = 0;
        let magnetY = 0;
        let magnetOwner: string | null = null;
        let nearestSq = MAGNET_RADIUS_SQ;
        if (playerMagnet) {
          const dx = playerXRef.current - piece.x;
          const dy = y.current - piece.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < nearestSq) {
            nearestSq = distSq;
            magnetX = playerXRef.current;
            magnetY = y.current;
            magnetOwner = "player";
          }
        }
        for (const bot of magnetBots) {
          const dx = bot.x - piece.x;
          const dy = bot.y - piece.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < nearestSq) {
            nearestSq = distSq;
            magnetX = bot.x;
            magnetY = bot.y;
            magnetOwner = bot.id;
          }
        }

        if (magnetOwner) {
          const dx = magnetX - piece.x;
          const dy = magnetY - piece.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          const travel = Math.min(
            distance,
            Math.max(6, Math.min(22, distance * 0.13)),
          );
          if (distance > 0) {
            piece.x += (dx / distance) * travel;
            piece.y += (dy / distance) * travel;
            piece.velY = Math.min(0, piece.velY);
          }
        }

        const pieceDx = playerXRef.current - piece.x;
        const pieceDy = y.current - piece.y;
        const pieceDistanceSq = pieceDx * pieceDx + pieceDy * pieceDy;
        if (
          !playerIsDead.current &&
          pieceDistanceSq < PLAYER_SIZE * PLAYER_SIZE
        ) {
          sessionPartsRef.current[piece.type] += 1;
          if (piece.type !== "chips") {
            racePerformanceRef.current.collectedTotal += 1;
            if (piece.type === "motor")
              racePerformanceRef.current.collectedMotor += 1;
            if (piece.type === "spray")
              racePerformanceRef.current.collectedSpray += 1;
            if (piece.type === "engrenagem")
              racePerformanceRef.current.collectedGears += 1;
          }
          playerCollected = true;
          return;
        }

        // Bots recolhem loot atraído pelo próprio ímã; isso não altera o saldo do player.
        if (
          magnetOwner &&
          magnetOwner !== "player" &&
          nearestSq < MAGNET_PICKUP_RADIUS_SQ
        ) {
          return;
        }
        if (piece.x > -100) remainingPieces.push(piece);
      });

      activePiecesRef.current = remainingPieces;
      if (playerCollected) {
        setSessionPartsHud({ ...sessionPartsRef.current });
        syncRaceObjectivesHud();
      }

      // ============================================================
      // PARALLAX DIRIGIDO PELA VELOCIDADE REAL
      // ============================================================
      // Usa a velocidade FINAL deste tick: analógico, Slow Slow, carta Nitro,
      // nitro do vácuo, stun e demais efeitos já foram aplicados acima.
      // Não há setState: apenas um Animated.Value extra por passo da física.
      if (started && !gameOver && !playerIsDead.current) {
        scenarioTravelRef.current +=
          Math.max(0, playerSpeed.current) * SCENARIO_TRAVEL_SCALE;

        // Publicação para Animated feita no syncOfflineVisuals, no máximo 1x/RAF.
      }
    };

    // Renderização separada da física: mesmo com até 3 subpassos num frame,
    // publicamos apenas UMA atualização dos carros, cenário e HUD por RAF.
    const syncOfflineVisuals = (timestamp: number) => {
      scenarioTravelAnim.setValue(scenarioTravelRef.current);
      // ============================================================
      // RENDER VISUAL
      // ============================================================
      // Posições dos corredores e câmera são sincronizadas a cada passo da física
      // SEM setState. Isso evita reconstruir o Mapa inteiro para mover 6 carros.
      const cameraX = cameraTransformRef.current.x;
      const cameraScale = cameraTransformRef.current.scale;

      if (
        !Number.isFinite(lastCameraVisualRef.current.x) ||
        Math.abs(cameraX - lastCameraVisualRef.current.x) > 0.01
      ) {
        cameraXAnim.setValue(cameraX);
        lastCameraVisualRef.current.x = cameraX;
      }
      if (
        !Number.isFinite(lastCameraVisualRef.current.scale) ||
        Math.abs(cameraScale - lastCameraVisualRef.current.scale) > 0.001
      ) {
        cameraScaleAnim.setValue(cameraScale);
        lastCameraVisualRef.current.scale = cameraScale;
      }

      const playerSkidX =
        playerStatus.current.oilSlipTimer > 0
          ? Math.sin(gameTime.current * 0.31) * 8
          : 0;
      if (Math.abs(playerSkidX - lastPlayerSkidXRef.current) > 0.05) {
        playerSkidXAnim.setValue(playerSkidX);
        lastPlayerSkidXRef.current = playerSkidX;
      }
      const playerAngle = angleRenderRef.current;
      if (
        !Number.isFinite(lastPlayerVisualRef.current.x) ||
        Math.abs(playerXRef.current - lastPlayerVisualRef.current.x) > 0.01
      ) {
        playerXAnim.setValue(playerXRef.current);
        lastPlayerVisualRef.current.x = playerXRef.current;
      }
      if (
        !Number.isFinite(lastPlayerVisualRef.current.y) ||
        Math.abs(y.current - lastPlayerVisualRef.current.y) > 0.05
      ) {
        playerYAnim.setValue(y.current);
        lastPlayerVisualRef.current.y = y.current;
      }
      if (
        !Number.isFinite(lastPlayerVisualRef.current.angle) ||
        Math.abs(playerAngle - lastPlayerVisualRef.current.angle) > 0.05
      ) {
        playerAngleAnim.setValue(playerAngle);
        lastPlayerVisualRef.current.angle = playerAngle;
      }

      botsRef.current.forEach((bot) => {
        const visual = botVisualsRef.current[bot.id];
        if (!visual) return;

        // X muda praticamente todo tick e continua em 60 FPS.
        if (Math.abs(bot.x - visual.lastX) > 0.01) {
          visual.x.setValue(bot.x);
          visual.lastX = bot.x;
        }

        // Em pista reta, Y e angulo ficam iguais na maior parte da corrida.
        // Só atravessam a ponte quando salto/efeito/explosao realmente os altera.
        if (Math.abs(bot.y - visual.lastY) > 0.05) {
          visual.y.setValue(bot.y);
          visual.lastY = bot.y;
        }

        const skidX =
          bot.status.oilSlipTimer > 0
            ? Math.sin(gameTime.current * 0.31 + Number(bot.id.slice(-1))) * 8
            : 0;
        if (Math.abs(skidX - visual.lastSkidX) > 0.05) {
          visual.skidX.setValue(skidX);
          visual.lastSkidX = skidX;
        }

        const botAngle = bot.angle || 0;
        if (Math.abs(botAngle - visual.lastAngle) > 0.05) {
          visual.angle.setValue(botAngle);
          visual.lastAngle = botAngle;
        }
      });

      // HUD completo: até ~6 snapshots/s REAIS, não por passo de física.
      if (lastHudSnapshotAt === 0 || timestamp - lastHudSnapshotAt >= 150) {
        lastHudSnapshotAt = timestamp;
        setRaceSnapshotTick((tick) => tick + 1);
      }

      // Projéteis/loot: até 15 snapshots/s reais, só quando existem.
      // Um último [] remove os objetos quando saem da arena.
      if (
        lastDynamicSnapshotAt === 0 ||
        timestamp - lastDynamicSnapshotAt >= 1000 / 15
      ) {
        lastDynamicSnapshotAt = timestamp;
        const counts = lastDynamicRenderCountRef.current;

        const piecesCount = activePiecesRef.current.length;
        if (piecesCount > 0 || counts.pieces > 0) {
          setPiecesToRender([...activePiecesRef.current]);
        }
        counts.pieces = piecesCount;

        const bulletsCount = activeBulletsRef.current.length;
        if (bulletsCount > 0 || counts.bullets > 0) {
          setBulletsToRender([...activeBulletsRef.current]);
        }
        counts.bullets = bulletsCount;

        const tntsCount = activeTNTRef.current.length;
        if (tntsCount > 0 || counts.tnts > 0) {
          setTntsToRender([...activeTNTRef.current]);
        }
        counts.tnts = tntsCount;

        const oilCount = activeOilRef.current.length;
        if (oilCount > 0 || counts.oil > 0) {
          setOilsToRender([...activeOilRef.current]);
        }
        counts.oil = oilCount;

        const bubblesCount = activeBubblesRef.current.length;
        if (bubblesCount > 0 || counts.bubbles > 0) {
          setBubblesToRender([...activeBubblesRef.current]);
        }
        counts.bubbles = bubblesCount;
      }
    };

    const loop = (timestamp: number) => {
      // No tutorial congelamos TUDO, inclusive o relógio.
      // A referência é reajustada para não acumular tempo durante a explicação.
      if (tutorialPausedRef.current) {
        previousFrameAt = timestamp;
        accumulator = 0;
        animationFrameId = requestAnimationFrame(loop);
        return;
      }

      if (previousFrameAt === 0) previousFrameAt = timestamp;
      const elapsedRealMs = Math.max(0, timestamp - previousFrameAt);
      previousFrameAt = timestamp;

      // Tempo real de corrida: não depende de 60 FPS, de setInterval ou da AWS.
      raceElapsedMsRef.current += elapsedRealMs;
      const remaining = Math.max(
        0,
        raceTimeRef.current - Math.floor(raceElapsedMsRef.current / 1000),
      );
      if (remaining !== timeRemainingRef.current) {
        timeRemainingRef.current = remaining;
        setTimeRemaining(remaining);
      }
      if (remaining <= 0) {
        setGameOver(true);
        return; // Não agenda outro RAF; o effect faz o cleanup.
      }

      // Física continua com passo fixo. Não processamos atraso ilimitado:
      // o app não entra numa espiral de 100+ ticks para recuperar um travamento.
      const frameDelta = Math.min(elapsedRealMs, 50);
      accumulator += frameDelta;
      let steps = 0;
      while (accumulator >= FIXED_STEP_MS && steps < 3) {
        stepGame();
        accumulator -= FIXED_STEP_MS;
        steps += 1;
      }

      // Uma publicação visual por RAF, limitada a 30 Hz. A física pode executar
      // vários subpassos sem reconstruir o mapa no meio desses subpassos.
      if (
        steps > 0 &&
        (lastVisualAt === 0 || timestamp - lastVisualAt >= VISUAL_STEP_MS)
      ) {
        lastVisualAt = timestamp;
        syncOfflineVisuals(timestamp);
      }
      animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationFrameId);
  }, [started, gameOver, SCREEN_WIDTH, SCREEN_HEIGHT]);

  /* ================= COOLDOWNS (tempo real, UI leve) ================= */
  useEffect(() => {
    if (!started || gameOver) return;

    // Os 16 estados não precisam provocar trabalho 10 vezes por segundo.
    // Mesmo em um celular com poucos FPS, descontamos o tempo de fato transcorrido.
    let lastCooldownAt = Date.now();
    const globalInterval = setInterval(() => {
      const now = Date.now();
      if (tutorialPausedRef.current) {
        lastCooldownAt = now;
        return;
      }
      const elapsedMs = Math.max(0, now - lastCooldownAt);
      lastCooldownAt = now;
      if (!elapsedMs) return;
      const tick = (value: number) =>
        value > 0 ? Math.max(0, value - elapsedMs) : value;

      setSwapCooldown(tick);
      setChainsCooldown(tick);
      setBulletCooldown(tick);
      setTntCooldown(tick);
      setOilSpitCooldown(tick);
      setEmpPulseCooldown(tick);
      setMagnetCooldown(tick);
      setTornadoCooldown(tick);
      setSlowCooldown(tick);
      setNitroCooldown(tick);
      setBubbleCooldown(tick);
      setShieldCooldown(tick);
      setQuickRepairCooldown(tick);
      setGhostCooldown(tick);
      setSecondChanceCooldown(tick);
      setArmorCooldown(tick);
    }, 250);

    return () => clearInterval(globalInterval);
  }, [started, gameOver]);

  /* ================= GERA NOME ALEATORIO DOS BOTS ================= */
  function getRandomName() {
    return BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
  }

  /* ================= GERA DECK DOS BOTS ================= */
  function getBotCardCooldown(effect: CardEffect) {
    // Cartas com duração/cooldown próprios usam o mesmo tempo para bot e player.
    if (effect === "magnet")
      return Math.round((CARD_MAP.magnet.cooldownMs * 60) / 1000);
    if (effect === "emp_pulse")
      return Math.round((CARD_MAP.emp_pulse.cooldownMs * 60) / 1000);
    if (CARD_CATEGORIES.DEFENSE_BUFF.includes(effect as any))
      return COOLDOWNS.DEFENSE;
    if (CARD_CATEGORIES.HEAVY_ATTACK.includes(effect as any))
      return COOLDOWNS.HEAVY;
    return COOLDOWNS.LIGHT;
  }

  function generateRandomDeck() {
    const attackEffects: CardEffect[] = ALL_CARDS.filter(
      (card) => card.category === "attack",
    ).map((card) => card.id as CardEffect);
    const forwardAttackEffects = attackEffects.filter(
      (effect) => getCardDefinition(effect)?.deployment !== "rear",
    );
    const defenseEffects: CardEffect[] = ALL_CARDS.filter(
      (card) => card.category === "defense",
    ).map((card) => card.id as CardEffect);

    const pickRandom = <T,>(items: T[]) =>
      items[Math.floor(Math.random() * items.length)];

    // Quatro cartas, como o player. Pelo menos um ataque sempre funciona para a frente,
    // evitando bots presos com TNT + defesa quando estão perseguindo o líder.
    const attackOne = pickRandom(forwardAttackEffects);
    const attackTwo = pickRandom(
      attackEffects.filter((effect) => effect !== attackOne),
    );
    const defenseOne = pickRandom(defenseEffects);
    const defenseTwo = pickRandom(
      defenseEffects.filter((effect) => effect !== defenseOne),
    );

    return [attackOne, attackTwo, defenseOne, defenseTwo].map((effect) => ({
      effect,
      currentCooldown: 60 * 3 + Math.floor(Math.random() * 120),
      baseCooldown: getBotCardCooldown(effect),
    }));
  }

  /* ================= GERENCIADOR DO USO DE CARTAS COM BOOST ================= */
  function handleUseCard(effect: string) {
    const cardDefinition = getCardDefinition(effect);
    if (!cardDefinition) return;
    const cost = cardDefinition.cost;

    if (boost < cost) return;
    if (effect === "swap" && swapCooldown > 0) return;
    if (effect === "chains" && chainsCooldown > 0) return;
    if (effect === "bullet" && bulletCooldown > 0) return;
    if (effect === "tnt" && tntCooldown > 0) return;
    if (effect === "oil_spit" && oilSpitCooldown > 0) return;
    if (effect === "emp_pulse" && empPulseCooldown > 0) return;
    if (effect === "magnet" && magnetCooldown > 0) return;
    if (effect === "tornado" && tornadoCooldown > 0) return;
    if (effect === "slow_slow" && slowCooldown > 0) return;
    if (effect === "nitro_power" && nitroCooldown > 0) return;
    if (effect === "bubble_lift" && bubbleCooldown > 0) return;
    if (effect === "shield" && shieldCooldown > 0) return;
    if (effect === "quick_repair" && quickRepairCooldown > 0) return;
    if (effect === "ghost" && ghostCooldown > 0) return;
    if (effect === "second_chance" && secondChanceCooldown > 0) return;
    if (effect === "armor" && armorCooldown > 0) return;

    // Interferência: não consome boost nem cooldown ao tentar ativar eletrônicos.
    if (
      playerStatus.current.empTimer > 0 &&
      (effect === "nitro_power" || effect === "shield")
    )
      return;
    if (effect === "quick_repair" && playerLivesRef.current >= INITIAL_LIVES)
      return;
    if (effect === "shield" && playerStatus.current.shieldCharges > 0) return;
    if (effect === "armor" && playerStatus.current.armorCharges > 0) return;
    if (effect === "ghost" && playerStatus.current.isGhost) return;
    if (effect === "second_chance" && playerStatus.current.secondChanceReady)
      return;
    if (effect === "magnet" && (activeEffectsTimers.current.magnet ?? 0) > 0)
      return;

    // Efeitos visuais globais ainda podem estar resolvendo uma carta anterior.
    // Não contamos a missão, não cobramos boost e não iniciamos cooldown se a carta não puder nascer.
    if (effect === "chains" && activeChains) return;
    if (effect === "bullet" && activeBulletEffect) return;
    if (effect === "tornado" && activeTornado) return;

    // Não gasta boost/cooldown se o jogador já estiver em primeiro
    // ou se outro Swap ainda estiver resolvendo.
    if (
      effect === "swap" &&
      (activeSwapRef.current || !hasOpponentAhead("player"))
    )
      return;

    // EMP exige um adversário à frente. Sem alvo, não cobra boost nem entra em cooldown.
    if (effect === "emp_pulse") {
      if (!triggerEmpPulse("player")) return;
      setBoost((prev) => prev - cost);
      setEmpPulseCooldown(EMP_PULSE_COOLDOWN);
      registerPlayerCardUse(effect);
      return;
    }

    // Bubble Lift só cobra o boost se realmente conseguir lançar em um alvo.
    if (effect === "bubble_lift") {
      const launched = triggerBubbleLift("player");
      if (!launched) return;

      setBoost((prev) => prev - cost);
      setBubbleCooldown(BUBBLE_COOLDOWN);
      registerPlayerCardUse(effect);
      return;
    }

    setBoost((prev) => prev - cost);
    registerPlayerCardUse(effect);

    if (effect === "swap") {
      if (triggerSwap("player")) setSwapCooldown(SWAP_COOLDOWN);
    }
    if (effect === "chains") {
      triggerChains("player");
      setChainsCooldown(CHAINS_COOLDOWN);
    }
    if (effect === "bullet") {
      triggerBullet("player");
      setBulletCooldown(BULLET_COOLDOWN);
    }
    if (effect === "tnt") {
      triggerTNT("player");
      setTntCooldown(TNT_COOLDOWN);
    }
    if (effect === "oil_spit") {
      triggerOilSpit("player");
      setOilSpitCooldown(OIL_SPIT_COOLDOWN);
    }
    if (effect === "magnet") {
      applyCardEffect("magnet", "player", "player");
      setMagnetCooldown(MAGNET_COOLDOWN);
    }
    if (effect === "tornado") {
      triggerTornado("player");
      setTornadoCooldown(TORNADO_COOLDOWN);
    }
    if (effect === "nitro_power") {
      triggerNitroPower("player");
      setNitroCooldown(NITRO_COOLDOWN);
    }
    if (effect === "shield") {
      applyCardEffect("shield", "player", "player");
      setShieldCooldown(SHIELD_COOLDOWN);
    }
    if (effect === "quick_repair") {
      applyCardEffect("quick_repair", "player", "player");
      setQuickRepairCooldown(QUICK_REPAIR_COOLDOWN);
    }
    if (effect === "ghost") {
      applyCardEffect("ghost", "player", "player");
      setGhostCooldown(GHOST_COOLDOWN);
    }
    if (effect === "second_chance") {
      applyCardEffect("second_chance", "player", "player");
      setSecondChanceCooldown(SECOND_CHANCE_COOLDOWN);
    }
    if (effect === "armor") {
      applyCardEffect("armor", "player", "player");
      setArmorCooldown(ARMOR_COOLDOWN);
    }
    if (effect === "slow_slow") {
      playCardSfx("slow_slow");

      botsRef.current.forEach((bot) => {
        if (!bot.isDead) {
          applyCardEffect("slow_slow", bot.id, "player");
        }
      });

      setSlowCooldown(SLOW_COOLDOWN);
    }
  }

  /* ================= DA O IMPULSO ================= */
  function handleAddImpulse() {
    if (gameOver || isNitroActive.current) return;
    playerSpeed.current = Math.min(
      playerSpeed.current + DYNAMIC_ACCELERATION_PER_TICK,
      DYNAMIC_MAX_SPEED,
    );
  }

  /* ================= HABILITA O SWAP ================= */
  function getRacerX(racerId: string) {
    if (racerId === "player") {
      return playerIsDead.current ? null : playerXRef.current;
    }

    const bot = botsRef.current.find((b) => b.id === racerId && !b.isDead);
    return bot?.x ?? null;
  }

  function hasOpponentAhead(callerId: string) {
    const callerX = getRacerX(callerId);
    if (callerX === null) return false;

    if (
      callerId !== "player" &&
      !playerIsDead.current &&
      playerXRef.current > callerX
    ) {
      return true;
    }

    return botsRef.current.some(
      (bot) => !bot.isDead && bot.id !== callerId && bot.x > callerX,
    );
  }

  function finishSwap() {
    activeSwapRef.current = null;
    setCurrentSwapTarget(null);
    setActiveSwap(null);

    swapScaleAnim.stopAnimation();
    swapScaleAnim.setValue(1);
  }

  function triggerSwap(callerId: string) {
    // O processBotsAI roda dentro do game loop e pode carregar closures antigas.
    // A ref garante que nunca existam dois Swaps simultâneos.
    if (activeSwapRef.current) return false;

    // A carta só começa se houver pelo menos um corredor à frente.
    if (!hasOpponentAhead(callerId)) return false;

    const nextSwap = { callerId };

    activeSwapRef.current = nextSwap;
    swapScaleAnim.setValue(1);
    setActiveSwap(nextSwap);

    return true;
  }

  /* ================= HABILITA A CHAINS ================= */
  function triggerChains(callerId: string) {
    if (activeChains) return;
    setActiveChains({ callerId });
  }

  /* ================= HABILITA O MISSIL GUIADO ================= */
  function triggerBullet(callerId: string) {
    if (activeBulletEffect) return;
    setActiveBulletEffect({ callerId });
  }

  /* ================= HABILITA A CAIXA 'TNT' ================= */
  function handleTNTPress() {
    if (tntCooldown > 0) return;
    triggerTNT("player");
    setTntCooldown(TNT_COOLDOWN);
  }

  /* ================= HABILITA O TORNADO ================= */
  function triggerTornado(callerId: string) {
    if (activeTornado) return;
    setActiveTornado({ callerId });
  }

  function triggerNitroPower(callerId: string) {
    const status =
      callerId === "player"
        ? playerStatus.current
        : botsRef.current.find((bot) => bot.id === callerId)?.status;
    if (!status || status.empTimer > 0) return;
    applyCardEffect("nitro_power", callerId, callerId);
    if (callerId === "player") setIsNitroPowerActive(true);
  }

  /* ================= IA DOS BOTS ================= */
  function isBotUnderThreat(bot: (typeof botsRef.current)[number]) {
    const guidedBulletComing = activeBulletsRef.current.some(
      (bullet) => bullet.targetId === bot.id,
    );
    const nearbyTNT = activeTNTRef.current.some(
      (tnt) =>
        tnt.callerId !== bot.id &&
        tnt.state === "counting" &&
        Math.abs(tnt.x - bot.x) < 220 &&
        Math.abs(tnt.y - bot.y) < 150,
    );
    const chained = activeChainsStateRef.current?.targetId === bot.id;

    return guidedBulletComing || nearbyTNT || chained;
  }

  function shouldBotUseDefenseCard(
    bot: (typeof botsRef.current)[number],
    effect: CardEffect,
  ) {
    if (
      bot.status.empTimer > 0 &&
      (effect === "nitro_power" || effect === "shield")
    )
      return false;
    const threatened = isBotUnderThreat(bot);
    const isReactiveDefense =
      effect === "shield" || effect === "armor" || effect === "ghost";

    if (
      threatened &&
      isReactiveDefense &&
      Math.random() > BOT_DEFENSE_REACTION_CHANCE
    ) {
      return false;
    }

    if (effect === "quick_repair") return bot.lives <= bot.maxLives - 2;
    if (effect === "second_chance")
      return !bot.status.secondChanceReady && bot.lives <= 2;
    if (effect === "shield")
      return bot.status.shieldCharges === 0 && (threatened || bot.lives <= 3);
    if (effect === "armor")
      return bot.status.armorCharges === 0 && (threatened || bot.lives <= 4);
    if (effect === "ghost")
      return !bot.status.isGhost && (threatened || bot.lives <= 2);
    if (effect === "nitro_power") return !threatened;
    if (effect === "magnet") {
      if ((bot.activeEffectsTimers.magnet ?? 0) > 0) return false;
      return activePiecesRef.current.some((piece) => {
        const dx = piece.x - bot.x;
        const dy = piece.y - bot.y;
        return dx * dx + dy * dy < MAGNET_RADIUS_SQ;
      });
    }

    return false;
  }

  function getBotLeaderTargetChance(
    bot: (typeof botsRef.current)[number],
    myRank: number,
    distanceToLeader: number,
  ) {
    const rankPressure =
      [
        0,
        0.92, // 2º colocado: quase sempre tenta derrubar o líder.
        0.82,
        0.7,
        0.58,
        0.48,
      ][myRank] ?? BOT_LEADER_TARGET_CHANCE;

    const difficultyModifier =
      bot.difficulty === "easy" ? -0.12 : bot.difficulty === "rival" ? 0.08 : 0;

    const distanceModifier =
      distanceToLeader <= BOT_CLOSE_LEADER_DISTANCE
        ? 0.06
        : distanceToLeader > 800
          ? -0.1
          : 0;

    return Math.max(
      BOT_PLAYER_TARGET_CHANCE,
      Math.min(0.96, rankPressure + difficultyModifier + distanceModifier),
    );
  }

  function chooseBotAttackTarget(
    bot: (typeof botsRef.current)[number],
    allRacers: { id: string; x: number; y: number; isPlayer: boolean }[],
    myRank: number,
  ) {
    const opponentsAhead = allRacers.slice(0, myRank);
    if (opponentsAhead.length === 0) return null;

    // O último elemento desta lista é o rival imediatamente à frente do bot.
    const nearestAhead = opponentsAhead[opponentsAhead.length - 1];
    const leader = allRacers[0];

    if (leader?.id === "player") {
      const distanceToLeader = Math.max(0, playerXRef.current - bot.x);
      if (
        Math.random() < getBotLeaderTargetChance(bot, myRank, distanceToLeader)
      ) {
        return "player";
      }
    }

    // Se o player estiver à frente, mas não liderando, ainda pode virar alvo ocasional.
    const playerAhead = opponentsAhead.find((racer) => racer.id === "player");
    if (playerAhead) {
      const difficultyModifier =
        bot.difficulty === "easy" ? -0.1 : bot.difficulty === "rival" ? 0.1 : 0;

      const chance = Math.max(
        0.15,
        Math.min(0.65, BOT_PLAYER_TARGET_CHANCE + difficultyModifier),
      );
      if (Math.random() < chance) return "player";
    }

    return nearestAhead.id;
  }

  function getBotAttackCardScore(
    effect: CardEffect,
    bot: (typeof botsRef.current)[number],
    allRacers: { id: string; x: number; y: number; isPlayer: boolean }[],
    myRank: number,
  ) {
    const opponentsAhead = allRacers.slice(0, myRank);
    const opponentsBehind = allRacers.slice(myRank + 1);

    if (effect === "tnt" || effect === "oil_spit") {
      const nearestBehind = opponentsBehind[0];
      if (!nearestBehind) return Number.NEGATIVE_INFINITY;

      const rearDistance = bot.x - nearestBehind.x;
      if (rearDistance > BOT_TNT_REAR_RANGE) return Number.NEGATIVE_INFINITY;

      // TNT é uma arma de retaguarda. Liderando, passa a ser uma ótima escolha.
      return effect === "tnt"
        ? myRank === 0
          ? 10
          : 3
        : myRank === 0
          ? 8
          : 3.5;
    }

    // As demais cartas ofensivas precisam de alguém à frente.
    if (opponentsAhead.length === 0) return Number.NEGATIVE_INFINITY;

    switch (effect) {
      case "tornado":
        return 6 + Math.min(3, opponentsAhead.length) * 1.5;
      case "bullet":
        return 8.5;
      case "emp_pulse":
        return 7.4;
      case "swap":
        return myRank >= 2 ? 8 : 6.5;
      case "chains":
        return 7.5;
      case "bubble_lift":
        return 7.2;
      case "slow_slow":
        return 6.5;
      case "blind":
        return 5.5;
      default:
        return 5;
    }
  }

  function launchBotBullet(
    bot: (typeof botsRef.current)[number],
    targetId: string,
  ) {
    const targetAlive =
      targetId === "player"
        ? !playerIsDead.current
        : Boolean(
            botsRef.current.find(
              (racer) => racer.id === targetId && !racer.isDead,
            ),
          );

    if (!targetAlive) return false;

    activeBulletsRef.current.push({
      id: `bot-bullet-${Date.now()}-${Math.random()}`,
      callerId: bot.id,
      targetId,
      x: bot.x + PLAYER_SIZE / 2,
      y: bot.y + PLAYER_SIZE / 2,
      angle: 0,
    });

    return true;
  }

  function launchBotTornado(
    bot: (typeof botsRef.current)[number],
    allRacers: { id: string; x: number; y: number; isPlayer: boolean }[],
  ) {
    const victims = allRacers
      .filter((racer) => racer.id !== bot.id && racer.x > bot.x)
      .map((racer) => ({ id: racer.id, x: racer.x, y: racer.y }));

    if (victims.length === 0) return false;

    setTornadosToRender((prev) => [
      ...prev,
      {
        id: `bot-tornado-${Date.now()}-${Math.random()}`,
        callerId: bot.id,
        callerX: bot.x,
        callerY: bot.y,
        victims,
      },
    ]);

    return true;
  }

  function processBotsAI() {
    const allRacers = [
      ...(!playerIsDead.current
        ? [
            {
              id: "player",
              x: playerXRef.current,
              y: y.current,
              isPlayer: true,
            },
          ]
        : []),
      ...botsRef.current
        .filter((bot) => !bot.isDead)
        .map((bot) => ({ id: bot.id, x: bot.x, y: bot.y, isPlayer: false })),
    ].sort((a, b) => b.x - a.x);

    botsRef.current.forEach((bot) => {
      if (bot.isDead) return;
      if (bot.thinkTimer > 0) {
        bot.thinkTimer--;
        return;
      }

      const availableCards = bot.deck.filter(
        (card) => card.currentCooldown <= 0,
      );
      if (availableCards.length === 0) return;

      const myRank = allRacers.findIndex((racer) => racer.id === bot.id);
      if (myRank < 0) return;

      const underThreat = isBotUnderThreat(bot);

      // Nitro deixa de roubar a vez de um ataque. Defesas realmente urgentes continuam prioritárias.
      const urgentDefense = availableCards.find(
        (card) =>
          card.effect !== "nitro_power" &&
          CARD_CATEGORIES.DEFENSE_BUFF.includes(card.effect as any) &&
          shouldBotUseDefenseCard(bot, card.effect as CardEffect),
      );

      const attackCandidates = availableCards
        .filter(
          (card) => !CARD_CATEGORIES.DEFENSE_BUFF.includes(card.effect as any),
        )
        .map((card) => ({
          card,
          score:
            getBotAttackCardScore(
              card.effect as CardEffect,
              bot,
              allRacers,
              myRank,
            ) +
            Math.random() * 1.5,
        }))
        .filter((candidate) => Number.isFinite(candidate.score))
        .sort((a, b) => b.score - a.score);

      const nitroCard = availableCards.find(
        (card) =>
          card.effect === "nitro_power" &&
          shouldBotUseDefenseCard(bot, "nitro_power"),
      );

      // Se a situação defensiva não é crítica, atacar vem antes de simplesmente buffar velocidade.
      const chosenCard =
        urgentDefense ?? attackCandidates[0]?.card ?? nitroCard;

      if (!chosenCard) {
        bot.thinkTimer = 6;
        return;
      }

      const isDefense = CARD_CATEGORIES.DEFENSE_BUFF.includes(
        chosenCard.effect as any,
      );
      const target = isDefense
        ? bot.id
        : chooseBotAttackTarget(bot, allRacers, myRank);

      let executed = false;

      if (isDefense) {
        applyCardEffect(chosenCard.effect as CardEffect, bot.id, bot.id);
        executed = true;
      } else if (chosenCard.effect === "tnt") {
        // TNT só chega aqui quando há um rival suficientemente perto atrás.
        triggerTNT(bot.id);
        executed = true;
      } else if (chosenCard.effect === "oil_spit") {
        executed = triggerOilSpit(bot.id);
      } else if (!target) {
        executed = false;
      } else if (chosenCard.effect === "swap") {
        // Mantém a animação especial do Swap. O efeito já escolhe um rival à frente.
        executed = triggerSwap(bot.id);
      } else if (chosenCard.effect === "bullet") {
        // Bots lançam diretamente para o alvo decidido pela IA, permitindo vários mísseis simultâneos.
        executed = launchBotBullet(bot, target);
      } else if (chosenCard.effect === "tornado") {
        // Tornado é naturalmente uma arma contra o pelotão à frente.
        executed = launchBotTornado(bot, allRacers);
      } else if (chosenCard.effect === "bubble_lift") {
        executed = triggerBubbleLift(bot.id, target);
      } else if (chosenCard.effect === "emp_pulse") {
        executed = triggerEmpPulse(bot.id, target);
      } else if (chosenCard.effect === "chains") {
        // Uma corrente física por vez para não sobrescrever o estado existente.
        if (!activeChainsStateRef.current) {
          applyCardEffect("chains", target, bot.id);
          executed = true;
        }
      } else {
        applyCardEffect(chosenCard.effect as CardEffect, target, bot.id);
        executed = true;
      }

      // A carta só entra em cooldown se algo realmente aconteceu.
      if (!executed) {
        bot.thinkTimer = 4;
        return;
      }

      chosenCard.currentCooldown = chosenCard.baseCooldown;

      const thinkBase =
        bot.difficulty === "easy" ? 12 : bot.difficulty === "rival" ? 5 : 8;

      const thinkVariance =
        bot.difficulty === "easy" ? 18 : bot.difficulty === "rival" ? 9 : 13;

      // Ameaçado reage um pouco mais rápido; fora disso cada dificuldade mantém seu ritmo.
      bot.thinkTimer = Math.max(
        4,
        thinkBase +
          Math.floor(Math.random() * thinkVariance) -
          (underThreat ? 2 : 0),
      );
    });
  }

  /* ================= APLICA EFEITO DAS CARTAS (VAI SER REMOVIDO) ================= */
  function applyCardEffect(
    effect: CardEffect,
    targetId: string,
    sourceId: string,
  ) {
    const DURATION = 60 * 4;
    const CHAINS_DURATION = 60 * 5;

    if (effect === "magnet") {
      if (targetId === "player") {
        activeEffectsTimers.current.magnet = MAGNET_DURATION_FRAMES;
        playCardSfx("magnet");
      } else {
        const bot = botsRef.current.find(
          (racer) => racer.id === targetId && !racer.isDead,
        );
        if (bot) bot.activeEffectsTimers.magnet = MAGNET_DURATION_FRAMES;
      }
      return;
    }

    const targetStatus =
      targetId === "player"
        ? playerStatus.current
        : botsRef.current.find((b) => b.id === targetId)?.status;
    // Proteção de última linha: qualquer chamador respeita o bloqueio eletrônico.
    if (
      targetStatus?.empTimer &&
      (effect === "nitro_power" || effect === "shield")
    )
      return;
    const isHostileEffect =
      sourceId !== targetId &&
      !CARD_CATEGORIES.DEFENSE_BUFF.includes(effect as any);
    if (isHostileEffect && targetStatus?.isGhost) {
      registerSuccessfulDefense(targetId, sourceId);
      return;
    }

    if (isHostileEffect) {
      registerSuccessfulAttack(sourceId, targetId);
    }

    if (effect === "swap") {
      const sourceBot = botsRef.current.find((b) => b.id === sourceId);
      if (sourceId === "player") {
        const targetBot = botsRef.current.find((b) => b.id === targetId);
        if (targetBot) {
          const tempY = y.current;
          const tempX = playerXRef.current;

          y.current = targetBot.y;
          playerXRef.current = targetBot.x;

          targetBot.y = tempY;
          targetBot.x = tempX;
        }
      } else if (sourceBot) {
        if (targetId === "player") {
          const tempY = y.current;
          const tempX = playerXRef.current;
          y.current = sourceBot.y;
          playerXRef.current = sourceBot.x;
          sourceBot.y = tempY;
          sourceBot.x = tempX;
        } else {
          const targetBot = botsRef.current.find((b) => b.id === targetId);
          if (targetBot) {
            const tempY = targetBot.y;
            const tempX = targetBot.x;
            targetBot.y = sourceBot.y;
            sourceBot.y = tempY;
            targetBot.x = sourceBot.x;
            sourceBot.x = tempX;
          }
        }
      }
      return;
    }

    if (effect === "chains") {
      const newState = {
        callerId: sourceId,
        targetId: targetId,
        duration: CHAINS_DURATION,
      };

      setActiveChainsState(newState); // Atualiza a tela
      activeChainsStateRef.current = newState; // Atualiza a física do loop
      return;
    }

    if (effect === "quick_repair") {
      if (targetId === "player") {
        const previousLives = playerLivesRef.current;
        playerLivesRef.current = Math.min(
          INITIAL_LIVES,
          playerLivesRef.current + 2,
        );
        const repairedLives = playerLivesRef.current - previousLives;
        setPlayerLives(playerLivesRef.current);
        if (repairedLives > 0)
          triggerDefenseVisual("player", "repair", repairedLives);
      } else {
        const targetBot = botsRef.current.find((b) => b.id === targetId);
        if (targetBot) {
          const previousLives = targetBot.lives;
          targetBot.lives = Math.min(targetBot.maxLives, targetBot.lives + 2);
          const repairedLives = targetBot.lives - previousLives;
          if (repairedLives > 0)
            triggerDefenseVisual(targetBot.id, "repair", repairedLives);
        }
      }
      return;
    }

    if (effect === "shield") {
      if (targetId === "player") {
        playerStatus.current.shieldCharges = 1;
        syncPlayerProtectionHud();
      } else {
        const targetBot = botsRef.current.find((b) => b.id === targetId);
        if (targetBot) targetBot.status.shieldCharges = 1;
      }
      triggerDefenseVisual(targetId, "shield_activate");
      return;
    }

    if (effect === "armor") {
      if (targetId === "player") {
        playerStatus.current.armorCharges = 2;
        syncPlayerProtectionHud();
      } else {
        const targetBot = botsRef.current.find((b) => b.id === targetId);
        if (targetBot) targetBot.status.armorCharges = 2;
      }
      triggerDefenseVisual(targetId, "armor_activate");
      return;
    }

    if (effect === "second_chance") {
      if (targetId === "player") {
        playerStatus.current.secondChanceReady = true;
        syncPlayerProtectionHud();
      } else {
        const targetBot = botsRef.current.find((b) => b.id === targetId);
        if (targetBot) targetBot.status.secondChanceReady = true;
      }
      triggerDefenseVisual(targetId, "second_chance_arm");
      return;
    }

    if (targetId === "player") {
      activeEffectsTimers.current[effect] =
        effect === "ghost" ? 60 * 3 : DURATION;
      switch (effect) {
        case "blind":
          playerStatus.current.isBlind = true;
          setIsBlindActive(true);
          break;
        case "score_boost":
          playerStatus.current.scoreMultiplier = 2;
          break;
        case "slow_slow":
          playerStatus.current.isSlowed = true;
          setIsSlowActive(true);
          if (sourceId !== "player") {
            playCardSfx("slow_slow");
          }
          break;
        case "bubble_lift":
          playerStatus.current.isLevitating = true;
          playerStatus.current.bubbleLiftStartY = y.current;
          activeEffectsTimers.current.bubble_lift = BUBBLE_DURATION;

          velocity.current = 0;
          isGrounded.current = false;
          break;
        case "ghost":
          playerStatus.current.isGhost = true;
          syncPlayerProtectionHud();
          triggerDefenseVisual("player", "ghost_activate");
          break;
      }
    } else {
      const targetBot = botsRef.current.find((b) => b.id === targetId);
      if (targetBot) {
        targetBot.activeEffectsTimers[effect] = DURATION;
        if (effect === "blind") {
          targetBot.status.isBlind = true;
          targetBot.activeEffectsTimers.blind = DURATION;
        }
        if (effect === "slow_slow") {
          targetBot.status.isSlowed = true;
          targetBot.activeEffectsTimers.slow_slow = DURATION;
        }
        if (effect === "bubble_lift") {
          targetBot.status.isLevitating = true;
          targetBot.status.bubbleLiftStartY = targetBot.y;

          targetBot.activeEffectsTimers.bubble_lift = BUBBLE_DURATION;

          targetBot.velocity = 0;
        }
        if (effect === "ghost") {
          targetBot.status.isGhost = true;
          targetBot.activeEffectsTimers.ghost = 60 * 3;
          triggerDefenseVisual(targetBot.id, "ghost_activate");
        }
      }
    }
  }

  /* ================= DANO, PROTEÇÃO E SEGUNDA CHANCE ================= */
  function applyDamage(racerId: string, sourceId?: string) {
    if (racerId === "player") {
      const status = playerStatus.current;
      if (status.invincibleTimer > 0 || playerIsDead.current) return false;

      if (status.isGhost) {
        registerSuccessfulDefense("player", sourceId);
        triggerDefenseVisual("player", "ghost_evade");
        return false;
      }

      // Escudo bloqueia completamente o ataque e também o empurrão.
      if (status.shieldCharges > 0) {
        registerSuccessfulDefense("player", sourceId);
        status.shieldCharges -= 1;
        status.invincibleTimer = 20;
        syncPlayerProtectionHud();
        triggerDefenseVisual("player", "shield_break");
        return false;
      }

      // Blindagem segura o coração, mas o impacto físico continua acontecendo.
      if (status.armorCharges > 0) {
        registerSuccessfulDefense("player", sourceId);
        status.armorCharges -= 1;
        status.invincibleTimer =
          90 + defenseGraceFrames(carStats.engrenagem.defenseLevel);
        syncPlayerProtectionHud();
        triggerDefenseVisual("player", "armor_hit");
        emitOfflineImpact("player", "armor");
        return true;
      }

      playerLivesRef.current -= 1;
      emitOfflineImpact("player", "damage");
      racePerformanceRef.current.livesLost += 1;
      status.invincibleTimer =
        90 + defenseGraceFrames(carStats.engrenagem.defenseLevel);

      spawnPieces(playerXRef.current, y.current, 3);
      const types: PartType[] = ["motor", "spray", "engrenagem"];
      for (let i = 0; i < 3; i++) {
        const t = types[Math.floor(Math.random() * types.length)];
        sessionPartsRef.current[t] = Math.max(
          0,
          sessionPartsRef.current[t] - 1,
        );
      }
      setSessionPartsHud({ ...sessionPartsRef.current });

      if (playerLivesRef.current <= 0 && status.secondChanceReady) {
        status.secondChanceReady = false;
        playerLivesRef.current = 1;
        status.invincibleTimer = 120;
        syncPlayerProtectionHud();
        triggerDefenseVisual("player", "second_chance_revive");
      }

      setPlayerLives(playerLivesRef.current);
      syncRaceObjectivesHud();

      if (playerLivesRef.current <= 0) {
        playerIsDead.current = true;
        playerSpeed.current = 0;
        setTimeout(() => setGameOver(true), 1000);
      }
      return true;
    }

    const bot = botsRef.current.find((b) => b.id === racerId);
    if (!bot) return false;

    const status = bot.status;
    if (status.invincibleTimer > 0 || bot.isDead) return false;

    if (status.isGhost) {
      triggerDefenseVisual(bot.id, "ghost_evade");
      return false;
    }

    if (status.shieldCharges > 0) {
      status.shieldCharges -= 1;
      status.invincibleTimer = 20;
      triggerDefenseVisual(bot.id, "shield_break");
      return false;
    }

    if (status.armorCharges > 0) {
      status.armorCharges -= 1;
      status.invincibleTimer = 90 + defenseGraceFrames(bot.stats.defenseLevel);
      triggerDefenseVisual(bot.id, "armor_hit");
      emitOfflineImpact(bot.id, "armor");
      return true;
    }

    bot.lives -= 1;
    emitOfflineImpact(bot.id, "damage");
    status.invincibleTimer = 90 + defenseGraceFrames(bot.stats.defenseLevel);
    spawnPieces(bot.x, bot.y, 2, true);

    if (bot.lives <= 0 && status.secondChanceReady) {
      status.secondChanceReady = false;
      bot.lives = 1;
      status.invincibleTimer = 120;
      triggerDefenseVisual(bot.id, "second_chance_revive");
    }

    if (bot.lives <= 0) {
      bot.isDead = true;
      bot.speed = 0;
      spawnPieces(bot.x, bot.y, 10, true, true);

      if (sourceId === "player") {
        racePerformanceRef.current.opponentsEliminated += 1;
        syncRaceObjectivesHud();
      }
    }

    return true;
  }

  // /* ================= APLICA EFEITO DO SWAP (VAI SER REMOVIDO) ================= */
  // function handleSwapPress() {
  //   if (swapCooldown > 0) return;
  //   triggerSwap('player');
  //   setSwapCooldown(SWAP_COOLDOWN);
  // }

  // /* ================= APLICA EFEITO DO CHAINS (VAI SER REMOVIDO) ================= */
  // function handleChainsPress() {
  //   if (chainsCooldown > 0) return;
  //   triggerChains('player');
  //   setChainsCooldown(CHAINS_COOLDOWN);
  // }

  // /* ================= APLICA EFEITO DO MISSIL GUIADO (VAI SER REMOVIDO) ================= */
  // function handleBulletPress() {
  //   if (bulletCooldown > 0) return;
  //   triggerBullet('player');
  //   setBulletCooldown(BULLET_COOLDOWN);
  // }

  // /* ================= APLICA EFEITO DO TORNADO (VAI SER REMOVIDO) ================= */
  // function handleTornadoPress() {
  //   if (tornadoCooldown > 0) return;
  //   triggerTornado('player');
  //   setTornadoCooldown(TORNADO_COOLDOWN);
  // }

  // /* ================= APLICA EFEITO DO NITRO (VAI SER REMOVIDO) ================= */
  // function handleNitroPowerPress() {
  //   if (nitroCooldown > 0) return;
  //   triggerNitroPower('player');
  //   setNitroCooldown(NITRO_COOLDOWN);
  // }

  // /* ================= APLICA EFEITO DO SLOW SLOW (VAI SER REMOVIDO) ================= */
  // function handleSlowPress() {
  //   if (slowCooldown > 0) return;
  //   botsRef.current.forEach(bot => {
  //     applyCardEffect('slow_slow', bot.id, 'player');
  //   });

  //   setSlowCooldown(SLOW_COOLDOWN);
  // }

  /** Pulso individual no rival à frente. Não há explosão, dano ou hitbox em área.
   * Ghost evade, Shield já ativo absorve a descarga; Armor e Second Chance não
   * são removidos. Novo Shield/Nitro Power ficam bloqueados por dois segundos.
   */
  function triggerEmpPulse(
    callerId: string,
    preferredTargetId?: string,
  ): boolean {
    const callerX = getRacerX(callerId);
    if (callerX === null) return false;

    const isEligible = (id: string) => {
      const x = getRacerX(id);
      return id !== callerId && x !== null && x > callerX;
    };

    const targetId =
      preferredTargetId && isEligible(preferredTargetId)
        ? preferredTargetId
        : !preferredTargetId
          ? [
              ...(!playerIsDead.current ? ["player"] : []),
              ...botsRef.current
                .filter((bot) => !bot.isDead)
                .map((bot) => bot.id),
            ]
              .filter(isEligible)
              .sort(
                (a, b) =>
                  (getRacerX(a) ?? Infinity) - (getRacerX(b) ?? Infinity),
              )[0]
          : undefined;

    if (!targetId) return false;
    const bot =
      targetId === "player"
        ? null
        : botsRef.current.find((b) => b.id === targetId);
    const status = targetId === "player" ? playerStatus.current : bot?.status;
    if (!status) return false;

    // A carta foi disparada: mesmo quando defendida, cooldown e boost são cobrados.
    playCardSfx("emp_pulse");
    if (status.isGhost) {
      registerSuccessfulDefense(targetId, callerId);
      triggerDefenseVisual(targetId, "ghost_evade");
      return true;
    }
    if (status.shieldCharges > 0) {
      status.shieldCharges -= 1;
      registerSuccessfulDefense(targetId, callerId);
      triggerDefenseVisual(targetId, "shield_break");
      if (targetId === "player") syncPlayerProtectionHud();
      return true;
    }

    // Reaplicar durante o efeito não prolonga a duração indefinidamente.
    if (status.empTimer > 0) return true;
    status.empTimer = EMP_DURATION_FRAMES;

    if (targetId === "player") {
      // Nitro de vácuo/largada: cancelar somente se estava ativo.
      if (isNitroActive.current) {
        isNitroActive.current = false;
        nitroTimer.current = 0;
        nitroCharge.current = 0;
        setNitroReady(false);
        setNitroPercent(0);
      }
      // Nitro Power: remover o multiplicador imediatamente, sem apagar outros efeitos.
      activeEffectsTimers.current.nitro_power = 0;
      setIsNitroPowerActive(false);
      const normalLimit =
        DYNAMIC_MAX_SPEED *
        (playerStatus.current.isSlowed ? SLOW_SPEED_MULTIPLIER : 1);
      playerSpeed.current = Math.min(playerSpeed.current, normalLimit);
    } else if (bot) {
      bot.activeEffectsTimers.nitro_power = 0;
      bot.targetSpeed = Math.min(bot.targetSpeed, bot.stats.maxSpeed);
      bot.speed = Math.min(bot.speed, bot.stats.maxSpeed);
    }
    registerSuccessfulAttack(callerId, targetId);
    return true;
  }

  /** Resposta única ao contato: Ghost atravessa; Shield/Armor absorvem;
   * sem defesa a derrapagem reduz tração/velocidade sem remover corações.
   * A poça só é consumida em contato efetivo com um alvo válido.
   */
  function applyOilSpitHit(racerId: string, sourceId: string): boolean {
    const bot =
      racerId === "player"
        ? null
        : botsRef.current.find((b) => b.id === racerId);
    if (racerId !== "player" && (!bot || bot.isDead)) return false;
    const status = racerId === "player" ? playerStatus.current : bot!.status;
    if (status.isGhost || status.invincibleTimer > 0) return false;
    if (status.oilSlipTimer > 0) return true; // sem stacking/refresh infinito
    if (status.shieldCharges > 0) {
      status.shieldCharges -= 1;
      status.invincibleTimer = 20;
      registerSuccessfulDefense(racerId, sourceId);
      triggerDefenseVisual(racerId, "shield_break");
      if (racerId === "player") syncPlayerProtectionHud();
      return true;
    }
    if (status.armorCharges > 0) {
      status.armorCharges -= 1;
      status.invincibleTimer = 20;
      registerSuccessfulDefense(racerId, sourceId);
      triggerDefenseVisual(racerId, "armor_hit");
      if (racerId === "player") syncPlayerProtectionHud();
      return true;
    }
    status.oilSlipTimer = OIL_SLIP_FRAMES;
    registerSuccessfulAttack(sourceId, racerId);
    return true;
  }

  function triggerOilSpit(callerId: string): boolean {
    const callerBot =
      callerId === "player"
        ? null
        : botsRef.current.find((bot) => bot.id === callerId);
    if (callerId !== "player" && (!callerBot || callerBot.isDead)) return false;
    if (callerId === "player" && playerIsDead.current) return false;
    const callerX = callerId === "player" ? playerXRef.current : callerBot!.x;
    const oil: OilPuddle = {
      id: ++oilSequenceRef.current,
      callerId,
      x: callerX - 45,
      remainingFrames: OIL_PUDDLE_FRAMES,
      armFrames: OIL_ARM_FRAMES,
    };
    // Limite fixo de poças ativas, mesmo com vários bots usando a carta.
    activeOilRef.current.push(oil);
    if (activeOilRef.current.length > OIL_MAX_PUDDLES)
      activeOilRef.current.shift();
    return true;
  }

  /* ================= APLICA O EFEITO DA CAIXA 'TNT' (VAI SER REMOVIDO) ================= */
  function triggerTNT(callerId: string) {
    const callerX =
      callerId === "player"
        ? playerXRef.current
        : botsRef.current.find((b) => b.id === callerId)?.x || 0;
    const callerY =
      callerId === "player"
        ? y.current
        : botsRef.current.find((b) => b.id === callerId)?.y || 0;

    activeTNTRef.current.push({
      id: Math.random().toString(),
      callerId,
      x: callerX - 60,
      y: callerY,
      timer: 60 * 10,
      state: "counting",
    });
  }

  /* ================= APLICA O EFEITO DA BUBBLE LIFT (VAI SER REMOVIDO) ================= */
  function triggerBubbleLift(
    callerId: string,
    preferredTargetId?: string,
  ): boolean {
    const callerBot =
      callerId === "player"
        ? null
        : botsRef.current.find((b) => b.id === callerId);

    if (callerId !== "player" && (!callerBot || callerBot.isDead)) {
      return false;
    }

    const callerX = callerId === "player" ? playerXRef.current : callerBot!.x;

    const callerY = callerId === "player" ? y.current : callerBot!.y;

    const racers = [
      {
        id: "player",
        x: playerXRef.current,
        isDead: playerIsDead.current,
        isLevitating: playerStatus.current.isLevitating,
      },

      ...botsRef.current.map((bot) => ({
        id: bot.id,
        x: bot.x,
        isDead: bot.isDead,
        isLevitating: bot.status.isLevitating,
      })),
    ];

    const targetsAhead = racers
      .filter(
        (racer) =>
          racer.id !== callerId &&
          !racer.isDead &&
          !racer.isLevitating &&
          racer.x > callerX + 20,
      )
      .sort((a, b) => a.x - b.x);

    const preferredTarget = preferredTargetId
      ? targetsAhead.find((racer) => racer.id === preferredTargetId)
      : undefined;

    const target = preferredTarget ?? targetsAhead[0];

    if (!target) {
      return false;
    }

    activeBubblesRef.current.push({
      id: `bubble-${Date.now()}-${Math.random()}`,
      callerId,
      targetId: target.id,
      x: callerX + PLAYER_SIZE,
      y: callerY + PLAYER_SIZE / 2,
      angle: 0,
      life: 60 * 4,
    });

    return true;
  }

  /* ================= RECEBE O IMPACTO DO TORNADO ================= */
  function handleTornadoHit(victimId: string, sourceId?: string) {
    const JUMP_PENALTY = JUMP_FORCE * 1.5;
    const hit = applyDamage(victimId, sourceId);

    // Respeita morte e o período de invencibilidade após outro impacto.
    if (!hit) return;

    if (sourceId) {
      registerSuccessfulAttack(sourceId, victimId);
    }

    if (victimId === "player") {
      playerSpeed.current = 0;
      velocity.current = JUMP_PENALTY;
      isGrounded.current = false;
      playerStatus.current.isStunned = true;
    } else {
      const targetBot = botsRef.current.find((b) => b.id === victimId);
      if (targetBot) {
        targetBot.speed = 0;
        targetBot.velocity = JUMP_PENALTY;
        targetBot.status.isStunned = true;
      }
    }
  }

  /* ================= ESPALHA PEÇAS NO CAMPO ================= */
  function spawnPieces(
    originX: number,
    originY: number,
    amount: number,
    canDropChips = false,
    guaranteedChip = false,
  ) {
    const resources: PartType[] = ["motor", "spray", "engrenagem"];
    for (let i = 0; i < amount; i++) {
      const isChip =
        canDropChips &&
        ((guaranteedChip && i === 0) || Math.random() < CHIP_DROP_CHANCE);
      const type: PartType = isChip
        ? "chips"
        : resources[Math.floor(Math.random() * resources.length)];
      activePiecesRef.current.push({
        id: Math.random().toString(36).substring(2, 9),
        x: originX + Math.random() * 60 - 30,
        y: originY,
        type,
        velY: -5 - Math.random() * 5,
      });
    }
    // Não manter drop antigo fora de cena consumindo o loop de 60 Hz.
    if (activePiecesRef.current.length > MAX_DROPPED_ITEMS) {
      activePiecesRef.current.splice(
        0,
        activePiecesRef.current.length - MAX_DROPPED_ITEMS,
      );
    }
  }

  const sleep = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  const focusOn = (targetX: number, zoom: boolean = true) => {
    const toScale = zoom ? 2 : 1;
    const targetCenter = targetX + PLAYER_SIZE / 2;

    const offset = zoom ? (SCREEN_WIDTH / 2 - targetCenter) * toScale : 0;
    cameraTransformRef.current = { x: offset, scale: toScale };
    cameraXAnim.setValue(offset);
    cameraScaleAnim.setValue(toScale);
  };

  /* ================= SEQUENCIA DE PREPARAÇÃO DA CORRIDA ================= */
  const startRaceSequence = async () => {
    if (isCountingRef.current) return;
    isCountingRef.current = true;
    miniGameClicksRef.current = 0;
    if (tutorialModeRef.current) {
      setTutorialPerfectStartHits(0);
    }

    setCountdownStep("PREPARANDO");
    await sleep(1500);

    const triggerMiniGame = (slotIndex: number) => {
      const maxTop = SCREEN_HEIGHT - 120;
      const maxLeft = SCREEN_WIDTH - 120;

      if (tutorialModeRef.current) {
        // Na primeira corrida, os três raios continuam usando o minigame REAL,
        // mas aparecem em posições previsíveis e longe do HUD inferior.
        const tutorialPositions = [
          { left: SCREEN_WIDTH * 0.2, top: SCREEN_HEIGHT * 0.2 },
          { left: SCREEN_WIDTH * 0.48, top: SCREEN_HEIGHT * 0.28 },
          { left: SCREEN_WIDTH * 0.76, top: SCREEN_HEIGHT * 0.2 },
        ];

        const position = tutorialPositions[Math.min(slotIndex, 2)];

        setMiniGamePos({
          top: Math.max(44, Math.min(maxTop, position.top)),
          left: Math.max(44, Math.min(maxLeft, position.left)),
        });
      } else {
        setMiniGamePos({
          top: Math.max(50, Math.floor(Math.random() * maxTop)),
          left: Math.max(50, Math.floor(Math.random() * maxLeft)),
        });
      }

      setMiniGameVisible(true);
      setTimeout(() => setMiniGameVisible(false), 800);
    };

    if (botsRef.current[0]) {
      playBeep();
      setIsCameraLocked(true);
      setCountdownStep(3);
      setFocusedDriver(null);
      setFocusedDriver(0);
      focusOn(botsRef.current[0].x);
      triggerMiniGame(0);
    }
    await sleep(1000);

    if (botsRef.current[1]) {
      playBeep();
      setIsCameraLocked(true);
      setCountdownStep(2);
      setFocusedDriver(null);
      setFocusedDriver(1);
      focusOn(botsRef.current[1].x);
      triggerMiniGame(1);
    }
    await sleep(1000);

    if (botsRef.current[2]) {
      playBeep();
      setIsCameraLocked(true);
      setCountdownStep(1);
      setFocusedDriver(null);
      setFocusedDriver(2);
      focusOn(botsRef.current[2].x);
      triggerMiniGame(2);
    }
    await sleep(1000);

    setFocusedDriver(null);
    setCountdownStep("JÁ!");

    playMusic(MAP_MUSIC, {
      volume: 0.5,
      loop: true,
      restart: true,
    });

    setIsCameraLocked(false);
    setStarted(true);

    isCountingRef.current = false;

    const earnedPerfectStart = miniGameClicksRef.current >= 3;

    if (earnedPerfectStart) {
      isNitroActive.current = true;
      nitroTimer.current = NITRO_DURATION;
    }

    if (
      tutorialModeRef.current &&
      tutorialStepRef.current === "perfect_start" &&
      !earnedPerfectStart
    ) {
      // Sem Nitro de largada, já podemos ensinar o acelerador.
      // Se houve largada perfeita, a mudança acontece no instante exato
      // em que o nitro inicial termina dentro do game loop.
      moveTutorialTo("perfect_start", "accelerate");
    }

    await sleep(800);
    setCountdownStep(null);
  };

  const handleTutorialContinue = () => {
    if (!tutorialModeRef.current || tutorialDoneRef.current) return;

    const currentStep = tutorialStepRef.current;

    // Na primeira dica, CONTINUAR é literalmente o gatilho da largada.
    if (currentStep === "perfect_start" && !started && !isCountingRef.current) {
      setTutorialVisible(false);
      setTutorialPause(false);
      startRaceSequence();
      return;
    }

    // A última dica encerra o onboarding. A corrida segue livre dali em diante.
    if (currentStep === "finish") {
      finishTutorial();
      return;
    }

    setTutorialVisible(false);
    setTutorialPause(false);
  };

  const handleSkipTutorial = () => {
    const shouldStartRace = !started && !isCountingRef.current;

    finishTutorial();

    // Se PULAR for usado antes da contagem, não deixamos a corrida parada.
    if (shouldStartRace) {
      startRaceSequence();
    }
  };

  /* ================= TRANSIÇÃO DE TELA APÓS TERMINO DA CORRIDA ================= */
  const handleFinishTransitionComplete = useCallback(() => {
    router.replace("/RaceResultScreen" as any);
  }, [router]);

  /* ================= NITRO COMEÇO DA CORRIDA ================= */
  const handleMiniGamePress = () => {
    if (!miniGameVisible) return;

    miniGameClicksRef.current += 1;

    if (
      tutorialModeRef.current &&
      tutorialStepRef.current === "perfect_start"
    ) {
      setTutorialPerfectStartHits(Math.min(miniGameClicksRef.current, 3));
    }

    setMiniGameVisible(false);
  };

  function handleJump() {
    if (gameOver) return;

    if (playerStatus.current.controlsInverted) {
      isCrouchingRef.current = true;
      setIsCrouching(true);
      setTimeout(() => {
        isCrouchingRef.current = false;
        setIsCrouching(false);
      }, 500);
      return;
    }

    if (isGrounded.current) {
      velocity.current = DYNAMIC_JUMP_FORCE;
      isGrounded.current = false;
    }
  }

  /* ================= ATIVA O NITRO ================= */
  function handleActivateNitro() {
    if (playerStatus.current.empTimer > 0) return;
    if (isNitroReady && !isNitroActive.current) {
      isNitroActive.current = true;
      nitroTimer.current = NITRO_DURATION;
      setNitroReady(false);

      if (tutorialModeRef.current && tutorialStepRef.current === "nitro") {
        moveTutorialTo("nitro", "finish");
      }
    }
  }

  /* ================= POSIÇÕES DOS PLAYERS E BOTS ================= */
  const allRacersPositions = [
    {
      id: "player",
      x: playerXRef.current,
      y: y.current,
      color: selectedColorFront || "#00D084",
      isPlayer: true,
    },
    ...botsRef.current
      .filter((bot) => !bot.isDead)
      .map((bot) => ({
        id: bot.id,
        x: bot.x,
        y: bot.y,
        color: bot.carColorFront,
        isPlayer: false,
      })),
  ];

  const minMapX = Math.min(...allRacersPositions.map((r) => r.x));
  const maxMapX = Math.max(...allRacersPositions.map((r) => r.x));
  const mapSpan = Math.max(2000, maxMapX - minMapX);

  // Lista lateral baseada na mesma referência espacial da corrida/minimapa.
  // O roster é fixo: quem for eliminado permanece visível com 0 vidas.
  const raceHudPlayers = raceRoster
    .map((racer, rosterIndex) => {
      if (racer.isPlayer) {
        return {
          ...racer,
          rosterIndex,
          x: playerXRef.current,
          lives: Math.max(0, playerLives),
          isDead: playerIsDead.current || playerLives <= 0,
        };
      }

      const bot = botsRef.current.find((item) => item.id === racer.id);
      return {
        ...racer,
        rosterIndex,
        x: bot?.x ?? Number.NEGATIVE_INFINITY,
        lives: Math.max(0, bot?.lives ?? 0),
        isDead: !bot || bot.isDead || (bot.lives ?? 0) <= 0,
      };
    })
    .sort((a, b) => {
      if (a.isDead !== b.isDead) return a.isDead ? 1 : -1;
      if (a.isDead && b.isDead) return a.rosterIndex - b.rosterIndex;
      return b.x - a.x;
    });

  const hasActiveProtection =
    playerProtectionHud.shieldCharges > 0 ||
    playerProtectionHud.armorCharges > 0 ||
    playerProtectionHud.secondChanceReady ||
    playerProtectionHud.isGhost;

  // FASE 3.1: VFX leem o snapshot visual já existente (sem alterar a física).
  const offlineFxEnabled = started && !gameOver && !tutorialPaused;
  const playerFxSpeed = playerSpeed.current * KMH_PER_PHYSICS_UNIT;
  const playerFxNitro =
    isNitroActive.current || (activeEffectsTimers.current.nitro_power ?? 0) > 0;
  const playerFxInput = {
    enabled: offlineFxEnabled && !playerIsDead.current,
    speedKmh: playerFxSpeed,
    grounded: isGrounded.current,
    drive: playerStatus.current.controlsInverted
      ? -analogInputRef.current : analogInputRef.current,
    oil: playerStatus.current.oilSlipTimer > 0,
    nitro: playerFxNitro,
  };
  const playerTrailMode = getRaceTrailMode(playerFxInput);
  const playerGroundLight = getRaceGroundLightMode(playerFxInput);
  const botTrailModes = Object.fromEntries<RaceTrailMode>(botsRef.current.map((bot) => [
    bot.id,
    getRaceTrailMode({
      enabled: offlineFxEnabled && !bot.isDead,
      speedKmh: bot.speed * KMH_PER_PHYSICS_UNIT,
      grounded: Math.abs(bot.y + PLAYER_SIZE - (GROUND_Y + 6)) <= 8,
      oil: bot.status.oilSlipTimer > 0,
      nitro: (bot.activeEffectsTimers.nitro_power ?? 0) > 0,
    }),
  ] as const));
  const offlineFxClock = useRaceMotionClock(offlineFxEnabled && (
    playerTrailMode !== "none" || Object.values(botTrailModes).some((mode) => mode !== "none")
  ));
  // Mantém a câmera original de apresentação, largada e tutorial.
  const offlineCinematicStyle = useRaceCinematicCamera({
    enabled: offlineFxEnabled && !isCameraLocked && !isTutorial,
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    ground: GROUND_Y,
    speedKmh: playerFxSpeed,
    nitro: playerFxNitro,
    impact: offlineImpactEvents.player,
  });

  return (
    <View style={styles.container}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, offlineCinematicStyle]}>
      <MemoCenarioBackground
        isMoving={started && !gameOver && !tutorialPaused}
        mapId={selectedMapId}
        skyTheme={selectedSkyTheme}
        groundY={GROUND_Y}
        sceneLift={ROAD_SURFACE_RISE}
        travelX={scenarioTravelAnim}
      />
      <RaceRoad ground={GROUND_Y} travel={scenarioTravelAnim} theme={selectedSkyTheme} />
      <RaceSpeedStreaks
        ground={GROUND_Y - ROAD_SURFACE_RISE}
        travel={scenarioTravelAnim}
        enabled={offlineFxEnabled && !playerIsDead.current}
        speedKmh={playerFxSpeed}
        nitro={playerFxNitro}
      />
      </Animated.View>

      {/* ================= HUD ESQUERDO: CORREDORES + LOOT ================= */}
      <View style={styles.leftHud} pointerEvents="none">
        <View style={styles.racersPanel}>
          {raceHudPlayers.map((racer, index) => (
            <View
              key={racer.id}
              style={[
                styles.racerHudRow,
                racer.isPlayer && styles.racerHudRowPlayer,
                racer.isDead && styles.racerHudRowDead,
              ]}
            >
              <Text
                style={[
                  styles.racerHudPosition,
                  racer.isPlayer && styles.racerHudPositionPlayer,
                ]}
              >
                {index + 1}
              </Text>
              <View
                style={[styles.racerHudDot, { backgroundColor: racer.color }]}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.racerHudName,
                  racer.isPlayer && styles.racerHudNamePlayer,
                ]}
              >
                {racer.name}
              </Text>
              <Text style={styles.racerHudHeart}>
                {racer.isDead ? "☠" : "♥"}
              </Text>
              <Text
                style={[
                  styles.racerHudLives,
                  { color: getLifeColor(racer.lives) },
                ]}
              >
                {racer.lives}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.lootPanel}>
          {/* Esquerda: engrenagens + carteira e ganho provisório de CHIPs. */}
          <View style={styles.lootColumn}>
            <View
              style={styles.lootChip}
              accessibilityLabel={`Engrenagens coletadas: ${sessionPartsHud.engrenagem}`}
            >
              <Text style={styles.lootIcon}>⚙️</Text>
              <Text style={styles.lootValue} numberOfLines={1}>
                {sessionPartsHud.engrenagem}
              </Text>
            </View>
            <View
              style={[styles.lootChip, styles.lootChipsWallet]}
              accessibilityLabel={`Saldo de CHIPS: ${profile?.parts?.chips ?? 0}; coletados nesta corrida: ${sessionPartsHud.chips}`}
            >
              <Text style={styles.lootIcon}>🟣</Text>
              <Text
                style={styles.lootValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.65}
              >
                {profile?.parts?.chips ?? 0}
              </Text>
              {sessionPartsHud.chips > 0 && (
                <Text style={styles.lootChipsEarned}>
                  +{sessionPartsHud.chips}
                </Text>
              )}
            </View>
          </View>
          {/* Direita: peças e sprays coletados nesta corrida. */}
          <View style={styles.lootColumn}>
            <View
              style={styles.lootChip}
              accessibilityLabel={`Peças coletadas: ${sessionPartsHud.motor}`}
            >
              <Text style={styles.lootIcon}>🔧</Text>
              <Text style={styles.lootValue} numberOfLines={1}>
                {sessionPartsHud.motor}
              </Text>
            </View>
            <View
              style={styles.lootChip}
              accessibilityLabel={`Sprays coletados: ${sessionPartsHud.spray}`}
            >
              <Text style={styles.lootIcon}>🎨</Text>
              <Text style={styles.lootValue} numberOfLines={1}>
                {sessionPartsHud.spray}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* ================= MINI-MAPA ================= */}
      <View style={styles.miniMapContainer}>
        <View style={styles.miniMapLine} />
        {activeTornado && (
          <TornadoEffect
            callerId={activeTornado.callerId}
            allRacers={allRacersPositions}
            onTornadoAnnounced={(victims, callerX, callerY) => {
              setTornadosToRender((prev) => [
                ...prev,
                {
                  id: Math.random().toString(36).substring(2, 10),
                  callerId: activeTornado.callerId,
                  callerX,
                  callerY,
                  victims,
                },
              ]);
              setActiveTornado(null);
            }}
            onCancel={() => setActiveTornado(null)}
          />
        )}
        {allRacersPositions.map((racer) => {
          const progress = (racer.x - minMapX) / mapSpan;
          const isSwapTarget = racer.id === currentSwapTarget;
          return (
            <View
              key={racer.id}
              style={[
                styles.miniMapDot,
                {
                  backgroundColor: racer.color,
                  left: `${progress * 100}%`,
                  zIndex: racer.isPlayer ? 10 : 1,
                  width: racer.isPlayer ? 14 : 10,
                  height: racer.isPlayer ? 14 : 10,
                  borderRadius: racer.isPlayer ? 7 : 5,
                  marginTop: racer.isPlayer ? -7 : -5,
                  shadowColor: "#FF004D",
                  shadowOpacity: isSwapTarget ? 1 : 0,
                  shadowRadius: isSwapTarget ? 10 : 0,
                  elevation: isSwapTarget ? 12 : 0,
                  transform: [
                    {
                      translateX: racer.isPlayer ? -7 : -5,
                    },
                    {
                      scale: isSwapTarget ? 1.8 : 1,
                    },
                  ],
                  borderWidth: isSwapTarget ? 2 : racer.isPlayer ? 1 : 0,

                  borderColor: isSwapTarget ? "#FF004D" : "#FFF",
                },
              ]}
            />
          );
        })}
        {activeSwap && (
          <SwapEffect
            callerId={activeSwap.callerId}
            allRacers={allRacersPositions}
            scaleAnim={swapScaleAnim}
            onTargetChange={(targetId) => {
              setCurrentSwapTarget(targetId);
            }}
            onSwapExecute={(targetId) => {
              // As posições reais são invertidas quando os dois carros estão quase invisíveis.
              applyCardEffect("swap", targetId, activeSwap.callerId);
            }}
            onComplete={finishSwap}
            onCancel={finishSwap}
          />
        )}
        {activeChains && (
          <ChainsEffect
            callerId={activeChains.callerId}
            allRacers={allRacersPositions}
            onChainsExecute={(targetId) => {
              applyCardEffect("chains", targetId, activeChains.callerId);
              setActiveChains(null);
            }}
          />
        )}
      </View>

      {/* ================= HUD DIREITO: TEMPO + OBJETIVOS + PROTEÇÕES ================= */}
      <View style={styles.rightHud} pointerEvents="none">
        <Animated.View
          style={[
            styles.timerBadge,
            timeRemaining <= 30 && styles.timerBadgeDanger,
            timeRemaining <= 10 && styles.timerBadgeCritical,
            { transform: [{ scale: timerPulseAnim }] },
          ]}
        >
          <Text
            style={[
              styles.scoreText,
              timeRemaining <= 30 && styles.scoreTextDanger,
              timeRemaining <= 10 && styles.scoreTextCritical,
            ]}
          >
            ⏱ {Math.floor(timeRemaining / 60)}:
            {(timeRemaining % 60).toString().padStart(2, "0")}
          </Text>
        </Animated.View>

        {!isTutorial && (
          <View style={styles.objectivesSlot}>
            <RaceObjectivesHUD objectives={raceObjectivesHud} />
          </View>
        )}

        {playerStatus.current.empTimer > 0 && (
          <View style={styles.empHudBadge}>
            <Text style={styles.empHudText}>
              ⚡ EMP {Math.ceil(playerStatus.current.empTimer / 60)}s
            </Text>
          </View>
        )}

        {hasActiveProtection && (
          <View style={styles.protectionPanel}>
            {playerProtectionHud.shieldCharges > 0 && (
              <View style={styles.protectionChip}>
                <Text style={styles.protectionIcon}>🛡️</Text>
                <Text style={styles.protectionValue}>
                  {playerProtectionHud.shieldCharges}
                </Text>
              </View>
            )}
            {playerProtectionHud.armorCharges > 0 && (
              <View style={styles.protectionChip}>
                <Text style={styles.protectionIcon}>🧱</Text>
                <Text style={styles.protectionValue}>
                  {playerProtectionHud.armorCharges}
                </Text>
              </View>
            )}
            {playerProtectionHud.secondChanceReady && (
              <View style={styles.protectionChip}>
                <Text style={styles.protectionIcon}>↻</Text>
              </View>
            )}
            {playerProtectionHud.isGhost && (
              <View style={styles.protectionChip}>
                <Text style={styles.protectionIcon}>👻</Text>
              </View>
            )}
          </View>
        )}
      </View>

      {/* Mesma transformação da pista, aplicada sobre a câmera de corrida existente. */}
      <Animated.View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFillObject, { zIndex: 2 }, offlineCinematicStyle]}
      >
      <Animated.View
        style={[
          StyleSheet.absoluteFillObject,
          {
            zIndex: 2,
            transform: [
              { translateX: cameraXAnim },
              { scale: cameraScaleAnim },
            ],
          },
        ]}
      >
        <RaceGroundLight
          mode={activeSwap?.callerId === "player" || currentSwapTarget === "player"
            ? "none" : playerGroundLight}
          size={PLAYER_SIZE}
          ground={GROUND_Y}
          x={playerXAnim}
          y={playerYAnim}
        />
        {botsRef.current.map((bot) => {
          const visual = botVisualsRef.current[bot.id];
          if (!visual || botTrailModes[bot.id] !== "nitro") return null;
          if (activeSwap?.callerId === bot.id || currentSwapTarget === bot.id) return null;
          return <RaceGroundLight key={`light-${bot.id}`} mode="nitro"
            size={PLAYER_SIZE} ground={GROUND_Y} x={visual.x} y={visual.y} />;
        })}
        <TireShadow x={playerXAnim} y={playerYAnim} ground={GROUND_Y} />
        {botsRef.current.map((bot) => {
          const visual = botVisualsRef.current[bot.id];
          return visual ? <TireShadow key={bot.id} x={visual.x} y={visual.y} ground={GROUND_Y} /> : null;
        })}
        {/* As poças pertencem à pista e são desenhadas atrás dos carros. */}
        {oilsToRender.map((oil) => (
          <OilSpitVisual key={oil.id} x={oil.x} groundY={GROUND_Y} />
        ))}
        {botsRef.current.map((bot, index) => {
          const isSwapParticipant =
            activeSwap?.callerId === bot.id || currentSwapTarget === bot.id;

          const visual = botVisualsRef.current[bot.id];
          if (!visual) return null;

          const rotation = visual.angle.interpolate({
            inputRange: [-360, 360],
            outputRange: ["-360deg", "360deg"],
          });

          return (
            <Animated.View
              key={bot.id}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                zIndex: 4,
                width: PLAYER_SIZE,
                height: PLAYER_SIZE,
                transform: [{ translateX: visual.x }, { translateY: visual.y }],
              }}
            >
              <Animated.View
                style={{
                  width: PLAYER_SIZE,
                  height: PLAYER_SIZE,
                  alignItems: "center",
                  justifyContent: "flex-end",
                  transform: [
                    { translateX: visual.skidX },
                    { rotate: rotation },
                    { scale: isSwapParticipant ? swapScaleAnim : 1 },
                  ],
                }}
              >
                <RaceVehicleTrail
                  phase={offlineFxClock}
                  mode={isSwapParticipant ? "none" : (botTrailModes[bot.id] ?? "none")}
                  size={PLAYER_SIZE}
                  renderWidth={180}
                  rival
                />
                {focusedDriver === index && (
                  <View style={styles.nameTag}>
                    <Text style={styles.nameTagText}>
                      {bot.name || `BOT_${index + 1}`}
                    </Text>
                    <View style={styles.nameTagArrow} />
                  </View>
                )}

                {bot.status?.isSlowed && (
                  <SlowSlowVisual variant="racer" size={PLAYER_SIZE} />
                )}
                {bot.status.empTimer > 0 && (
                  <EmpPulseVisual size={PLAYER_SIZE} paused={tutorialPaused} />
                )}

                {(bot.activeEffectsTimers.magnet ?? 0) > 0 && (
                  <View pointerEvents="none" style={styles.magnetAura}>
                    <Text style={styles.magnetAuraIcon}>🧲</Text>
                  </View>
                )}

                <DefenseCardVisual
                  size={PLAYER_SIZE}
                  shieldCharges={bot.status?.shieldCharges || 0}
                  armorCharges={bot.status?.armorCharges || 0}
                  isGhost={Boolean(bot.status?.isGhost)}
                  secondChanceReady={Boolean(bot.status?.secondChanceReady)}
                  isInvincible={(bot.status?.invincibleTimer || 0) > 0}
                  event={defenseVisualEvents[bot.id]}
                >
                  <View style={{ width: "200%", alignItems: "center" }}>
                    <MemoOfflineCarro
                      carType={bot.carType}
                      carColorFront={bot.carColorFront}
                      carColorBack={bot.carColorBack}
                      speed={Math.round(bot.speed * 2) / 2}
                      skin={bot.skin}
                      renderWidth={180}
                    />
                  </View>
                </DefenseCardVisual>
              </Animated.View>
              <RaceImpactBurst event={offlineImpactEvents[bot.id]}
                enabled={offlineFxEnabled} size={PLAYER_SIZE} />
            </Animated.View>
          );
        })}

        <Animated.View
          style={{
            position: "absolute",
            zIndex: 5,
            left: 0,
            top: 0,
            width: PLAYER_SIZE,
            height: PLAYER_SIZE,
            transform: [
              { translateX: playerXAnim },
              { translateY: playerYAnim },
            ],
          }}
        >
          <Animated.View
            style={{
              width: PLAYER_SIZE,
              height: PLAYER_SIZE,
              alignItems: "center",
              justifyContent: "flex-end",
              transform: [
                { translateX: playerSkidXAnim },
                {
                  rotate: playerAngleAnim.interpolate({
                    inputRange: [-360, 360],
                    outputRange: ["-360deg", "360deg"],
                  }),
                },
                {
                  scale:
                    activeSwap?.callerId === "player" ||
                    currentSwapTarget === "player"
                      ? swapScaleAnim
                      : 1,
                },
              ],
            }}
          >
            {focusedDriver === "player" && (
              <View style={styles.nameTag}>
                <Text style={styles.nameTagText}>VOCÊ</Text>
                <View style={styles.nameTagArrow} />
              </View>
            )}

            {playerStatus.current.empTimer > 0 && (
              <EmpPulseVisual size={PLAYER_SIZE} paused={tutorialPaused} />
            )}

            <RaceVehicleTrail
              phase={offlineFxClock}
              mode={activeSwap?.callerId === "player" || currentSwapTarget === "player"
                ? "none" : playerTrailMode}
              size={PLAYER_SIZE}
              renderWidth={180}
            />
            {(activeEffectsTimers.current.magnet ?? 0) > 0 && (
              <View pointerEvents="none" style={styles.magnetAura}>
                <Text style={styles.magnetAuraIcon}>🧲</Text>
              </View>
            )}

            <DefenseCardVisual
              size={PLAYER_SIZE}
              shieldCharges={playerStatus.current.shieldCharges}
              armorCharges={playerStatus.current.armorCharges}
              isGhost={playerStatus.current.isGhost}
              secondChanceReady={playerStatus.current.secondChanceReady}
              isInvincible={playerStatus.current.invincibleTimer > 0}
              event={defenseVisualEvents.player}
            >
              <View style={{ width: "200%", alignItems: "center" }}>
                <MemoOfflineCarro
                  carType={selectedCar}
                  carColorFront={selectedColorFront}
                  carColorBack={selectedColorBack}
                  paintFinishId={selectedFinishId}
                  equipment={selectedEquipment}
                  speed={Math.round(playerSpeed.current * 2) / 2}
                  skin="default"
                  renderWidth={180}
                />
              </View>
            </DefenseCardVisual>
          </Animated.View>
          <RaceImpactBurst event={offlineImpactEvents.player}
            enabled={offlineFxEnabled} size={PLAYER_SIZE} />
        </Animated.View>

        {activeChainsState &&
          activeChainsState.duration > 0 &&
          (() => {
            // Precisamos achar as coordenadas X e Y do Caller e do Target
            const getCoords = (id: string) => {
              if (id === "player")
                return { x: playerXRef.current, y: y.current };
              const bot = botsRef.current.find((b) => b.id === id);
              if (bot) return { x: bot.x, y: bot.y };
              return null;
            };

            const callerCoords = getCoords(activeChainsState.callerId);
            const targetCoords = getCoords(activeChainsState.targetId);

            if (!callerCoords || !targetCoords) return null;

            return (
              <CorrenteVisual
                callerX={callerCoords.x}
                callerY={callerCoords.y}
                targetX={targetCoords.x}
                targetY={targetCoords.y}
              />
            );
          })()}

        {activeBulletEffect && (
          <GuidedBulletEffect
            callerId={activeBulletEffect.callerId}
            allRacers={allRacersPositions}
            onBulletExecute={(targetId) => {
              const callerX =
                activeBulletEffect.callerId === "player"
                  ? playerXRef.current
                  : botsRef.current.find(
                      (b) => b.id === activeBulletEffect.callerId,
                    )?.x || 0;
              const callerY =
                activeBulletEffect.callerId === "player"
                  ? y.current
                  : botsRef.current.find(
                      (b) => b.id === activeBulletEffect.callerId,
                    )?.y || 0;

              activeBulletsRef.current.push({
                id: Math.random().toString(),
                callerId: activeBulletEffect.callerId,
                targetId: targetId,
                x: callerX + PLAYER_SIZE / 2,
                y: callerY + PLAYER_SIZE / 2,
                angle: 0,
              });
              setActiveBulletEffect(null);
            }}
          />
        )}

        {/* ================= RENDER DO MISSIL GUIADO ================= */}
        {bulletsToRender.map((bullet) => (
          <GuidedBulletVisual
            key={bullet.id}
            x={bullet.x}
            y={bullet.y}
            angle={bullet.angle}
          />
        ))}

        {/* ================= RENDER DAS BUBBLES VIAJANDO ================= */}
        {bubblesToRender.map((bubble) => (
          <BubbleLiftVisual
            key={`travel-${bubble.id}`}
            variant="travel"
            x={bubble.x}
            y={bubble.y}
            size={40}
          />
        ))}

        {/* ================= RENDER DO EFEITO PRESO NA BOLHA ================= */}
        {botsRef.current.map(
          (bot) =>
            bot.status?.isLevitating && (
              <BubbleLiftVisual
                key={`trap-${bot.id}`}
                variant="trap"
                x={bot.x}
                y={bot.y}
                targetSize={PLAYER_SIZE}
                padding={10}
                angle={bot.angle || 0}
              />
            ),
        )}
        {playerStatus.current.isLevitating && (
          <BubbleLiftVisual
            variant="trap"
            x={playerXRef.current}
            y={y.current}
            targetSize={PLAYER_SIZE}
            padding={10}
            angle={angleRenderRef.current}
          />
        )}

        {/* ================= RENDER DAS CAIXAS DE TNT ================= */}
        {tntsToRender.map((tnt) => {
          if (tnt.state === "exploding") {
            return <ExplosionVisual key={tnt.id} x={tnt.x} y={tnt.y} />;
          }

          {
            /* ================= RENDER DO SLOW_SLOW ================= */
          }
          {
            isSlowActive && <SlowSlowVisual variant="screen" />;
          }

          {
            /* ================= RENDER DO BLIND ================= */
          }
          {
            isBlindActive && (
              <View style={styles.blindEffect} pointerEvents="none" />
            );
          }

          return (
            <View
              key={tnt.id}
              style={{
                position: "absolute",
                left: tnt.x,
                top: tnt.y,
                width: PLAYER_SIZE,
                height: PLAYER_SIZE,
                backgroundColor: "#B22222",
                borderWidth: 2,
                borderColor: "#8B0000",
                justifyContent: "center",
                alignItems: "center",
                zIndex: 3,
              }}
            >
              <View
                style={{
                  position: "absolute",
                  width: "100%",
                  height: 4,
                  backgroundColor: "#8B0000",
                  top: 10,
                }}
              />
              <View
                style={{
                  position: "absolute",
                  width: "100%",
                  height: 4,
                  backgroundColor: "#8B0000",
                  bottom: 10,
                }}
              />
              <Text
                style={{
                  color: "#FFF",
                  fontSize: 24,
                  fontWeight: "900",
                  textShadowColor: "#000",
                  textShadowOffset: { width: 1, height: 1 },
                  textShadowRadius: 2,
                }}
              >
                TNT
              </Text>
            </View>
          );
        })}

        {/* ================= RENDER DOS TORNADOS ================= */}
        {tornadosToRender.map((tornado) => (
          <TornadoVisual
            key={tornado.id}
            callerX={tornado.callerX}
            callerY={tornado.callerY}
            victims={tornado.victims}
            onHitVictim={(victimId) =>
              handleTornadoHit(victimId, tornado.callerId)
            }
            onComplete={() => {
              setTornadosToRender((prev) =>
                prev.filter((t) => t.id !== tornado.id),
              );
            }}
          />
        ))}

        {/* ================= RENDER DAS PEÇAS ================= */}
        {piecesToRender.map((piece) => {
          const getIcon = (type: PartType) => {
            if (type === "motor") {
              return "🔧";
            }

            if (type === "spray") {
              return "🎨";
            }

            return type === "chips" ? "🟣" : "⚙️";
          };

          return (
            <View
              key={piece.id}
              style={{
                position: "absolute",
                left: piece.x,
                top: piece.y,
                width: 30,
                height: 30,
                backgroundColor: piece.type === "chips" ? "#9146DB" : "#FFD700",
                borderRadius: 15, // Círculo perfeito
                borderWidth: 3,
                borderColor: "#000", // Borda preta sólida, sem blur/sombra
                justifyContent: "center",
                alignItems: "center",
                zIndex: 2,
              }}
            >
              <Text style={{ fontSize: 14 }}>{getIcon(piece.type)}</Text>
            </View>
          );
        })}
      </Animated.View>
      </Animated.View>

      {/* ================= HUD INFERIOR — MOSAICO DE CORRIDA ================= */}
      <View style={styles.bottomHud}>
        {/* ================= ESQUERDA: CARTAS + BOOST ================= */}
        <View style={styles.bottomHudLeft}>
          <View style={styles.deckPanel}>
            <View style={styles.deckHandContainer}>
              {playerDeck.map((cardId, index) => {
                const card = getCardDefinition(cardId);
                if (!card) return null;
                const cost = card.cost;
                const hasboost = boost >= cost;
                const swapLocked = cardId === "swap" && activeSwap !== null;
                const jammed =
                  playerStatus.current.empTimer > 0 &&
                  (cardId === "nitro_power" || cardId === "shield");

                let currentCooldown = 0;
                if (cardId === "swap") {
                  currentCooldown = swapCooldown;
                }
                if (cardId === "chains") {
                  currentCooldown = chainsCooldown;
                }
                if (cardId === "bullet") {
                  currentCooldown = bulletCooldown;
                }
                if (cardId === "tnt") {
                  currentCooldown = tntCooldown;
                }
                if (cardId === "oil_spit") {
                  currentCooldown = oilSpitCooldown;
                }
                if (cardId === "emp_pulse") {
                  currentCooldown = empPulseCooldown;
                }
                if (cardId === "magnet") {
                  currentCooldown = magnetCooldown;
                }
                if (cardId === "tornado") {
                  currentCooldown = tornadoCooldown;
                }
                if (cardId === "slow_slow") {
                  currentCooldown = slowCooldown;
                }
                if (cardId === "nitro_power") {
                  currentCooldown = nitroCooldown;
                }
                if (cardId === "bubble_lift") {
                  currentCooldown = bubbleCooldown;
                }
                if (cardId === "shield") {
                  currentCooldown = shieldCooldown;
                }
                if (cardId === "quick_repair") {
                  currentCooldown = quickRepairCooldown;
                }
                if (cardId === "ghost") {
                  currentCooldown = ghostCooldown;
                }
                if (cardId === "second_chance") {
                  currentCooldown = secondChanceCooldown;
                }
                if (cardId === "armor") {
                  currentCooldown = armorCooldown;
                }

                const seconds = Math.max(0, Math.ceil(currentCooldown / 1000));
                return (
                  <RaceCardTile
                    key={`${cardId}-${index}`}
                    card={card}
                    cost={cost}
                    seconds={seconds}
                    locked={swapLocked}
                    disabled={swapLocked || seconds > 0 || jammed || !hasboost}
                    status={jammed ? "EMP" : !hasboost ? "💧" : undefined}
                    onPress={() => handleUseCard(cardId)}
                    tutorialHighlight={isTutorial && tutorialStep === "card" && index === 0}
                  />
                );
              })}
            </View>

            <RaceBoostMeter value={boost} max={MAX_BOOST} />
          </View>
        </View>

        {/* ================= DIREITA: NITRO + VÁCUO + VELOCIDADE + ANALÓGICO ================= */}
        <View style={styles.bottomHudRight}>
          {started && !gameOver ? (
            <>
              <View style={styles.performanceRow}>
                <TouchableOpacity
                  activeOpacity={isNitroReady ? 0.72 : 1}
                  disabled={!isNitroReady || playerStatus.current.empTimer > 0}
                  onPress={handleActivateNitro}
                  style={[
                    styles.nitroBtn,
                    (!isNitroReady || playerStatus.current.empTimer > 0) &&
                      styles.nitroBtnDisabled,
                    isTutorial &&
                      tutorialStep === "nitro" &&
                      styles.tutorialControlHighlight,
                  ]}
                >
                  <Text style={styles.nitroBtnIcon}>⚡</Text>
                  <Text
                    style={[
                      styles.nitroBtnText,
                      (!isNitroReady || playerStatus.current.empTimer > 0) &&
                        styles.nitroBtnTextDisabled,
                    ]}
                  >
                    NITRO
                  </Text>
                </TouchableOpacity>

                <RaceVacuumMeter
                  percent={nitroPercent}
                  ready={isNitroReady}
                  label="VÁCUO"
                />

                {/* Velocímetro = velocidade física real. Slow Slow, carta Nitro e
                    nitro do vácuo alteram playerSpeed.current antes deste snapshot. */}
                <View style={styles.speedometer}>
                  <Text
                    style={[
                      styles.speedometerValue,
                      playerStatus.current.isSlowed &&
                        styles.speedometerValueSlowed,
                      (isNitroActive.current ||
                        (activeEffectsTimers.current["nitro_power"] ?? 0) >
                          0) &&
                        styles.speedometerValueNitro,
                    ]}
                  >
                    {Math.max(
                      0,
                      Math.round(playerSpeed.current * KMH_PER_PHYSICS_UNIT),
                    )}
                  </Text>
                  <Text style={styles.speedometerUnit}>KM/H</Text>
                </View>
              </View>

              <View
                style={[
                  styles.analogPanel,
                  isTutorial &&
                    (tutorialStep === "accelerate" ||
                      tutorialStep === "brake") &&
                    styles.tutorialControlHighlight,
                ]}
              >
                <Text style={[styles.analogSideLabel, styles.analogBrakeLabel]}>
                  FREIO
                </Text>
                <View
                  {...analogPanResponder.panHandlers}
                  style={styles.analogTrack}
                  onLayout={(event) => {
                    analogTrackWidthRef.current =
                      event.nativeEvent.layout.width;
                  }}
                >
                  <View style={styles.analogBrakeZone} />
                  <View style={styles.analogThrottleZone} />
                  <View style={styles.analogCenterMark} />
                  <Animated.View
                    style={[
                      styles.analogKnob,
                      { transform: [{ translateX: analogKnobX }] },
                    ]}
                  >
                    <View style={styles.analogKnobInner} />
                  </Animated.View>
                </View>
                <Text
                  style={[styles.analogSideLabel, styles.analogThrottleLabel]}
                >
                  ACELERA
                </Text>
              </View>
            </>
          ) : (
            <View style={styles.controlsWaiting}>
              <Text style={styles.controlsWaitingText}>PILOTAGEM</Text>
            </View>
          )}
        </View>
      </View>

      {/* ================= BOTÃO DE LARGADA PERFEITA ================= */}
      {miniGameVisible && (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleMiniGamePress}
          style={[
            styles.miniGameBtn,
            isTutorial &&
              tutorialStep === "perfect_start" &&
              styles.tutorialMiniGameBtn,
            { top: miniGamePos.top, left: miniGamePos.left },
          ]}
        >
          <Text style={styles.miniGameBtnText}>⚡</Text>
        </TouchableOpacity>
      )}

      {countdownStep && (
        <View style={styles.overlay} pointerEvents="none">
          {countdownStep === "PREPARANDO" && (
            <Text style={styles.titleText}>PREPARANDO...</Text>
          )}
          {countdownStep === "JÁ!" && (
            <Text style={[styles.titleText, { color: "#00D084" }]}>JÁ!</Text>
          )}

          {typeof countdownStep === "number" && (
            <View style={styles.trafficLightContainer}>
              <View
                style={[
                  styles.light,
                  {
                    backgroundColor: countdownStep <= 3 ? "#00D084" : "#FF3B30",
                  },
                ]}
              />
              <View
                style={[
                  styles.light,
                  {
                    backgroundColor: countdownStep <= 2 ? "#00D084" : "#FF3B30",
                  },
                ]}
              />
              <View
                style={[
                  styles.light,
                  {
                    backgroundColor: countdownStep <= 1 ? "#00D084" : "#FF3B30",
                  },
                ]}
              />
            </View>
          )}
        </View>
      )}

      <RaceTutorialOverlay
        visible={
          tutorialVisible &&
          !gameOver &&
          (tutorialStep === "perfect_start" || started)
        }
        step={tutorialStep}
        perfectStartHits={tutorialPerfectStartHits}
        onContinue={handleTutorialContinue}
        onSkip={handleSkipTutorial}
      />

      <RaceFinishTransition
        visible={showFinishTransition}
        onFinished={handleFinishTransitionComplete}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#05ebfc", overflow: "hidden" },
  miniMapContainer: {
    position: "absolute",
    top: 17,
    left: 181,
    right: 183,
    height: 16,
    justifyContent: "center",
    zIndex: 20,
  },
  miniMapLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: "#192431",
    borderRadius: 2,
    borderWidth: 1,
    borderColor: HUD.strokeSoft,
  },
  miniMapDot: { position: "absolute", top: "50%", marginTop: -5 },

  // Ranking compacto: alto contraste; amarelo reservado à posição do jogador.
  leftHud: { position: "absolute", top: 10, left: 14, width: 152, zIndex: 30 },
  racersPanel: {
    paddingVertical: 4,
    paddingHorizontal: 5,
    borderRadius: 7,
    backgroundColor: HUD.panel,
    borderWidth: 1,
    borderColor: HUD.strokeSoft,
    borderTopColor: HUD.stroke,
  },
  racerHudRow: {
    height: 19,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    borderRadius: 3,
    borderLeftWidth: 2,
    borderLeftColor: "transparent",
  },
  racerHudRowPlayer: {
    backgroundColor: "rgba(255,212,59,0.12)",
    borderLeftColor: HUD.yellow,
  },
  racerHudRowDead: { opacity: 0.42 },
  racerHudPosition: {
    width: 14,
    color: HUD.muted,
    fontSize: 9,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  racerHudPositionPlayer: {
    color: HUD.yellow,
    fontSize: 12,
    fontWeight: "900",
    fontStyle: "italic",
  },
  racerHudDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 5,
    borderWidth: 1,
    borderColor: HUD.muted,
  },
  racerHudName: {
    flex: 1,
    color: HUD.text,
    fontSize: 9,
    fontWeight: "700",
    marginRight: 4,
  },
  racerHudNamePlayer: { color: HUD.yellow, fontWeight: "900" },
  racerHudHeart: {
    width: 12,
    textAlign: "center",
    color: HUD.danger,
    fontSize: 9,
    fontWeight: "900",
  },
  racerHudLives: {
    width: 12,
    textAlign: "right",
    fontSize: 10,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  lootPanel: {
    marginTop: 5,
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 7,
    backgroundColor: HUD.panel,
    borderWidth: 1,
    borderColor: HUD.strokeSoft,
  },
  lootColumn: { flex: 1, minWidth: 0, gap: 3 },
  lootChip: {
    height: 22,
    minWidth: 0,
    paddingHorizontal: 3,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 3,
    backgroundColor: HUD.surface,
  },
  lootChipsWallet: {
    backgroundColor: "rgba(155,82,217,0.17)",
    borderWidth: 1,
    borderColor: "rgba(181,116,255,0.42)",
  },
  lootChipsEarned: {
    color: HUD.chips,
    fontSize: 8,
    fontWeight: "900",
    marginLeft: 2,
  },
  magnetAura: {
    position: "absolute",
    width: PLAYER_SIZE + 26,
    height: PLAYER_SIZE + 26,
    left: -13,
    top: -13,
    borderRadius: (PLAYER_SIZE + 26) / 2,
    borderWidth: 2,
    borderColor: "#FF5865",
    backgroundColor: "rgba(255,62,75,0.16)",
    zIndex: -1,
    alignItems: "center",
  },
  magnetAuraIcon: { position: "absolute", top: -15, right: -7, fontSize: 15 },
  lootIcon: { fontSize: 11, marginRight: 3 },
  lootValue: {
    color: HUD.text,
    fontSize: 11,
    fontWeight: "900",
    flexShrink: 1,
    fontVariant: ["tabular-nums"],
  },

  rightHud: {
    position: "absolute",
    top: 10,
    right: 14,
    width: 154,
    zIndex: 30,
    alignItems: "flex-end",
  },
  objectivesSlot: { width: "100%", marginTop: 6, alignItems: "flex-end" },
  protectionPanel: {
    marginTop: 6,
    minHeight: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 5,
  },
  protectionChip: {
    minWidth: 27,
    height: 27,
    paddingHorizontal: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 5,
    backgroundColor: HUD.panel,
    borderWidth: 1,
    borderColor: HUD.strokeSoft,
  },
  protectionIcon: { fontSize: 12 },
  protectionValue: {
    color: "#FFF",
    fontSize: 9,
    fontWeight: "900",
    marginLeft: 2,
  },

  timerBadge: {
    paddingHorizontal: 11,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
    backgroundColor: HUD.panel,
    borderColor: HUD.strokeSoft,
    borderLeftWidth: 3,
    borderLeftColor: HUD.nitro,
  },
  timerBadgeDanger: {
    backgroundColor: "rgba(180, 20, 20, 0.78)",
    borderColor: "#FF453A",
    borderLeftColor: "#FF453A",
    elevation: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
  },
  timerBadgeCritical: {
    backgroundColor: "rgba(125, 0, 0, 0.90)",
    borderColor: "#FFD60A",
    borderLeftColor: "#FFD60A",
    borderWidth: 3,
    elevation: 12,
  },
  scoreText: {
    fontSize: 22,
    fontWeight: "900",
    fontStyle: "italic",
    fontVariant: ["tabular-nums"],
    color: HUD.text,
    zIndex: 20,
  },
  scoreTextDanger: {
    color: "#FFF",
    textShadowColor: "#FF3B30",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  scoreTextCritical: {
    color: "#FFD60A",
    textShadowColor: "#000",
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 3,
  },
  // Mesma faixa física de 118dp; os controles não migram sobre a pista.
  bottomHud: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: BOTTOM_HUD_BOTTOM,
    height: BOTTOM_HUD_HEIGHT,
    zIndex: 35,
    flexDirection: "row",
    backgroundColor: HUD.base,
    borderTopWidth: 1,
    borderTopColor: HUD.stroke,
  },
  // Divisão mais equilibrada, inclusive para o botão de pulo exclusivo do online.
  bottomHudLeft: { flex: 54, minWidth: 0 },
  bottomHudRight: {
    flex: 46,
    minWidth: 224,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: HUD.panelSolid,
    borderLeftWidth: 1,
    borderLeftColor: HUD.stroke,
    justifyContent: "space-between",
  },
  deckPanel: {
    flex: 1,
    paddingHorizontal: 9,
    paddingTop: 5,
    paddingBottom: 4,
    backgroundColor: HUD.base,
  },
  deckHandContainer: {
    height: 68,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  dynamicCardBtn: {
    flex: 1,
    maxWidth: 82,
    minWidth: 0,
    height: 64,
    borderRadius: 7,
    overflow: "hidden",
    backgroundColor: HUD.surface,
    borderWidth: 1,
    borderColor: HUD.nitro,
    borderBottomWidth: 2,
    borderBottomColor: HUD.nitro,
  },
  cardVisualLayers: {
    ...StyleSheet.absoluteFillObject,
    overflow: "hidden",
    borderRadius: 6,
  },
  deckCardImage: {
    position: "absolute",
    left: "5%",
    top: "5%",
    width: "90%",
    height: "90%",
  },
  cardShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "transparent",
    justifyContent: "center",
    alignItems: "center",
  },
  cardShadeActive: {
    backgroundColor: "rgba(5, 10, 18, 0.24)",
  },
  cardStateRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 3,
  },
  cardStatus: {
    color: "#FFFFFF", fontSize: 15, lineHeight: 20, fontWeight: "900",
    fontVariant: ["tabular-nums"], textAlign: "center",
    backgroundColor: "rgba(6, 12, 22, 0.84)",
    paddingHorizontal: 5, borderRadius: 5, overflow: "hidden",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.22)",
  },
  lockPlate: {
    width: 24, height: 25, borderRadius: 5,
    backgroundColor: "rgba(6,12,22,0.84)", alignItems: "center", justifyContent: "center",
  },
  lockLoop: {
    width: 12, height: 9, borderWidth: 2, borderBottomWidth: 0,
    borderColor: HUD.yellow, borderTopLeftRadius: 7, borderTopRightRadius: 7,
  },
  lockBody: {
    width: 16, height: 11, backgroundColor: HUD.yellow, borderRadius: 3,
    alignItems: "center", justifyContent: "center",
  },
  lockHole: { width: 3, height: 5, borderRadius: 2, backgroundColor: "#101927" },
  cardCostBadge: {
    position: "absolute",
    top: 3,
    right: 3,
    minWidth: 25,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 4,
    backgroundColor: HUD.boost,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.40)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardCostText: {
    color: "#FFF",
    fontSize: 9,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },

  performanceRow: {
    height: 60,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
  },
  nitroBtn: {
    flexShrink: 1,
    width: 60,
    minWidth: 44,
    height: 52,
    borderRadius: 7,
    backgroundColor: HUD.nitro,
    borderWidth: 1,
    borderColor: "#B5F8FF",
    justifyContent: "center",
    alignItems: "center",
  },
  nitroBtnDisabled: { backgroundColor: HUD.surface, borderColor: HUD.stroke },
  nitroBtnIcon: { fontSize: 16, marginBottom: 1 },
  nitroBtnText: {
    color: "#071014",
    fontWeight: "900",
    fontSize: 9,
    fontStyle: "italic",
  },
  nitroBtnTextDisabled: { color: HUD.muted },
  jumpBtn: { backgroundColor: HUD.surfaceDeep, borderColor: HUD.nitro },
  jumpBtnText: { color: HUD.text },
  speedometer: {
    flexShrink: 1,
    minWidth: 53,
    height: 52,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  speedometerValue: {
    color: HUD.text,
    fontSize: 23,
    fontWeight: "900",
    fontStyle: "italic",
    lineHeight: 27,
    fontVariant: ["tabular-nums"],
  },
  speedometerValueSlowed: {
    color: "#64D2FF",
  },
  speedometerValueNitro: {
    color: "#00FFFF",
  },
  speedometerUnit: {
    color: HUD.muted,
    fontSize: 7,
    fontWeight: "800",
    letterSpacing: 0.7,
  },

  analogPanel: {
    height: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
  },
  analogSideLabel: {
    width: 35,
    color: "rgba(255,255,255,0.50)",
    fontSize: 6,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: 0.3,
  },
  analogTrack: {
    flex: 1,
    height: 34,
    borderRadius: 17,
    backgroundColor: HUD.surfaceDeep,
    borderWidth: 1,
    borderColor: HUD.stroke,
    justifyContent: "center",
    alignItems: "center",
  },
  analogBrakeLabel: { color: HUD.danger },
  analogThrottleLabel: { color: HUD.success },
  analogBrakeZone: {
    position: "absolute",
    left: 3,
    top: 3,
    bottom: 3,
    width: "47%",
    borderRadius: 12,
    backgroundColor: "rgba(255,97,117,0.18)",
  },
  analogThrottleZone: {
    position: "absolute",
    right: 3,
    top: 3,
    bottom: 3,
    width: "47%",
    borderRadius: 12,
    backgroundColor: "rgba(67,223,162,0.18)",
  },
  analogCenterMark: {
    position: "absolute",
    width: 2,
    top: 5,
    bottom: 5,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  analogKnob: {
    width: ANALOG_KNOB_SIZE,
    height: ANALOG_KNOB_SIZE,
    borderRadius: ANALOG_KNOB_SIZE / 2,
    backgroundColor: HUD.surface,
    borderWidth: 2,
    borderColor: "#FFF",
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.36,
    shadowRadius: 4,
  },
  analogKnobInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#00D084",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.72)",
  },
  controlsWaiting: { flex: 1, alignItems: "center", justifyContent: "center" },
  tutorialControlHighlight: {
    borderWidth: 2,
    borderColor: "#FFD60A",
    elevation: 12,
    shadowColor: "#FFD60A",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 8,
  },

  controlsWaitingText: {
    color: "rgba(255,255,255,0.28)",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
  },

  jumpArea: {
    position: "absolute",
    backgroundColor: "#fff",
    left: 40,
    bottom: 30,
    height: 90,
    width: 90,
    borderRadius: 45,
    zIndex: 30,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 5,
  },
  block: { position: "absolute", zIndex: 3 },
  miniGameBtn: {
    position: "absolute",
    width: 64,
    height: 64,
    backgroundColor: "#FFCC00",
    borderWidth: 4,
    borderColor: "#1C1C1E",
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999,
    elevation: 10,
    shadowColor: "#000",
    shadowOffset: { width: 2, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 3,
  },
  tutorialMiniGameBtn: {
    borderColor: "#FFFFFF",
    borderWidth: 5,
    elevation: 18,
    shadowOpacity: 0.75,
    shadowRadius: 9,
  },
  miniGameBtnText: { fontSize: 28 },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 20,
  },
  titleText: {
    fontSize: 48,
    fontWeight: "900",
    color: "#FFD700",
    textShadowColor: "#FF4500",
    textShadowOffset: { width: 3, height: 3 },
    textShadowRadius: 5,
  },
  nameTag: {
    position: "absolute",
    top: -65,
    alignSelf: "center",
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    paddingHorizontal: 5,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 80,
  },
  nameTagText: {
    color: "#000",
    fontWeight: "900",
    fontSize: 9,
    textTransform: "uppercase",
    textAlign: "center",
  },
  nameTagArrow: {
    position: "absolute",
    bottom: -8,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderLeftColor: "transparent",
    borderRightWidth: 8,
    borderRightColor: "transparent",
    borderTopWidth: 8,
    borderTopColor: "#00D084",
  },
  trafficLightContainer: {
    flexDirection: "row",
    position: "absolute",
    top: 60,
    gap: 20,
    backgroundColor: "#1C1C1E",
    padding: 20,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: "#333",
    elevation: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
  },
  light: {
    width: 40,
    height: 40,
    borderRadius: 30,
    borderWidth: 3,
    borderColor: "rgba(0,0,0,0.4)",
  },
  empHudBadge: {
    alignSelf: "flex-end",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(42, 14, 75, 0.94)",
    borderWidth: 1,
    borderColor: "#A96DFF",
  },
  empHudText: { color: "#BDFBFF", fontWeight: "900", fontSize: 11 },
  blindEffect: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgb(255, 255, 255)",
    zIndex: 15,
  },
});

/* ===========================================================================
 * ALPHA 9.1 — MAPA ONLINE (mesmo arquivo; o Mapa offline permanece isolado)
 * A AWS é a única fonte de: carros, pilotos, fase, cronômetro, física e ranking.
 * Não há bots nem física local; o Alpha 17 encaminha um relatório não verificado ao Firebase.
 * Cartas e colisões pertencem à AWS; animações são executadas localmente.
 * =========================================================================== */

type Alpha9Room = NonNullable<ReturnType<typeof getWildAlpha9Room>>;
type Alpha9Input = ReturnType<Alpha9Room["input"]>;
type Alpha9Phase = "waiting" | "countdown" | "racing" | "paused" | "finished";

type Alpha9Player = {
  sessionId: string;
  slot: number;
  carId: string;
  startX: number;
  connected: boolean;
  ready: boolean;
  rank: number;
  speed: number;
  x: number;
  y: number; // deslocamento vertical NEGATIVO = no ar; vem da AWS
  verticalVelocity: number;
  grounded: boolean;
  hitStunRemaining: number;
  nitroCharge: number; // vácuo 0..100%
  perfectStartHits: number;
  speedLevel: number;
  accelerationLevel: number;
  jumpPowerLevel: number;
  defenseLevel: number;
  maxLives: number;
  maxSpeed: number;
  acceleration: number;
  nitroCharges: number;
  nitroRemaining: number;
  nitroCooldown: number;
  slowRemaining: number;
  slowCooldown: number;
  boost: number;
  nitroPowerRemaining: number;
  nitroPowerCooldown: number;
  shieldCharges: number;
  shieldCooldown: number;
  /** Confirma que a AWS entregou os campos adicionados na Alpha 11. */
  battleSyncReady: boolean;
  deckSlot0: string;
  deckSlot1: string;
  deckSlot2: string;
  deckSlot3: string;
  lives: number;
  chainsRemaining: number;
  oilRemaining: number;
  hitInvulnerableRemaining: number;
  cardCooldowns: Record<string, number>;
  colorFront: string;
  colorBack: string;
  finishId: string;
  equipmentJson: string;
};

type Alpha15VisualState = {
  armorCharges: number;
  ghostRemaining: number;
  secondChanceReady: boolean;
  blindRemaining: number;
  tornadoRemaining: number;
  bubbleRemaining: number;
  magnetRemaining: number;
  chipsCollected: number;
};
type Alpha12Hazard = {
  id: string;
  kind: string;
  x: number;
  y: number;
  targetId: string;
  ownerId: string;
};
type WildLootType = "motor" | "spray" | "engrenagem" | "chips";
type WildLootDrop = {
  id: string;
  x: number;
  type: WildLootType;
  fromSessionId: string;
};
type WildLootWallet = Record<WildLootType, number>;
const EMPTY_WILD_LOOT: WildLootWallet = {
  motor: 0,
  spray: 0,
  engrenagem: 0,
  chips: 0,
};

/** Alpha 17.1: deduplicação do cliente por rodada; O ID OFICIAL vem da AWS. */
type Alpha17Round = {
  sequence: number;
  raceId: string;
  lastPhase: Alpha9Phase | null;
  reported: boolean;
};
const alpha17Rounds = new WeakMap<object, Alpha17Round>();
function alpha17Round(room: Alpha9Room, phase: Alpha9Phase): Alpha17Round {
  let current = alpha17Rounds.get(room);
  if (!current) {
    current = { sequence: 0, raceId: "", lastPhase: null, reported: false };
    alpha17Rounds.set(room, current);
  }
  const previous = current.lastPhase;
  const newCountdown =
    phase === "countdown" && previous !== "countdown" && previous !== "racing";
  const newRacing =
    phase === "racing" && (previous === "waiting" || previous === "finished");
  if (newCountdown || newRacing || (phase === "finished" && !current.raceId)) {
    current.sequence += 1;
    // Nunca criar ID de resultado no aparelho. Espera o recibo persistido da AWS.
    current.raceId = "";
    current.reported = false;
  }
  current.lastPhase = phase;
  return current;
}

type Alpha17Performance = {
  perfectStart: boolean;
  bestRank: number;
  worstRank: number;
  overtakes: number;
  lastRank: number;
  cardsUsed: number;
  offensiveCardsUsed: number;
  defensiveCardsUsed: number;
  uniqueCardsUsed: string[];
  uniqueOffensiveCardsUsed: string[];
  defenses: number;
};
function alpha17EmptyPerformance(): Alpha17Performance {
  return {
    perfectStart: false,
    bestRank: 999,
    worstRank: 1,
    overtakes: 0,
    lastRank: 0,
    cardsUsed: 0,
    offensiveCardsUsed: 0,
    defensiveCardsUsed: 0,
    uniqueCardsUsed: [],
    uniqueOffensiveCardsUsed: [],
    defenses: 0,
  };
}

const WILD_LOOT_ICONS: Record<WildLootType, string> = {
  motor: "🔧",
  spray: "🎨",
  engrenagem: "⚙️",
  chips: "🟣",
};
// Efeitos efêmeros são somente animações: nunca produzem dano no dispositivo.
type Alpha12VisualImpact = { id: number; kind: "bullet" | "tnt"; x: number };
function parseAlpha12Json<T>(text: unknown, fallback: T): T {
  if (typeof text !== "string" || text.length > 2048) return fallback;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as T)
      : fallback;
  } catch {
    return fallback;
  }
}

type Alpha9Race = {
  phase: Alpha9Phase;
  countdown: number;
  raceTime: number;
  finishDistance: number;
  winnerSessionId: string;
  finishReason: string;
  players: Alpha9Player[];
  hazards: Alpha12Hazard[];
};

type Alpha9ServerPlayer = Partial<Alpha9Player>;
type Alpha9ServerState = {
  racePhase?: Alpha9Phase;
  countdown?: number;
  raceTime?: number;
  finishDistance?: number;
  winnerSessionId?: string;
  finishReason?: string;
  players?: {
    forEach(
      callback: (player: Alpha9ServerPlayer, sessionId: string) => void,
    ): void;
  };
  hazards?: {
    forEach(
      callback: (
        hazard: {
          kind?: string;
          x?: number;
          y?: number;
          targetId?: string;
          ownerId?: string;
        },
        id: string,
      ) => void,
    ): void;
  };
};

function alpha9ReadRace(room: Alpha9Room): Alpha9Race {
  const state = room.state as unknown as Alpha9ServerState;
  const players: Alpha9Player[] = [];
  state?.players?.forEach((player, sessionId) => {
    players.push({
      sessionId,
      slot: Number(player.slot ?? 0),
      carId: String(player.carId ?? ""),
      startX: Number(player.startX ?? 0),
      connected: player.connected !== false,
      ready: player.ready === true,
      rank: Number(player.rank ?? 0),
      speed: Number(player.speed ?? 0),
      x: Number(player.x ?? 0),
      y: Number(player.y ?? 0),
      verticalVelocity: Number(player.verticalVelocity ?? 0),
      grounded: player.grounded !== false,
      hitStunRemaining: Number(player.hitStunRemaining ?? 0),
      nitroCharge: Number(player.nitroCharge ?? 0),
      perfectStartHits: Number(player.perfectStartHits ?? 0),
      speedLevel: Number(player.speedLevel ?? 1),
      accelerationLevel: Number(player.accelerationLevel ?? 1),
      jumpPowerLevel: Number(player.jumpPowerLevel ?? 1),
      defenseLevel: Number(player.defenseLevel ?? 1),
      maxLives: Number(player.maxLives ?? 5),
      maxSpeed: Number(player.maxSpeed ?? 0),
      acceleration: Number(player.acceleration ?? 0),
      nitroCharges: Number(player.nitroCharges ?? 0),
      nitroRemaining: Number(player.nitroRemaining ?? 0),
      nitroCooldown: Number(player.nitroCooldown ?? 0),
      slowRemaining: Number(player.slowRemaining ?? 0),
      slowCooldown: Number(player.slowCooldown ?? 0),
      boost: Number(player.boost ?? 0),
      nitroPowerRemaining: Number(player.nitroPowerRemaining ?? 0),
      nitroPowerCooldown: Number(player.nitroPowerCooldown ?? 0),
      shieldCharges: Number(player.shieldCharges ?? 0),
      shieldCooldown: Number(player.shieldCooldown ?? 0),
      battleSyncReady:
        typeof player.boost === "number" &&
        typeof player.nitroPowerCooldown === "number" &&
        typeof player.shieldCooldown === "number" &&
        typeof player.deckSlot0 === "string" &&
        typeof (player as any).lives === "number" &&
        typeof (player as any).equipmentJson === "string",
      deckSlot0: String(player.deckSlot0 ?? "slow_slow"),
      deckSlot1: String(player.deckSlot1 ?? "nitro_power"),
      deckSlot2: String(player.deckSlot2 ?? "shield"),
      deckSlot3: String(player.deckSlot3 ?? "bullet"),
      lives: Number((player as any).lives ?? 5),
      chainsRemaining: Number((player as any).chainsRemaining ?? 0),
      oilRemaining: Number((player as any).oilRemaining ?? 0),
      hitInvulnerableRemaining: Number(
        (player as any).hitInvulnerableRemaining ?? 0,
      ),
      cardCooldowns: parseAlpha12Json<Record<string, number>>(
        (player as any).cardCooldownsJson,
        {},
      ),
      colorFront: String((player as any).colorFront ?? "#FF3B30"),
      colorBack: String((player as any).colorBack ?? "#FF3B30"),
      finishId: String((player as any).finishId ?? "solid"),
      equipmentJson: String((player as any).equipmentJson ?? "{}"),
    });
  });
  const hazards: Alpha12Hazard[] = [];
  state?.hazards?.forEach((hazard, id) => {
    hazards.push({
      id,
      kind: String(hazard.kind ?? ""),
      x: Number(hazard.x ?? 0),
      y: Number(hazard.y ?? 0),
      targetId: String(hazard.targetId ?? ""),
      ownerId: String(hazard.ownerId ?? ""),
    });
  });
  // Slot identifica o jogador; a pista online tem uma única altura para todos.
  players.sort(
    (a, b) => a.slot - b.slot || a.sessionId.localeCompare(b.sessionId),
  );
  return {
    phase: state?.racePhase ?? "waiting",
    countdown: Number(state?.countdown ?? 0),
    raceTime: Number(state?.raceTime ?? 0),
    finishDistance: Number(state?.finishDistance ?? 6000),
    winnerSessionId: String(state?.winnerSessionId ?? ""),
    finishReason: String(state?.finishReason ?? ""),
    players,
    hazards,
  };
}

const ALPHA9_PHASE_TEXT: Record<Alpha9Phase, string> = {
  waiting: "AGUARDANDO JOGADORES",
  countdown: "LARGADA",
  racing: "CORRIDA ONLINE",
  paused: "PAUSADA PELA AWS",
  finished: "CORRIDA FINALIZADA",
};
const ALPHA9_COLORS = ["#00D084", "#FF6B35", "#5C86FF", "#F74AC8"];
const ALPHA9_PIXELS_PER_SERVER_UNIT = 0.34;
const ALPHA12_TEST_DECK: CardId[] = [
  "slow_slow",
  "nitro_power",
  "shield",
  "bullet",
];
const ALPHA12_ENABLED = new Set<string>([
  "slow_slow",
  "nitro_power",
  "shield",
  "bullet",
  "chains",
  "tnt",
  "oil_spit",
  "quick_repair",
  "emp_pulse",
  "swap",
  "magnet",
  "blind",
  "tornado",
  "bubble_lift",
  "armor",
  "ghost",
  "second_chance",
]);
// Custo oficial temporário das cartas novas definido no servidor Alpha 13.
// Custos provisórios do servidor Alpha 15 (não os custos antigos do offline).
const ALPHA13_COST: Record<string, number> = {
  quick_repair: 5,
  emp_pulse: 6,
  swap: 5,
  magnet: 4,
  blind: 4,
  tornado: 6,
  bubble_lift: 5,
  armor: 4,
  ghost: 5,
  second_chance: 6,
};

/* ===========================================================================
 * ALPHA 15.3 — VFX multiplayer. Estes componentes são 100% visuais.
 * Os eventos card-used / alpha15-sync / battle-hit chegam da AWS; o cliente
 * NÃO resolve alvo, dano, posição, colisão, gravidade ou duração de buffs.
 * =========================================================================== */
type Alpha153Cue = {
  id: number;
  sessionId: string;
  cardId: string;
  blocked?: boolean;
};
type Alpha153Tornado = {
  id: number;
  callerX: number;
  targetX: number;
  targetSessionId: string;
};
type Alpha153BubbleShot = {
  id: number;
  callerX: number;
  targetX: number;
  callerY: number;
  targetY: number;
  targetSessionId: string;
};
const ALPHA153_BUBBLE_TRAVEL_MS = 680;
// ALPHA 16.4 — uma única faixa visual compartilhada pelo carro e projéteis.
// O box do carro termina em groundY e tem PLAYER_SIZE de altura. O meio da
// carroceria fica a meia altura, sem tocar no chão. Apenas VISUAL; a AWS
// determina a trajetória, os alvos, os hits e o efeito físico.
const ONLINE_PROJECTILE_CENTER_ABOVE_GROUND = PLAYER_SIZE / 2;
const ONLINE_BUBBLE_VISUAL_SIZE = 42;
const ALPHA153_EMP_VISUAL_MS = 2000; // 120 frames / 60 FPS no offline.
type Alpha153SwapHold = { beforeX: number; afterX: number; released: boolean };

const ALPHA153_CARD_GLYPHS: Record<string, { icon: string; tint: string }> = {
  swap: { icon: "🔄", tint: "#FF5DA2" },
  chains: { icon: "⛓️", tint: "#C0C8D4" },
  motor: { icon: "🔧", tint: "#ACD9F9" },
  spray: { icon: "🎨", tint: "#FF9FC8" },
  engrenagem: { icon: "⚙️", tint: "#F0D96B" },
  bullet: { icon: "🚀", tint: "#FF754D" },
  tnt: { icon: "💥", tint: "#FF623D" },
  oil_spit: { icon: "🛢️", tint: "#535353" },
  slow_slow: { icon: "🐌", tint: "#E9D56A" },
  nitro_power: { icon: "⚡", tint: "#36E6FF" },
  shield: { icon: "🛡️", tint: "#62BFFF" },
  quick_repair: { icon: "🔧", tint: "#64DD88" },
  emp_pulse: { icon: "⚡", tint: "#B983FF" },
  magnet: { icon: "🧲", tint: "#F56969" },
  blind: { icon: "☀️", tint: "#FFEAC4" },
  tornado: { icon: "🌪️", tint: "#9DE0FF" },
  bubble_lift: { icon: "🫧", tint: "#8BE4FF" },
  armor: { icon: "🦾", tint: "#FFCC6A" },
  ghost: { icon: "👻", tint: "#C4B0FF" },
  second_chance: { icon: "❤️", tint: "#FF7190" },
  chips: { icon: "🟣", tint: "#D0A1FF" },
};

function Alpha153CardBurst({
  cardId,
  blocked = false,
}: {
  cardId: string;
  blocked?: boolean;
}) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.timing(anim, {
        toValue: 1,
        duration: 230,
        useNativeDriver: true,
      }),
      Animated.timing(anim, {
        toValue: 2,
        duration: 560,
        useNativeDriver: true,
      }),
    ]).start();
    return () => anim.stopAnimation();
  }, [anim]);
  const config = ALPHA153_CARD_GLYPHS[cardId] ?? {
    icon: "✨",
    tint: "#FFFFFF",
  };
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        onlineMapStyles.alpha153Burst,
        {
          borderColor: blocked ? "#71C8FF" : config.tint,
          opacity: anim.interpolate({
            inputRange: [0, 0.4, 1, 2],
            outputRange: [0, 1, 1, 0],
          }),
          transform: [
            {
              translateY: anim.interpolate({
                inputRange: [0, 2],
                outputRange: [4, -32],
              }),
            },
            {
              scale: anim.interpolate({
                inputRange: [0, 1, 2],
                outputRange: [0.45, 1.23, 1.8],
              }),
            },
          ],
        },
      ]}
    >
      <Text style={onlineMapStyles.alpha153BurstIcon}>
        {blocked ? "🛡️" : config.icon}
      </Text>
    </Animated.View>
  );
}

function Alpha153BubbleTravel({
  distance,
  heightDifference,
}: {
  distance: number;
  heightDifference: number;
}) {
  const travel = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(travel, {
      toValue: 1,
      duration: ALPHA153_BUBBLE_TRAVEL_MS,
      useNativeDriver: true,
    }).start();
    return () => travel.stopAnimation();
  }, [travel]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        width: ONLINE_BUBBLE_VISUAL_SIZE,
        height: ONLINE_BUBBLE_VISUAL_SIZE,
        transform: [
          {
            translateX: travel.interpolate({
              inputRange: [0, 1],
              outputRange: [0, distance],
            }),
          },
          // Se o rival estava saltando ao disparar, a bolha procura a altura dele.
          // Não muda a colisão nem inicia o efeito de levitação localmente.
          {
            translateY: travel.interpolate({
              inputRange: [0, 1],
              outputRange: [0, heightDifference],
            }),
          },
        ],
      }}
    >
      <BubbleLiftVisual variant="travel" x={0} y={0} size={40} />
    </Animated.View>
  );
}

// O servidor determina a trajetória X e a colisão. Esta curvatura é apenas
// apresentação (o GuidedBulletEffect offline controla alvos e não pode rodar
// como simulador paralelo dentro do multiplayer).
function Alpha153BulletFlight({
  x,
  y,
  targetX,
}: {
  x: number;
  y: number;
  targetX?: number;
}) {
  const angle = typeof targetX === "number" ? (targetX >= x ? -8 : 8) : 0;
  // A posição Y da AWS já segue o alvo; não acrescentar os antigos -17px
  // de oscilação, que faziam o míssil passar por cima da carroceria.
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", zIndex: 12, left: x, top: y - 8 }}
    >
      <GuidedBulletVisual x={0} y={0} angle={angle} />
    </View>
  );
}

function OnlineAlpha9Mapa() {
  const router = useRouter();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ mapId?: string; skyTheme?: string }>();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const groundY =
    screenHeight - (BOTTOM_HUD_HEIGHT + BOTTOM_HUD_BOTTOM + TRACK_TO_HUD_GAP);
  // Um único chão, sem grade falsa: as coordenadas iniciais são definidas
  // pelo Schema da AWS e lidas diretamente de player.x (inclusive no countdown).
  const onlineCarWidth = Math.round(
    Math.max(112, Math.min(150, screenHeight * 0.37)),
  );
  const {
    selectedCar,
    selectedColorFront,
    selectedColorBack,
    selectedFinishId,
    selectedEquipment,
  } = useCarSelection();

  // O laboratório transferiu a própria Room. NÃO conectar/join novamente aqui.
  const roomRef = useRef<Alpha9Room | null>(getWildAlpha9Room());
  const [race, setRace] = useState<Alpha9Race | null>(null);
  const [onlineTrackLaidOut, setOnlineTrackLaidOut] = useState(false);
  const [onlineEntry, setOnlineEntry] = useState<{
    stage: "idle" | "countdown" | "loading";
    epoch: number;
    loadedSessions: string[];
  }>({ stage: "idle", epoch: 0, loadedSessions: [] });
  const [dropped, setDropped] = useState(false);
  const [problem, setProblem] = useState("");
  const [ping, setPing] = useState<number | null>(null);
  // ALPHA 14: diagnóstico de correções efetivamente aplicadas na AWS.
  const [serverPhysicsWarnings, setServerPhysicsWarnings] = useState(0);
  const [serverBuild, setServerBuild] = useState<string | null>(null);
  const [alpha15Visual, setAlpha15Visual] = useState<
    Record<string, Alpha15VisualState>
  >({});
  // Recursos do Alpha 15.3.2, enviados pela AWS (não representam saldo Firebase).
  const [wildLootDrops, setWildLootDrops] = useState<WildLootDrop[]>([]);
  const [wildLootWallets, setWildLootWallets] = useState<
    Record<string, WildLootWallet>
  >({});

  // As carteiras são confirmadas pelo servidor e congeladas no fim da corrida.
  const alpha17PerformanceRef = useRef<Alpha17Performance>(
    alpha17EmptyPerformance(),
  );
  const alpha17LastRaceIdRef = useRef("");
  const alpha17FinishLockRef = useRef(false);
  const [alpha17FinishStatus, setAlpha17FinishStatus] = useState("");
  const [alpha17SyncFailed, setAlpha17SyncFailed] = useState(false);
  const [alpha17Retry, setAlpha17Retry] = useState(0);

  const swapVisualResetRef = useRef(false);
  const [onlineSwapLocked, setOnlineSwapLocked] = useState(false);
  const swapLockSequence = useRef(0);
  const onlineSwapLockedRef = useRef(false);
  const clearOnlineSwapLock = () => {
    ++swapLockSequence.current;
    onlineSwapLockedRef.current = false;
    setOnlineSwapLocked(false);
  };
  // Mantém os carros na posição anterior até encolherem: não adia a física da AWS.
  const swapVisualHoldRef = useRef(new Map<string, Alpha153SwapHold>());
  // Eventos de disparo curtos (cast) e efeitos maiores (Tornado/Bubble).
  const [alpha153Cues, setAlpha153Cues] = useState<Alpha153Cue[]>([]);
  const [alpha153Tornados, setAlpha153Tornados] = useState<Alpha153Tornado[]>(
    [],
  );
  const [alpha153Bubbles, setAlpha153Bubbles] = useState<Alpha153BubbleShot[]>(
    [],
  );
  const [alpha153BubbleInFlight, setAlpha153BubbleInFlight] = useState<
    string[]
  >([]);
  const alpha153BubbleAtRef = useRef(new Map<string, number>());
  const alpha153Seq = useRef(0);
  const alpha153Timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const alpha153StatesRef = useRef<Record<string, Alpha15VisualState>>({});
  const alpha153LiftAtRef = useRef(new Map<string, number>());
  const alpha153TornadoAtRef = useRef(new Map<string, number>());
  const alpha153TornadoHitIdsRef = useRef(new Set<number>());
  const [isLeaving, setIsLeaving] = useState(false);
  const [cardPending, setCardPending] = useState(false);
  const [visualImpacts, setVisualImpacts] = useState<Alpha12VisualImpact[]>([]);
  const { events: onlineImpactEvents, emit: emitOnlineImpact, clear: clearOnlineImpacts } = useRaceImpactEvents();
  const [onlineDefenseVisuals, setOnlineDefenseVisuals] = useState<
    Record<string, DefenseVisualEvent>
  >({});
  const onlineDefenseVisualSeq = useRef(0);
  const [empVisualTarget, setEmpVisualTarget] = useState<string | null>(null);
  const empVisualTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visualImpactSeq = useRef(0);
  const visualImpactTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  // Animações puramente cosméticas, uma por carro e reutilizadas em cada impacto.
  // NÃO alteram x/speed/vida autoritativos da AWS.
  const hitVisualsRef = useRef(
    new Map<
      string,
      {
        lift: Animated.Value;
        rotate: Animated.Value;
        sway: Animated.Value;
        swapScale: Animated.Value;
      }
    >(),
  );
  const raceSnapshotRef = useRef<Alpha9Race | null>(null);
  // Alpha 15.3 — semáforo sincronizado ao countdown do Schema na AWS.
  const [onlineStartGoVisible, setOnlineStartGoVisible] = useState(false);
  const lastOnlineStartPhaseRef = useRef<Alpha9Phase | null>(null);
  const lastOnlineTrafficStepRef = useRef<number | null>(null);
  const onlineRaceMusicPlayingRef = useRef(false);
  const onlineGoHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  // Largada online: reutiliza os bipes e a música do offline, mas não inicia
  // a corrida no celular. O estado/countdown/GO continuam autoritativos da AWS.
  const { playCardSfx, playBeep, playMusic, pauseMusic } =
    useContext(AudioContext);
  const cardPendingRef = useRef(false);
  const cardRequestSeqRef = useRef(0);
  const cardAckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);
  const droppedRef = useRef(false);
  const phaseRef = useRef<Alpha9Phase>("waiting");
  const inputRef = useRef<Alpha9Input | null>(null);
  const driveRef = useRef(0);
  const stickWidthRef = useRef(0);
  const stickInitialXRef = useRef(0);
  const stickXRef = useRef(0);
  const stickX = useRef(new Animated.Value(0)).current;
  const positionsRef = useRef<Record<string, Animated.Value>>({});
  const verticalPositionsRef = useRef<Record<string, Animated.Value>>({});
  const onlineAirborneRef = useRef(new Map<string, boolean>());
  // Os raios da largada são disparados pela AWS, nunca pela animação do semáforo.
  const [onlineTappedSteps, setOnlineTappedSteps] = useState<number[]>([]);
  const onlineTapRequestsRef = useRef(new Set<number>());
  const startXRef = useRef<Record<string, number>>({});
  const relativeXRef = useRef<
    Record<string, ReturnType<typeof Animated.multiply>>
  >({});
  const lastRosterLogRef = useRef("");
  const smoothingRef = useRef(new WildPositionSmoother());
  // ALPHA 14: a camada visual nunca deve receber números não finitos da rede.
  // O checkpoint é APENAS visual: autoridade da corrida permanece no WildServer.
  const lastFinitePlayersRef = useRef(
    new Map<string, { x: number; speed: number }>(),
  );
  const lastSnapshotPhaseRef = useRef<Alpha9Phase | null>(null);
  const mapWarningAtRef = useRef(new Map<string, number>());
  const sceneryTravel = useRef(new Animated.Value(0)).current;
  const inputTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const visualTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pingTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pings = useRef(new Map<number, number>());
  const pingSequence = useRef(0);
  const mySessionId = roomRef.current?.sessionId ?? "";

  // Nó Animated por sessionId: o visual é atualizado a 30 Hz sem 30 renders/seg.
  const positionValue = (sessionId: string, initialX = 0) => {
    if (!positionsRef.current[sessionId]) {
      positionsRef.current[sessionId] = new Animated.Value(initialX);
    }
    return positionsRef.current[sessionId];
  };

  // Cache do Animated.Node: não recriar a árvore de animações a cada snapshot.
  const verticalPositionValue = (sessionId: string, serverY = 0) => {
    if (!verticalPositionsRef.current[sessionId]) {
      verticalPositionsRef.current[sessionId] = new Animated.Value(
        Number.isFinite(serverY) ? serverY : 0,
      );
    }
    return verticalPositionsRef.current[sessionId];
  };

  const relativePositionValue = (sessionId: string, sessionX: number) => {
    if (!relativeXRef.current[sessionId]) {
      relativeXRef.current[sessionId] = Animated.multiply(
        Animated.subtract(
          positionValue(sessionId, sessionX),
          positionValue(mySessionId || "_waiting"),
        ),
        ALPHA9_PIXELS_PER_SERVER_UNIT,
      );
    }
    return relativeXRef.current[sessionId];
  };

  // O servidor já envia player.x. NÃO aplicar deslocamentos de largada por slot:
  // eles simulam uma ultrapassagem ao desaparecerem no GO e não representam física.
  // A câmera segue o jogador local e a posição relativa vem exclusivamente da AWS.

  // A AWS diz quando houve impacto; este método só adiciona o efeito gráfico.
  const showVisualImpact = (kind: "bullet" | "tnt", worldX: number) => {
    if (!Number.isFinite(worldX)) return;
    const id = ++visualImpactSeq.current;
    setVisualImpacts((current) => [
      ...current.slice(-5),
      { id, kind, x: worldX },
    ]);
    const timer = setTimeout(() => {
      visualImpactTimers.current.delete(timer);
      if (mountedRef.current)
        setVisualImpacts((current) =>
          current.filter((effect) => effect.id !== id),
        );
    }, 650);
    visualImpactTimers.current.add(timer);
  };

  // Feedback de uso de cartas não cobre mais a pista; estado e bloqueio ficam no HUD.
  // Os diagnósticos permanecem disponíveis no console Metro/browser.
  const showCardFeedback = (message: string) => {
    console.log("[WILD CARD FEEDBACK]", message);
  };

  // Mantemos um teto para efeitos/temporizadores, inclusive numa partida com spam.
  const queueAlpha153Timer = (callback: () => void, ms: number) => {
    const timer = setTimeout(() => {
      alpha153Timers.current.delete(timer);
      if (mountedRef.current) callback();
    }, ms);
    alpha153Timers.current.add(timer);
  };
  const queueAlpha153Cue = (
    sessionId: string,
    cardId: string,
    blocked = false,
  ) => {
    if (!sessionId || !mountedRef.current) return;
    const id = ++alpha153Seq.current;
    setAlpha153Cues((prev) => [
      ...prev.slice(-17),
      { id, sessionId, cardId, blocked },
    ]);
    queueAlpha153Timer(
      () => setAlpha153Cues((prev) => prev.filter((fx) => fx.id !== id)),
      900,
    );
  };
  const queueAlpha153Bubble = (
    callerX: number,
    targetX: number,
    callerY: number,
    targetY: number,
    targetSessionId: string,
    onArrival: () => void,
  ) => {
    if (
      ![callerX, targetX, callerY, targetY].every(Number.isFinite) ||
      !targetSessionId
    )
      return;
    alpha153BubbleAtRef.current.set(targetSessionId, Date.now());
    const id = ++alpha153Seq.current;
    setAlpha153Bubbles((prev) => [
      ...prev.slice(-5),
      { id, callerX, targetX, callerY, targetY, targetSessionId },
    ]);
    // O efeito de aprisionamento/levitação só começa quando a arte chega ao alvo.
    setAlpha153BubbleInFlight((prev) => [
      ...new Set([...prev, targetSessionId]),
    ]);
    queueAlpha153Timer(() => {
      setAlpha153Bubbles((prev) => prev.filter((fx) => fx.id !== id));
      setAlpha153BubbleInFlight((prev) =>
        prev.filter((sessionId) => sessionId !== targetSessionId),
      );
      onArrival();
    }, ALPHA153_BUBBLE_TRAVEL_MS);
  };
  const queueAlpha153Tornado = (
    callerX: number,
    targetX: number,
    targetSessionId: string,
  ) => {
    if (
      !targetSessionId ||
      !Number.isFinite(callerX) ||
      !Number.isFinite(targetX)
    )
      return;
    const now = Date.now();
    if (now - (alpha153TornadoAtRef.current.get(targetSessionId) ?? 0) < 1400)
      return;
    alpha153TornadoAtRef.current.set(targetSessionId, now);
    const id = ++alpha153Seq.current;
    setAlpha153Tornados((prev) => [
      ...prev.slice(-3),
      { id, callerX, targetX, targetSessionId },
    ]);
    // Fallback se o componente for desmontado, interrompido ou não chamar onComplete.
    queueAlpha153Timer(
      () => setAlpha153Tornados((prev) => prev.filter((fx) => fx.id !== id)),
      3300,
    );
  };

  const getHitVisual = (sessionId: string) => {
    let visual = hitVisualsRef.current.get(sessionId);
    if (!visual) {
      visual = {
        lift: new Animated.Value(0),
        rotate: new Animated.Value(0),
        sway: new Animated.Value(0),
        swapScale: new Animated.Value(1),
      };
      hitVisualsRef.current.set(sessionId, visual);
    }
    return visual;
  };

  const animateHit = (sessionId: string, kind: string) => {
    if (!sessionId || !mountedRef.current) return;
    const visual = getHitVisual(sessionId);
    // O óleo não causa perda de vida: derrapa/oscila, sem voo nem giro completo.
    if (kind === "oil_spit") {
      visual.sway.stopAnimation();
      visual.sway.setValue(0);
      Animated.sequence([
        Animated.timing(visual.sway, {
          toValue: 1,
          duration: 130,
          useNativeDriver: true,
        }),
        Animated.timing(visual.sway, {
          toValue: -1,
          duration: 170,
          useNativeDriver: true,
        }),
        Animated.timing(visual.sway, {
          toValue: 1,
          duration: 190,
          useNativeDriver: true,
        }),
        Animated.timing(visual.sway, {
          toValue: -0.5,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(visual.sway, {
          toValue: 0,
          duration: 160,
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }
    if (kind === "bubble_lift") return; // Bubble física (Y) só do Schema da AWS.
    if (kind !== "tornado" && kind !== "bullet" && kind !== "tnt") return;
    // A altura é SEMPRE player.y da AWS. Somente ângulo replica o offline:
    // isStunned gira 35 graus/frame (~2100 graus/s a 60fps).
    const now = Date.now();
    if (now - (alpha153LiftAtRef.current.get(sessionId) ?? 0) < 180) return;
    alpha153LiftAtRef.current.set(sessionId, now);
    visual.rotate.stopAnimation();
    visual.rotate.setValue(0);
    const angle = kind === "tornado" ? 1080 : kind === "tnt" ? 1440 : 900;
    const duration = kind === "tornado" ? 1050 : kind === "tnt" ? 1280 : 850;
    Animated.timing(visual.rotate, {
      toValue: angle,
      duration,
      useNativeDriver: true,
    }).start();
  };

  const animateAlpha153Swap = (
    sourceSessionId: string,
    targetSessionId: string,
    casterX?: number,
    targetX?: number,
    sourceBeforeX?: number,
    targetBeforeX?: number,
  ) => {
    const lockSequence = ++swapLockSequence.current;
    if (phaseRef.current === "racing") {
      onlineSwapLockedRef.current = true;
      setOnlineSwapLocked(true);
    }
    const snapshot = raceSnapshotRef.current;
    const beforeSource = snapshot?.players.find(
      (p) => p.sessionId === sourceSessionId,
    );
    const beforeTarget = snapshot?.players.find(
      (p) => p.sessionId === targetSessionId,
    );
    // alpha15-swap traz as coordenadas NOVAS, validadas pela AWS.
    const transitions = [
      {
        sessionId: sourceSessionId,
        before: sourceBeforeX ?? beforeSource?.x,
        after: casterX,
      },
      {
        sessionId: targetSessionId,
        before: targetBeforeX ?? beforeTarget?.x,
        after: targetX,
      },
    ];
    for (const { sessionId, before, after } of transitions) {
      if (!sessionId) continue;
      if (Number.isFinite(before) && Number.isFinite(after)) {
        swapVisualHoldRef.current.set(sessionId, {
          beforeX: before as number,
          afterX: after as number,
          released: false,
        });
        positionValue(sessionId, before as number).setValue(before as number);
      }
      const scale = getHitVisual(sessionId).swapScale;
      scale.stopAnimation();
      scale.setValue(1);
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 0.1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 280,
          useNativeDriver: true,
        }),
      ]).start();
    }
    // Antes deste momento, os carros continuam nas coordenadas antigas na tela,
    // mesmo se o Schema já publicou a troca. O servidor NUNCA espera este timer.
    queueAlpha153Timer(() => {
      for (const { sessionId } of transitions) {
        const hold = swapVisualHoldRef.current.get(sessionId);
        if (hold) {
          hold.released = true;
          positionValue(sessionId).setValue(hold.afterX);
        }
      }
      swapVisualResetRef.current = true;
    }, 220);
    queueAlpha153Timer(() => {
      transitions.forEach(({ sessionId }) =>
        swapVisualHoldRef.current.delete(sessionId),
      );
      if (swapLockSequence.current === lockSequence) clearOnlineSwapLock();
      // Evita voltar aos samples pré-Swap do interpolador após liberar o hold.
      const latest = raceSnapshotRef.current;
      if (latest) {
        smoothingRef.current.ingest(latest.players, latest.phase, true);
        latest.players.forEach((player) =>
          positionValue(player.sessionId).setValue(player.x),
        );
      }
    }, 540);
  };

  const clearCardPending = () => {
    cardPendingRef.current = false;
    setCardPending(false);
    if (cardAckTimerRef.current) clearTimeout(cardAckTimerRef.current);
    cardAckTimerRef.current = null;
  };

  const resetStick = () => {
    driveRef.current = 0;
    stickInitialXRef.current = 0;
    stickXRef.current = 0;
    stickX.setValue(0);
  };

  const setStick = (nextX: number) => {
    const limit = Math.max(0, (stickWidthRef.current - ANALOG_KNOB_SIZE) / 2);
    const bounded = Math.max(-limit, Math.min(limit, nextX));
    stickXRef.current = bounded;
    stickX.setValue(bounded);
    const rawDrive = limit > 0 ? bounded / limit : 0;
    driveRef.current = Math.abs(rawDrive) < ANALOG_DEAD_ZONE ? 0 : rawDrive;
  };

  // PanResponder monta uma vez; só lê refs, evitando closures de race antigas.
  const stickResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        stickInitialXRef.current = stickXRef.current;
      },
      onPanResponderMove: (_, gesture) => {
        if (phaseRef.current !== "racing" || droppedRef.current) return;
        setStick(stickInitialXRef.current + gesture.dx);
      },
      onPanResponderRelease: resetStick,
      onPanResponderTerminate: resetStick,
      onPanResponderTerminationRequest: () => true,
    }),
  ).current;

  const stopSenders = () => {
    if (inputTimer.current) clearInterval(inputTimer.current);
    if (visualTimer.current) clearInterval(visualTimer.current);
    if (pingTimer.current) clearInterval(pingTimer.current);
    inputTimer.current = null;
    visualTimer.current = null;
    pingTimer.current = null;
    inputRef.current = null;
    pings.current.clear();
    resetStick();
    clearCardPending();
  };

  useEffect(() => {
    mountedRef.current = true;
    clearOnlineSwapLock();
    clearOnlineImpacts();
    const room = roomRef.current;
    if (!room) {
      setProblem(t("onlineMap.notTransferred"));
      return () => {
        mountedRef.current = false;
      };
    }

    const subscriptions: Array<() => void> = [];
    const collectCleanup = (registration: unknown) => {
      if (typeof registration === "function") {
        subscriptions.push(registration as () => void);
      } else if (
        registration &&
        typeof (registration as { remove?: () => void }).remove === "function"
      ) {
        subscriptions.push(() =>
          (registration as { remove: () => void }).remove(),
        );
      }
    };

    const applySnapshot = (hardReset = false) => {
      if (!mountedRef.current || roomRef.current !== room) return;
      const snapshot = alpha9ReadRace(room);
      // Reinicialização VISUAL autorizada só ao entrar/retomar a sala ou
      // quando a AWS muda de "finished" para "waiting" (revanche legítima).
      const newRace =
        lastSnapshotPhaseRef.current === "finished" &&
        snapshot.phase === "waiting";
      if (newRace) {
        clearOnlineImpacts();
        setAlpha15Visual({});
        alpha153StatesRef.current = {};
        alpha153LiftAtRef.current.clear();
        onlineAirborneRef.current.clear();
        alpha153TornadoAtRef.current.clear();
        alpha153TornadoHitIdsRef.current.clear();
        alpha153BubbleAtRef.current.clear();
        onlineTapRequestsRef.current.clear();
        setOnlineTappedSteps([]);
        swapVisualHoldRef.current.clear();
        setAlpha153BubbleInFlight([]);
        setAlpha153Cues([]);
        setAlpha153Tornados([]);
        setAlpha153Bubbles([]);
        lastFinitePlayersRef.current.clear();
        mapWarningAtRef.current.clear();
      }
      lastSnapshotPhaseRef.current = snapshot.phase;

      const round = alpha17Round(room, snapshot.phase);
      if (
        newRace ||
        (round.raceId && alpha17LastRaceIdRef.current !== round.raceId)
      ) {
        alpha17PerformanceRef.current = alpha17EmptyPerformance();
        alpha17FinishLockRef.current = false;
        alpha17LastRaceIdRef.current = round.raceId;
        setAlpha17FinishStatus("");
        setWildLootWallets({});
      }
      const self = snapshot.players.find((p) => p.sessionId === room.sessionId);
      if (
        self &&
        (snapshot.phase === "countdown" ||
          snapshot.phase === "racing" ||
          snapshot.phase === "finished")
      ) {
        const rank = self.rank;
        if (
          Number.isInteger(rank) &&
          rank >= 1 &&
          rank <= snapshot.players.length
        ) {
          const perf = alpha17PerformanceRef.current;
          perf.bestRank = Math.min(perf.bestRank, rank);
          perf.worstRank = Math.max(perf.worstRank, rank);
          if (
            perf.lastRank > 0 &&
            rank < perf.lastRank &&
            snapshot.phase === "racing"
          ) {
            perf.overtakes += perf.lastRank - rank;
          }
          perf.lastRank = rank;
        }
      }
      const visualHardReset =
        hardReset || newRace || swapVisualResetRef.current;
      if (swapVisualResetRef.current) {
        lastFinitePlayersRef.current.clear();
        swapVisualResetRef.current = false;
      }

      const warnSnapshot = (
        sessionId: string,
        reason: string,
        extra: Record<string, unknown>,
      ) => {
        const key = `${sessionId}:${reason}`;
        const now = Date.now();
        if (now - (mapWarningAtRef.current.get(key) ?? 0) < 1000) return;
        mapWarningAtRef.current.set(key, now);
        console.warn("[WILD MAP ALPHA 14]", {
          sessionId,
          reason,
          phase: snapshot.phase,
          ...extra,
        });
      };
      // Protegemos o React Native/Animated de NaN e Infinity; regressões FINITAS
      // são sinalizadas, não ocultadas, para expor problemas reais do servidor.
      for (const player of snapshot.players) {
        const last = lastFinitePlayersRef.current.get(player.sessionId);
        const rawX = player.x;
        const rawSpeed = player.speed;
        if (!Number.isFinite(player.startX)) player.startX = 0;
        if (!Number.isFinite(player.maxSpeed)) player.maxSpeed = 0;
        if (!Number.isFinite(player.acceleration)) player.acceleration = 0;
        if (!Number.isFinite(rawX) || !Number.isFinite(rawSpeed)) {
          warnSnapshot(player.sessionId, "nonfinite-snapshot", {
            x: rawX,
            speed: rawSpeed,
          });
        }
        player.x = Number.isFinite(rawX) ? rawX : (last?.x ?? player.startX);
        player.speed = Number.isFinite(rawSpeed)
          ? Math.max(0, rawSpeed)
          : (last?.speed ?? 0);
        player.y = Number.isFinite(player.y)
          ? Math.max(-1100, Math.min(0, player.y))
          : 0;
        verticalPositionValue(player.sessionId, player.y).setValue(player.y);
        const wasAirborne =
          onlineAirborneRef.current.get(player.sessionId) === true;
        const isAirborne = !player.grounded;
        if (wasAirborne && !isAirborne) {
          const v = getHitVisual(player.sessionId);
          v.rotate.stopAnimation();
          v.rotate.setValue(0);
        }
        onlineAirborneRef.current.set(player.sessionId, isAirborne);
        // Uma posição abaixo do grid inicial pode zerar o parallax do player.
        // Não alterar x/startX aqui: corrigir isto SOMENTE no servidor autoritativo.
        if (snapshot.phase === "racing" && player.x + 0.5 < player.startX) {
          warnSnapshot(player.sessionId, "below-start-grid", {
            x: player.x,
            startX: player.startX,
          });
        }
        if (
          snapshot.phase === "racing" &&
          last &&
          player.x + 0.5 < last.x &&
          !swapVisualHoldRef.current.has(player.sessionId)
        ) {
          warnSnapshot(player.sessionId, "server-position-regression", {
            previousX: last.x,
            receivedX: player.x,
          });
        }
        lastFinitePlayersRef.current.set(player.sessionId, {
          x: player.x,
          speed: player.speed,
        });
      }
      snapshot.hazards = snapshot.hazards.filter((hazard) =>
        Number.isFinite(hazard.x),
      );
      raceSnapshotRef.current = snapshot;
      phaseRef.current = snapshot.phase;
      if (snapshot.phase !== "racing" && onlineSwapLockedRef.current) {
        clearOnlineSwapLock();
      }
      // O ACK 'card-result' remove o pending; o snapshot nao confirma uma
      // carta especifica se duas ações chegam quase simultaneamente.
      if (snapshot.phase !== "racing" && cardPendingRef.current)
        clearCardPending();
      startXRef.current = Object.fromEntries(
        snapshot.players.map((p) => [p.sessionId, p.startX]),
      );
      if (snapshot.phase !== "racing" && driveRef.current !== 0) resetStick();
      const rosterKey = snapshot.players
        .map(
          (player) =>
            `${player.sessionId}:${player.slot}:${player.carId}:${player.startX}`,
        )
        .join("|");
      if (lastRosterLogRef.current !== rosterKey) {
        lastRosterLogRef.current = rosterKey;
        console.log(
          "[WILD MAPA ALPHA 9] Carros confirmados pela AWS:",
          snapshot.players.map((player) => ({
            sessionId: player.sessionId,
            slot: player.slot,
            carId: player.carId,
            startX: player.startX,
            local: player.sessionId === room.sessionId,
            // ALPHA 16.4: medição da garagem validada pela AWS, sem dados pessoais.
            speedLevel: player.speedLevel,
            accelerationLevel: player.accelerationLevel,
            jumpPowerLevel: player.jumpPowerLevel,
            defenseLevel: player.defenseLevel,
            maxSpeed: player.maxSpeed,
            acceleration: player.acceleration,
            maxLives: player.maxLives,
          })),
        );
      }
      smoothingRef.current.ingest(
        snapshot.players,
        snapshot.phase,
        visualHardReset,
      );
      for (const player of snapshot.players)
        positionValue(player.sessionId, player.x);
      if (visualHardReset) {
        const firstFrame = smoothingRef.current.frame(Date.now());
        snapshot.players.forEach((player) => {
          const candidate = firstFrame[player.sessionId];
          const hold = swapVisualHoldRef.current.get(player.sessionId);
          if (!hold)
            positionValue(player.sessionId, player.x).setValue(
              Number.isFinite(candidate) ? candidate : player.x,
            );
        });
      }
      setRace(snapshot);
    };

    const startSenders = () => {
      stopSenders();
      try {
        const input = room.input();
        if (!input) throw new Error(t("onlineMap.inputMissing"));
        inputRef.current = input;
      } catch (error) {
        if (mountedRef.current)
          setProblem(t("onlineMap.inputError", { error: String(error) }));
        return;
      }

      let inputErrorReported = false;
      inputTimer.current = setInterval(() => {
        if (roomRef.current !== room || droppedRef.current || !inputRef.current)
          return;
        // Somente o comando. x, velocidade e física são exclusivamente da AWS.
        const drive = phaseRef.current === "racing" ? driveRef.current : 0;
        try {
          inputRef.current.data.drive = drive;
          inputRef.current.send();
          inputErrorReported = false;
        } catch (error) {
          if (!inputErrorReported)
            console.warn("[WILD MAPA ALPHA 9] Falha no input:", error);
          inputErrorReported = true;
        }
      }, 1000 / 30);

      visualTimer.current = setInterval(() => {
        if (
          !mountedRef.current ||
          roomRef.current !== room ||
          droppedRef.current
        )
          return;
        const frame = smoothingRef.current.frame(Date.now());
        for (const [sessionId, x] of Object.entries(frame)) {
          // Animated.Value.setValue(NaN) pode corromper toda a árvore visual.
          const hold = swapVisualHoldRef.current.get(sessionId);
          if (hold)
            positionValue(sessionId).setValue(
              hold.released ? hold.afterX : hold.beforeX,
            );
          else if (Number.isFinite(x)) positionValue(sessionId, x).setValue(x);
        }
        const ownHold = swapVisualHoldRef.current.get(room.sessionId);
        const me = ownHold
          ? ownHold.released
            ? ownHold.afterX
            : ownHold.beforeX
          : frame[room.sessionId];
        if (Number.isFinite(me)) {
          const myStartX = startXRef.current[room.sessionId] ?? 0;
          sceneryTravel.setValue(
            Math.max(0, me - myStartX) * ONLINE_SCENARIO_TRAVEL_SCALE,
          );
        }
      }, 1000 / 30);

      pingTimer.current = setInterval(() => {
        if (roomRef.current !== room || droppedRef.current) return;
        const now = Date.now();
        for (const [seq, when] of pings.current) {
          if (now - when > 10000) pings.current.delete(seq);
        }
        const seq = ++pingSequence.current;
        try {
          room.send("ping-check", { seq });
          pings.current.set(seq, now);
        } catch (error) {
          console.warn("[WILD MAPA ALPHA 9] Ping indisponível:", error);
        }
      }, 2000);
    };

    // A configuração de reconexão é a mesma do laboratório.
    room.reconnection.enabled = true;
    room.reconnection.minUptime = 1000;
    room.reconnection.maxRetries = 12;
    room.reconnection.maxDelay = 1000;
    room.reconnection.maxEnqueuedMessages = 0;

    applySnapshot(true);
    collectCleanup(room.onStateChange(() => applySnapshot()));
    collectCleanup(
      room.onMessage(
        "wild-entry-state",
        (state: {
          stage?: "idle" | "countdown" | "loading";
          epoch?: number;
          loadedSessions?: string[];
        }) => {
          if (!mountedRef.current || roomRef.current !== room || !state) return;
          if (!["idle", "countdown", "loading"].includes(state.stage ?? ""))
            return;
          setOnlineEntry({
            stage: state.stage!,
            epoch: Number(state.epoch) || 0,
            loadedSessions: Array.isArray(state.loadedSessions)
              ? state.loadedSessions
              : [],
          });
        },
      ),
    );
    collectCleanup(
      room.onDrop(() => {
        if (!mountedRef.current || roomRef.current !== room) return;
        droppedRef.current = true;
        stopSenders();
        setDropped(true);
        setPing(null);
        setProblem(t("onlineMap.connectionLost"));
      }),
    );
    collectCleanup(
      room.onReconnect(() => {
        if (!mountedRef.current || roomRef.current !== room) return;
        droppedRef.current = false;
        setDropped(false);
        setProblem("");
        setPing(null);
        applySnapshot(true);
        try {
          room.send("wild-build-check", {});
          room.send("wild-loot-request-sync", {});
          room.send("wild-entry-status-request", {});
        } catch (error) {
          console.warn("[WILD MAP] Re-sync após reconexão falhou", error);
        }
        startSenders();
      }),
    );
    collectCleanup(
      room.onLeave((code: number) => {
        if (!mountedRef.current || roomRef.current !== room) return;
        stopSenders();
        clearWildAlpha9Room(room);
        roomRef.current = null;
        setProblem(t("onlineMap.sessionClosed", { code }));
      }),
    );
    collectCleanup(
      room.onError((code: number, message: string) => {
        if (mountedRef.current && roomRef.current === room) {
          setProblem(`Servidor AWS ${code}: ${message}`);
        }
      }),
    );
    collectCleanup(
      room.onMessage("pong-check", (message: { seq: number }) => {
        if (!mountedRef.current || roomRef.current !== room) return;
        const sentAt = pings.current.get(message.seq);
        if (sentAt === undefined) return;
        pings.current.delete(message.seq);
        setPing(Date.now() - sentAt);
      }),
    );
    // Handshake de build: previne testar um Mapa novo com um PM2 antigo.
    collectCleanup(
      room.onMessage(
        "wild-build-info",
        (message: {
          build?: string;
          checkpoints?: boolean;
          vfxPatch?: string;
        }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          const base =
            typeof message?.build === "string" ? message.build : "DESCONHECIDA";
          const name = message.vfxPatch
            ? `${base} / VFX ${message.vfxPatch}`
            : base;
          setServerBuild(name);
          console.log(
            "[WILD MAP] AWS BUILD CONFIRMADA:",
            name,
            "checkpoints:",
            message?.checkpoints,
          );
        },
      ),
    );
    try {
      room.send("wild-build-check", {});
      room.send("wild-entry-status-request", {});
    } catch (error) {
      console.warn("[WILD MAP] Falha ao consultar build AWS", error);
    }

    collectCleanup(
      room.onMessage(
        "race-physics-warning",
        (event: {
          sessionId: string;
          reason: string;
          previousX: number;
          proposedX: number | null;
        }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          console.warn("[WILD MAP] AWS PHYSICS GUARD", event);
          setServerPhysicsWarnings((count) => count + 1);
        },
      ),
    );
    // O snapshot de buffs pertence à AWS e cobre reconexões e eventos perdidos.
    collectCleanup(
      room.onMessage(
        "alpha15-sync",
        (payload: {
          version?: string;
          players?: Record<string, Alpha15VisualState>;
        }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          if (payload?.players) {
            // Buffs vêm da AWS. NÃO iniciar levitação no sync: a colisão visual
            // pertence ao onHitVictim do tornado ou à chegada da bolha. Ao reconectar
            // no meio de um efeito, apenas o estado persistente é restaurado.
            alpha153StatesRef.current = payload.players;
            setAlpha15Visual(payload.players);
          }
        },
      ),
    );
    collectCleanup(
      room.onMessage(
        "alpha15-swap",
        (event: {
          sourceSessionId: string;
          targetSessionId: string;
          casterX?: number;
          targetX?: number;
          sourceBeforeX?: number;
          targetBeforeX?: number;
        }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          animateAlpha153Swap(
            event.sourceSessionId,
            event.targetSessionId,
            event.casterX,
            event.targetX,
            event.sourceBeforeX,
            event.targetBeforeX,
          );
          console.log("[WILD ALPHA 15.3] Swap confirmado pela AWS:", event);
        },
      ),
    );
    // ALPHA 15.3.2: não usar mais alpha15-loot (prêmio automático por distância).
    // Spawn/pickup/removal são eventos exclusivamente autoritativos da AWS.
    collectCleanup(
      room.onMessage(
        "wild-loot-sync",
        (payload: {
          drops?: WildLootDrop[];
          wallets?: Record<string, WildLootWallet>;
        }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          setWildLootDrops(
            Array.isArray(payload?.drops)
              ? payload.drops
                  .filter(
                    (drop) =>
                      drop &&
                      typeof drop.id === "string" &&
                      Number.isFinite(drop.x) &&
                      Object.prototype.hasOwnProperty.call(
                        WILD_LOOT_ICONS,
                        drop.type,
                      ),
                  )
                  .slice(0, 90)
              : [],
          );
          setWildLootWallets(payload?.wallets ?? {});
        },
      ),
    );
    collectCleanup(
      room.onMessage("wild-loot-spawn", (event: { drops?: WildLootDrop[] }) => {
        if (
          !mountedRef.current ||
          roomRef.current !== room ||
          !Array.isArray(event?.drops)
        )
          return;
        setWildLootDrops((current) => {
          const incoming = event.drops!.filter(
            (drop) =>
              drop &&
              Number.isFinite(drop.x) &&
              Object.prototype.hasOwnProperty.call(WILD_LOOT_ICONS, drop.type),
          );
          const known = new Set(current.map((drop) => drop.id));
          return [
            ...current,
            ...incoming.filter((drop) => !known.has(drop.id)),
          ].slice(-90);
        });
      }),
    );
    collectCleanup(
      room.onMessage(
        "wild-loot-pickup",
        (event: {
          id: string;
          sessionId: string;
          type: WildLootType;
          wallet: WildLootWallet;
        }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          setWildLootDrops((current) =>
            current.filter((drop) => drop.id !== event.id),
          );
          setWildLootWallets((current) => ({
            ...current,
            [event.sessionId]: event.wallet,
          }));
          queueAlpha153Cue(
            event.sessionId,
            event.type === "chips" ? "chips" : event.type,
          );
        },
      ),
    );
    collectCleanup(
      room.onMessage("wild-loot-expire", (event: { ids?: string[] }) => {
        if (
          !mountedRef.current ||
          roomRef.current !== room ||
          !Array.isArray(event?.ids)
        )
          return;
        const gone = new Set(event.ids);
        setWildLootDrops((current) =>
          current.filter((drop) => !gone.has(drop.id)),
        );
      }),
    );
    try {
      room.send("wild-loot-request-sync", {});
    } catch {
      /* build mais antiga */
    }
    collectCleanup(
      room.onMessage("alpha15-revive", (event: { targetSessionId: string }) => {
        if (!mountedRef.current || roomRef.current !== room) return;
        setOnlineDefenseVisuals((current) => ({
          ...current,
          [event.targetSessionId]: {
            id: ++onlineDefenseVisualSeq.current,
            type: "second_chance_revive",
          },
        }));
      }),
    );
    try {
      room.send("alpha15-request-sync", {});
    } catch {
      /* Versão anterior */
    }
    collectCleanup(
      room.onMessage(
        "alpha16-tap-result",
        (message: { ok: boolean; step?: number; hits: number }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          if (!message?.ok) {
            console.log(
              "[WILD ALPHA16] Toque de largada rejeitado pela AWS.",
              message.step,
            );
            if (typeof message.step === "number") {
              onlineTapRequestsRef.current.delete(message.step);
              setOnlineTappedSteps((previous) =>
                previous.filter((step) => step !== message.step),
              );
            }
          }
        },
      ),
    );
    collectCleanup(
      room.onMessage(
        "alpha16-perfect-start",
        (event: { sessionId: string }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          if (event.sessionId === room.sessionId)
            alpha17PerformanceRef.current.perfectStart = true;
          console.log("[WILD ALPHA16] LARGADA PERFEITA", event.sessionId);
        },
      ),
    );
    collectCleanup(
      room.onMessage(
        "nitro-result",
        (message: { ok: boolean; message: string }) => {
          if (mountedRef.current && roomRef.current === room && !message.ok)
            setProblem(message.message);
        },
      ),
    );
    collectCleanup(
      room.onMessage(
        "card-result",
        (message: { ok: boolean; cardId: string; message: string }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          clearCardPending();
          if (!message.ok) showCardFeedback("⚠️ " + message.message);
        },
      ),
    );
    collectCleanup(
      room.onMessage(
        "card-used",
        (message: {
          cardId: string;
          sourceSessionId: string;
          targetSessionId: string;
          blocked?: boolean;
          blockedDefense?: "shield" | "ghost" | "";
          healedLives?: number;
          durationSeconds?: number;
        }) => {
          if (!mountedRef.current || roomRef.current !== room) return;

          if (message.sourceSessionId === room.sessionId) {
            const stats = alpha17PerformanceRef.current;
            stats.cardsUsed += 1;
            if (!stats.uniqueCardsUsed.includes(message.cardId))
              stats.uniqueCardsUsed.push(message.cardId);
            const category = getCardDefinition(message.cardId)?.category;
            if (category === "attack") {
              stats.offensiveCardsUsed += 1;
              if (!stats.uniqueOffensiveCardsUsed.includes(message.cardId)) {
                stats.uniqueOffensiveCardsUsed.push(message.cardId);
              }
            } else if (category === "defense") {
              stats.defensiveCardsUsed += 1;
            }
          }
          // VFX apenas para ativações aceitas pela AWS. O targetId sempre vem dela:
          // nunca escolhemos ou alteramos vítimas pelo celular.
          queueAlpha153Cue(message.sourceSessionId, message.cardId);
          if (message.blocked && message.targetSessionId) {
            queueAlpha153Cue(message.targetSessionId, message.cardId, true);
            if (
              message.blockedDefense === "ghost" ||
              message.blockedDefense === "shield"
            ) {
              setOnlineDefenseVisuals((current) => ({
                ...current,
                [message.targetSessionId]: {
                  id: ++onlineDefenseVisualSeq.current,
                  type:
                    message.blockedDefense === "ghost"
                      ? "ghost_evade"
                      : "shield_break",
                },
              }));
            }
          }
          const visualSnapshot = raceSnapshotRef.current;
          const caster = visualSnapshot?.players.find(
            (p) => p.sessionId === message.sourceSessionId,
          );
          const victim = visualSnapshot?.players.find(
            (p) => p.sessionId === message.targetSessionId,
          );
          if (
            !message.blocked &&
            caster &&
            victim &&
            caster.sessionId !== victim.sessionId
          ) {
            if (message.cardId === "bubble_lift") {
              queueAlpha153Bubble(
                caster.x,
                victim.x,
                caster.y,
                victim.y,
                victim.sessionId,
                () => animateHit(victim.sessionId, "bubble_lift"),
              );
            }
            if (message.cardId === "tornado") {
              // O giro só começa quando TornadoVisual avisar que alcançou o carro.
              queueAlpha153Tornado(caster.x, victim.x, victim.sessionId);
            }
          }
          console.log("[WILD ALPHA 15.3] VFX card-used", {
            cardId: message.cardId,
            source: message.sourceSessionId,
            target: message.targetSessionId,
            blocked: Boolean(message.blocked),
          });
          if (
            message.cardId === "shield" ||
            message.cardId === "armor" ||
            message.cardId === "ghost" ||
            message.cardId === "second_chance"
          ) {
            const visualType: DefenseVisualKind =
              message.cardId === "shield"
                ? "shield_activate"
                : message.cardId === "armor"
                  ? "armor_activate"
                  : message.cardId === "ghost"
                    ? "ghost_activate"
                    : "second_chance_arm";
            setOnlineDefenseVisuals((current) => ({
              ...current,
              [message.sourceSessionId]: {
                id: ++onlineDefenseVisualSeq.current,
                type: visualType,
              },
            }));
          }
          if (
            message.cardId === "quick_repair" &&
            (message.healedLives ?? 0) > 0
          ) {
            setOnlineDefenseVisuals((current) => ({
              ...current,
              [message.sourceSessionId]: {
                id: ++onlineDefenseVisualSeq.current,
                type: "repair",
                amount: message.healedLives,
              },
            }));
          }
          if (message.cardId === "emp_pulse" && !message.blocked) {
            setEmpVisualTarget(message.targetSessionId);
            if (empVisualTimeout.current)
              clearTimeout(empVisualTimeout.current);
            empVisualTimeout.current = setTimeout(() => {
              if (mountedRef.current) setEmpVisualTarget(null);
              empVisualTimeout.current = null;
            }, ALPHA153_EMP_VISUAL_MS);
          }
          // Tocar a carta somente após o comando ser confirmado pelo servidor.
          if (
            [
              "slow_slow",
              "nitro_power",
              "shield",
              "chains",
              "bullet",
              "tnt",
              "oil_spit",
              "quick_repair",
              "emp_pulse",
              "swap",
              "magnet",
              "blind",
              "tornado",
              "bubble_lift",
              "armor",
              "ghost",
              "second_chance",
            ].includes(message.cardId)
          ) {
            playCardSfx(message.cardId as CardId);
          }
          if (message.cardId === "slow_slow") {
            showCardFeedback(
              message.blocked
                ? message.targetSessionId === room.sessionId
                  ? "🛡️ SHIELD bloqueou o Slow Slow!"
                  : "🛡️ O rival bloqueou seu ataque!"
                : message.targetSessionId === room.sessionId
                  ? "🐌 SLOW SLOW! Sua velocidade foi reduzida."
                  : "🐌 SLOW SLOW aplicado no rival!",
            );
          } else if (message.cardId === "shield") {
            showCardFeedback(
              message.sourceSessionId === room.sessionId
                ? "🛡️ SHIELD equipado!"
                : "🛡️ Rival ativou SHIELD!",
            );
          } else if (message.cardId === "nitro_power") {
            showCardFeedback(
              message.sourceSessionId === room.sessionId
                ? "⚡ NITRO POWER ativado!"
                : "⚡ Rival usou NITRO POWER!",
            );
          } else {
            const name =
              getCardDefinition(message.cardId)?.name ?? message.cardId;
            showCardFeedback(
              message.blocked
                ? `🛡️ ${name} bloqueada!`
                : `⚔️ ${name} ativada na AWS!`,
            );
          }
        },
      ),
    );

    collectCleanup(
      room.onMessage(
        "alpha16-launch",
        (event: {
          targetSessionId: string;
          kind: "tornado" | "bullet" | "tnt";
          verticalVelocity: number;
          y: number;
          raceTime?: number;
        }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          if (
            !event?.targetSessionId ||
            !["tornado", "bullet", "tnt"].includes(event.kind)
          )
            return;
          // Disparo comprovado pelo servidor; nenhum Y/impulso é aplicado no celular.
          animateHit(event.targetSessionId, event.kind);
          console.log(
            "[WILD ALPHA16.2] PHYSICS IMPACT AWS",
            event.kind,
            event.targetSessionId,
            event.verticalVelocity,
          );
        },
      ),
    );
    collectCleanup(
      room.onMessage(
        "battle-hit",
        (event: {
          targetSessionId: string;
          kind: string;
          blocked?: boolean;
          lives?: number;
          defense?: "shield" | "armor" | "ghost" | "second_chance" | string;
        }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          if (event.targetSessionId === room.sessionId && event.blocked) {
            alpha17PerformanceRef.current.defenses += 1;
          }
          const target = raceSnapshotRef.current?.players.find(
            (p) => p.sessionId === event.targetSessionId,
          );
          const impactKind = getConfirmedRaceImpact(event);
          if (target && impactKind && phaseRef.current === "racing" && !droppedRef.current) {
            emitOnlineImpact(event.targetSessionId, impactKind);
          }
          // Armor absorve a perda de vida, mas conserva o impacto físico/visual.
          if (!event.blocked || event.defense === "armor") {
            // Impactos com salto/giro são disparados APENAS por alpha16-launch.
            // battle-hit informa dano/defesa mas não concede física.
            if (event.kind === "oil_spit")
              animateHit(event.targetSessionId, event.kind);
          }
          if (target && (event.kind === "tnt" || event.kind === "bullet")) {
            showVisualImpact(event.kind, target.x);
          }
          const defenseType: DefenseVisualKind | null =
            event.defense === "ghost"
              ? "ghost_evade"
              : event.defense === "shield"
                ? "shield_break"
                : event.defense === "armor"
                  ? "armor_hit"
                  : null;
          if (defenseType) {
            setOnlineDefenseVisuals((current) => ({
              ...current,
              [event.targetSessionId]: {
                id: ++onlineDefenseVisualSeq.current,
                type: defenseType,
              },
            }));
          }
          const impacted =
            event.targetSessionId === room.sessionId ? "Você" : "Rival";
          showCardFeedback(
            event.blocked
              ? `🛡️ ${impacted}: proteção segurou ${event.kind}!`
              : `💥 ${impacted} atingido por ${event.kind}! ${event.lives ?? "?"} vidas`,
          );
        },
      ),
    );
    // A TNT pode terminar o timer sem atingir ninguém. A explosão neste caso
    // é apenas cosmética; o servidor continua responsável por todas as colisões.
    collectCleanup(
      room.onMessage(
        "hazard-expired",
        (event: { kind?: string; x?: number }) => {
          if (!mountedRef.current || roomRef.current !== room) return;
          if (event.kind === "tnt" && typeof event.x === "number")
            showVisualImpact("tnt", event.x);
        },
      ),
    );
    startSenders();
    return () => {
      mountedRef.current = false;
      visualImpactTimers.current.forEach(clearTimeout);
      visualImpactTimers.current.clear();
      alpha153Timers.current.forEach(clearTimeout);
      alpha153Timers.current.clear();
      ++swapLockSequence.current;
      onlineSwapLockedRef.current = false;
      swapVisualHoldRef.current.clear();
      onlineAirborneRef.current.clear();
      alpha153TornadoHitIdsRef.current.clear();
      alpha153BubbleAtRef.current.clear();
      onlineTapRequestsRef.current.clear();
      if (onlineGoHideTimerRef.current) {
        clearTimeout(onlineGoHideTimerRef.current);
        onlineGoHideTimerRef.current = null;
      }
      hitVisualsRef.current.forEach((visual) => {
        visual.lift.stopAnimation();
        visual.rotate.stopAnimation();
        visual.sway.stopAnimation();
        visual.swapScale.stopAnimation();
      });
      hitVisualsRef.current.clear();
      if (empVisualTimeout.current) clearTimeout(empVisualTimeout.current);
      stopSenders();
      subscriptions.forEach((unsubscribe) => {
        try {
          unsubscribe();
        } catch {
          /* listener já desfeito */
        }
      });
      // NÃO room.leave(): o usuário pode voltar ao Lab e retomar esta Room.
    };
  }, []);

  // A sala pode estar em countdown/finished; comandos são aprovados pela AWS.
  const sendCommand = (
    name: "ready" | "nitro-activate" | "alpha16-jump",
    payload: boolean | Record<string, never>,
  ) => {
    const room = roomRef.current;
    if (!room || droppedRef.current) return;
    try {
      room.send(name, payload);
    } catch (error) {
      setProblem(t("onlineMap.commandFailed", { error: String(error) }));
    }
  };

  const castOnlineCard = (cardId: string) => {
    const room = roomRef.current;
    if (
      !room ||
      droppedRef.current ||
      phaseRef.current !== "racing" ||
      cardPendingRef.current
    )
      return;
    cardPendingRef.current = true;
    setCardPending(true);
    try {
      // Um pedido discreto, nunca posicao, dano, cooldown ou ID do alvo.
      const requestId = `${room.sessionId}-${Date.now()}-${++cardRequestSeqRef.current}`;
      room.send("card-use", { cardId, requestId });
      if (cardAckTimerRef.current) clearTimeout(cardAckTimerRef.current);
      cardAckTimerRef.current = setTimeout(() => {
        if (mountedRef.current && cardPendingRef.current) {
          clearCardPending();
          showCardFeedback(t("onlineMap.inputNoConfirm"));
        }
      }, 5000);
    } catch (error) {
      clearCardPending();
      showCardFeedback("Falha ao usar carta: " + String(error));
    }
  };

  const returnToLab = () => {
    resetStick();
    router.back();
  };

  const abandonRoom = async () => {
    if (isLeaving) return;
    setIsLeaving(true);
    const room = roomRef.current;
    roomRef.current = null;
    if (room) {
      clearWildAlpha9Room(room);
      try {
        await room.leave();
      } catch {
        /* a sala já pode ter fechado */
      }
    }
    router.back();
  };

  const room = roomRef.current;
  const me = race?.players.find((player) => player.sessionId === mySessionId);
  const phase = race?.phase ?? "waiting";
  const racePlayers = race?.players ?? [];
  const canDrive = Boolean(
    room && me?.connected && !dropped && phase === "racing",
  );
  const canNitro =
    canDrive &&
    Boolean(
      me &&
      me.nitroCharge >= 99.99 &&
      me.nitroCooldown <= 0 &&
      me.nitroRemaining <= 0 &&
      me.hitStunRemaining <= 0,
    );
  const canJump =
    canDrive &&
    Boolean(
      me &&
      me.grounded &&
      me.hitStunRemaining <= 0 &&
      (alpha15Visual[mySessionId]?.bubbleRemaining ?? 0) <= 0,
    );
  const rival = racePlayers.find((player) => player.sessionId !== mySessionId);
  const deck = me
    ? [me.deckSlot0, me.deckSlot1, me.deckSlot2, me.deckSlot3]
    : ALPHA12_TEST_DECK;
  const myAlpha15 = alpha15Visual[mySessionId];
  const myLoot = wildLootWallets[mySessionId] ?? EMPTY_WILD_LOOT;
  const rivalAlpha15 = rival ? alpha15Visual[rival.sessionId] : undefined;

  // O servidor já fornece rank, vidas e carteira da rodada.
  // Esperamos um wild-loot-sync FINAL antes de persistir o relatório na fila Firebase.
  // O serviço de recompensa ainda exige um grant confiável do backend para creditar saldo.
  useEffect(() => {
    const currentRoom = roomRef.current;
    if (
      !currentRoom ||
      !race ||
      race.phase !== "finished" ||
      !me ||
      dropped ||
      alpha17FinishLockRef.current
    )
      return;
    const round = alpha17Round(currentRoom, "finished");
    if (round.reported) {
      setAlpha17FinishStatus(t("onlineMap.sameRound"));
      return;
    }
    alpha17FinishLockRef.current = true;
    setAlpha17SyncFailed(false);
    setAlpha17FinishStatus(t("onlineMap.confirming"));

    void (async () => {
      // Solicita o recibo congelado da partida, já CONFIRMADO no Firestore pela AWS.
      // Recibos 'pending'/'error' não podem ser enviados como resultado final.
      type OfficialReceipt = {
        raceId: string;
        roomId: string;
        status: string;
        position: number;
        totalRacers: number;
        carId: string;
        survived: boolean;
        perfectStartHits: number;
        wallet: WildLootWallet;
        finishedAt: number;
        finishReason: string;
      };
      let unsubscribe: (() => void) | undefined;
      let syncTimeout: ReturnType<typeof setTimeout> | undefined;
      const receipt = await new Promise<OfficialReceipt | null>((resolve) => {
        let settled = false;
        const finish = (value: OfficialReceipt | null) => {
          if (settled) return;
          settled = true;
          if (syncTimeout) clearTimeout(syncTimeout);
          unsubscribe?.();
          resolve(value);
        };
        const off: unknown = currentRoom.onMessage(
          "wild-race-receipt",
          (payload: OfficialReceipt) => {
            if (
              payload?.roomId !== currentRoom.roomId ||
              payload.status !== "stored"
            )
              return;
            if (!/^race-[A-Za-z0-9_-]{8,80}$/.test(payload.raceId)) return;
            finish(payload);
          },
        );
        if (typeof off === "function") unsubscribe = off as () => void;
        else if (
          off &&
          typeof (off as { remove?: () => void }).remove === "function"
        )
          unsubscribe = () => (off as { remove: () => void }).remove();
        syncTimeout = setTimeout(() => finish(null), 9500);
        try {
          currentRoom.send("wild-race-receipt-request", {});
        } catch {
          finish(null);
        }
      });
      if (!mountedRef.current || roomRef.current !== currentRoom) return;
      if (!receipt) {
        setAlpha17SyncFailed(true);
        setAlpha17FinishStatus(t("onlineMap.receiptMissing"));
        return;
      }
      if (alpha9ReadRace(currentRoom).phase !== "finished") {
        setAlpha17SyncFailed(true);
        setAlpha17FinishStatus(t("onlineMap.roundRestart"));
        return;
      }
      const validCount = (value: number): boolean =>
        Number.isSafeInteger(value) && value >= 0;
      const latestWallet = receipt.wallet;
      if (
        !latestWallet ||
        ![
          latestWallet.motor,
          latestWallet.spray,
          latestWallet.engrenagem,
          latestWallet.chips,
        ].every(validCount)
      ) {
        setAlpha17SyncFailed(true);
        setAlpha17FinishStatus(t("onlineMap.invalidWallet"));
        return;
      }
      const position = Number(receipt.position);
      const totalRacers = Number(receipt.totalRacers);
      if (
        !Number.isInteger(position) ||
        !Number.isInteger(totalRacers) ||
        totalRacers < 2 ||
        position < 1 ||
        position > totalRacers
      ) {
        setAlpha17SyncFailed(true);
        setAlpha17FinishStatus(t("onlineMap.invalidRank"));
        return;
      }
      const wallet = { ...latestWallet };
      const survived = receipt.survived;
      round.raceId = receipt.raceId;
      alpha17LastRaceIdRef.current = receipt.raceId;
      setAlpha17FinishStatus(t("onlineMap.checkingCredit"));
      try {
        const confirmed = await showConfirmedOnlineRace(
          {
            raceId: receipt.raceId,
            roomId: receipt.roomId,
            position,
            totalRacers,
            carId: receipt.carId,
            finishedAt: receipt.finishedAt,
            wallet,
          },
          {
            mapId:
              params.mapId || getOnlineRaceMapSelection()?.mapId || "sao_paulo",
            colorFront: me.colorFront,
            colorBack: me.colorBack,
          },
        );
        if (!mountedRef.current || roomRef.current !== currentRoom) return;
        console.log("[WILD ALPHA17.2] Firebase pago pela AWS", {
          raceId: receipt.raceId,
          status: confirmed.status,
          position,
        });
        round.reported = true;
        pauseMusic();
        router.replace({
          pathname: "/RaceResultScreen" as any,
          params: {
            source: "online",
            chips: String(confirmed.chips),
            sync:
              confirmed.status === "confirmed_refresh_deferred"
                ? "deferred"
                : "ok",
          },
        });
      } catch (error) {
        if (mountedRef.current) {
          setAlpha17SyncFailed(true);
          setAlpha17FinishStatus(
            t("onlineMap.creditError", { error: String(error) }),
          );
        }
      }
    })();
  }, [
    race?.phase,
    alpha17Retry,
    dropped,
    me?.sessionId,
    router,
    pauseMusic,
    t,
  ]);

  const cardCooldown = (id: string) =>
    id === "slow_slow"
      ? (me?.slowCooldown ?? 0)
      : id === "nitro_power"
        ? (me?.nitroPowerCooldown ?? 0)
        : id === "shield"
          ? (me?.shieldCooldown ?? 0)
          : (me?.cardCooldowns?.[id] ?? 0);
  // Diagnostico Alpha 12.0: nenhum custo/efeito e calculado no celular.
  // A lista de motivos reflete exclusivamente o snapshot recebido da AWS.
  const cardBlockReason = (id: string): string | null => {
    if (!ALPHA12_ENABLED.has(id)) return t("onlineMap.cardDisabled");
    // Não liberar cartas Alpha 15 conectadas acidentalmente a um PM2 Alpha 14.
    if (
      [
        "swap",
        "magnet",
        "blind",
        "tornado",
        "bubble_lift",
        "armor",
        "ghost",
        "second_chance",
      ].includes(id) &&
      !serverBuild?.startsWith("ALPHA15-") &&
      !serverBuild?.startsWith("ALPHA16.") &&
      !serverBuild?.startsWith("ALPHA17.")
    )
      return t("onlineMap.cardAwaitBuild");
    if (!room || !me) return t("onlineMap.cardAwaitPlayer");
    if (!me.battleSyncReady) return t("onlineMap.cardSchemaMissing");
    if (dropped || !me.connected) return t("onlineMap.disconnectCard");
    if (phase !== "racing")
      return t("onlineMap.beforeStart", {
        phase: t(`onlineMap.phase.${phase}`),
      });
    if (id === "swap" && onlineSwapLockedRef.current) return t("onlineMap.waitCard");
    if (cardPending) return t("onlineMap.waitCard");
    const definition = getCardDefinition(id);
    if (!definition) return t("onlineMap.unknownCard");
    const remaining = cardCooldown(id);
    if (remaining > 0)
      return t("onlineMap.cooldown", { seconds: Math.ceil(remaining) });
    const officialCost = ALPHA13_COST[id] ?? definition.cost;
    if (me.boost < officialCost)
      return t("onlineMap.boostCost", {
        current: me.boost,
        cost: officialCost,
      });
    // Alpha 16.1: a posição do adversário NÃO determina disponibilidade.
    // Shield/Ghost/Armor já ativos, vida cheia, status do alvo etc. são
    // verificações do servidor na execução, não cadeados do HUD.
    // A carta continua exigindo conexão, fase válida, BOOST e cooldown zerado.
    return null;
  };
  const cardAvailable = (id: string) => cardBlockReason(id) === null;
  const tryOnlineCard = (id: string) => {
    const reason = cardBlockReason(id);
    if (reason) {
      showCardFeedback((getCardDefinition(id)?.name ?? id) + ": " + reason);
      console.log("[WILD CARD DIAG]", {
        id,
        reason,
        phase,
        boost: me?.boost,
        cooldown: cardCooldown(id),
        battleSyncReady: me?.battleSyncReady,
        pending: cardPending,
        ping,
      });
      return;
    }
    castOnlineCard(id);
  };
  const canReady = Boolean(
    room &&
    !dropped &&
    (phase === "finished" || (phase === "waiting" && !me?.ready)),
  );
  const distanceRun = (player: Alpha9Player) =>
    Math.max(0, player.x - player.startX);
  const leadPlayer = [...racePlayers].sort(
    (a, b) => a.rank - b.rank || distanceRun(b) - distanceRun(a),
  );
  const progressOf = (player: Alpha9Player) =>
    Math.max(
      0,
      Math.min(
        100,
        (100 * distanceRun(player)) / Math.max(1, race?.finishDistance ?? 6000),
      ),
    );
  const finishState =
    phase === "finished"
      ? race?.winnerSessionId === mySessionId
        ? t("onlineMap.win")
        : race?.winnerSessionId
          ? t("onlineMap.loss")
          : t("onlineMap.draw")
      : "";

  // ALPHA 15.3 — reuso da apresentação de startRaceSequence() do offline.
  // Não executamos startRaceSequence() aqui: ela contém sleep, focusOn,
  // largada de bots e setStarted(), que romperiam a sincronização online.
  // O semáforo acompanha APENAS o contador do servidor. O GO aparece quando
  // a fase realmente muda para racing. O minigame de toques não inicia a corrida.
  const rawOnlineCountdown = Number(race?.countdown ?? 0);
  const onlineTrafficStep =
    phase === "countdown" && Number.isFinite(rawOnlineCountdown)
      ? Math.max(1, Math.ceil(rawOnlineCountdown))
      : null;
  const canPerfectTap =
    phase === "countdown" &&
    !dropped &&
    me?.ready &&
    onlineTrafficStep !== null &&
    onlineTrafficStep >= 1 &&
    onlineTrafficStep <= 3 &&
    !onlineTappedSteps.includes(onlineTrafficStep) &&
    !onlineTapRequestsRef.current.has(onlineTrafficStep);
  // Mesmas três posições de largada usadas no tutorial offline, sem cobrir HUD.
  const onlineTapPositions = [
    { left: screenWidth * 0.76, top: screenHeight * 0.2 }, // luz 3
    { left: screenWidth * 0.48, top: screenHeight * 0.28 }, // luz 2
    { left: screenWidth * 0.2, top: screenHeight * 0.2 }, // luz 1
  ];
  const onlineTapPosition =
    onlineTrafficStep === null
      ? onlineTapPositions[0]
      : onlineTapPositions[3 - Math.max(1, Math.min(3, onlineTrafficStep))];
  const tapPerfectStart = () => {
    const currentStep = onlineTrafficStep;
    const active = roomRef.current;
    if (!canPerfectTap || !active || currentStep === null) return;
    onlineTapRequestsRef.current.add(currentStep);
    setOnlineTappedSteps((prev) => [...prev, currentStep]);
    try {
      active.send("perfect-start-tap", { step: currentStep });
    } catch (error) {
      console.warn("[ALPHA16] Falha no minigame", error);
    }
  };

  useEffect(() => {
    const previousPhase = lastOnlineStartPhaseRef.current;

    if (dropped) {
      // Reconexão: sem bipes ou GO fictício. Música é pausada enquanto a AWS
      // interrompe a sessão; ao recuperar, retoma sem reiniciar a corrida.
      if (onlineRaceMusicPlayingRef.current) {
        pauseMusic();
        onlineRaceMusicPlayingRef.current = false;
      }
      if (onlineGoHideTimerRef.current) {
        clearTimeout(onlineGoHideTimerRef.current);
        onlineGoHideTimerRef.current = null;
      }
      setOnlineStartGoVisible(false);
      lastOnlineStartPhaseRef.current = phase;
      return;
    }

    if (phase === "countdown") {
      if (previousPhase !== "countdown") {
        onlineTapRequestsRef.current.clear();
        setOnlineTappedSteps([]);
        lastOnlineTrafficStepRef.current = null;
        if (onlineGoHideTimerRef.current) {
          clearTimeout(onlineGoHideTimerRef.current);
          onlineGoHideTimerRef.current = null;
        }
        setOnlineStartGoVisible(false);
      }
      // Cada uma das três luzes dispara um único bip por etapa, mesmo que
      // a AWS envie dezenas de snapshots no mesmo segundo.
      if (
        onlineTrafficStep !== null &&
        onlineTrafficStep <= 3 &&
        onlineTrafficStep !== lastOnlineTrafficStepRef.current
      ) {
        lastOnlineTrafficStepRef.current = onlineTrafficStep;
        playBeep();
      }
      if (onlineRaceMusicPlayingRef.current) {
        pauseMusic();
        onlineRaceMusicPlayingRef.current = false;
      }
    } else if (phase === "racing") {
      // Só mostra JÁ! numa transição REAL countdown -> racing; nunca inventa
      // uma largada no meio de uma corrida ao reconectar ou entrar no mapa.
      if (previousPhase === "countdown") {
        setOnlineStartGoVisible(true);
        if (onlineGoHideTimerRef.current)
          clearTimeout(onlineGoHideTimerRef.current);
        onlineGoHideTimerRef.current = setTimeout(() => {
          onlineGoHideTimerRef.current = null;
          setOnlineStartGoVisible(false);
        }, 800);
      }
      if (!onlineRaceMusicPlayingRef.current) {
        playMusic(MAP_MUSIC, {
          volume: 0.5,
          loop: true,
          restart: previousPhase === "countdown",
        });
        onlineRaceMusicPlayingRef.current = true;
      }
    } else {
      // waiting, paused, finished — inclusive nas revanches.
      if (onlineRaceMusicPlayingRef.current) {
        pauseMusic();
        onlineRaceMusicPlayingRef.current = false;
      }
      if (previousPhase !== phase && onlineGoHideTimerRef.current) {
        clearTimeout(onlineGoHideTimerRef.current);
        onlineGoHideTimerRef.current = null;
      }
      if (previousPhase !== phase) setOnlineStartGoVisible(false);
      if (phase === "waiting" || phase === "finished")
        lastOnlineTrafficStepRef.current = null;
    }
    lastOnlineStartPhaseRef.current = phase;
  }, [phase, onlineTrafficStep, dropped, playBeep, playMusic, pauseMusic]);

  // Ao sair do Mapa, não deixar a trilha online tocando no laboratório.
  useEffect(
    () => () => {
      if (onlineGoHideTimerRef.current)
        clearTimeout(onlineGoHideTimerRef.current);
      onlineGoHideTimerRef.current = null;
      if (onlineRaceMusicPlayingRef.current) {
        pauseMusic();
        onlineRaceMusicPlayingRef.current = false;
      }
    },
    [pauseMusic],
  );

  // Aguardamos renderização/layout, jogadores no Schema e confirmação de entrada
  // da AWS. ACK repetido até o servidor confirmar; duplicatas são idempotentes.
  useEffect(() => {
    const room = roomRef.current;
    if (
      !room ||
      !onlineTrackLaidOut ||
      dropped ||
      onlineEntry.stage !== "loading" ||
      !race ||
      !race.players.some((p) => p.sessionId === room.sessionId) ||
      race.players.length < 2 ||
      onlineEntry.loadedSessions.includes(room.sessionId)
    )
      return;
    let frameOne: number | null = null;
    let frameTwo: number | null = null;
    let retry: ReturnType<typeof setInterval> | null = null;
    const acknowledge = () => {
      if (roomRef.current !== room || droppedRef.current) return;
      try {
        room.send("wild-map-loaded", { epoch: onlineEntry.epoch });
      } catch (error) {
        console.warn("[WILD MAP] ACK de carregamento não enviado:", error);
      }
    };
    // Dois frames dão oportunidade para o React Native pintar o cenário.
    frameOne = requestAnimationFrame(() => {
      frameTwo = requestAnimationFrame(() => {
        acknowledge();
        retry = setInterval(acknowledge, 1800);
      });
    });
    return () => {
      if (frameOne !== null) cancelAnimationFrame(frameOne);
      if (frameTwo !== null) cancelAnimationFrame(frameTwo);
      if (retry) clearInterval(retry);
    };
  }, [onlineTrackLaidOut, onlineEntry, race?.players.length, dropped]);

  // FASE 3.1 ONLINE: status e velocidade vêm exclusivamente do snapshot AWS.
  // O único drive local utilizado aqui serve apenas ao feedback visual do freio.
  const onlineFxEnabled = canDrive && !isLeaving;
  const onlineFxNitro = (me?.nitroRemaining ?? 0) > 0 || (me?.nitroPowerRemaining ?? 0) > 0;
  const onlineTrailModes = Object.fromEntries<RaceTrailMode>(racePlayers.map((player) => [
    player.sessionId,
    getRaceTrailMode({
      enabled: onlineFxEnabled && player.connected && player.lives > 0,
      speedKmh: player.speed,
      grounded: player.grounded,
      drive: player.sessionId === mySessionId ? driveRef.current : 0,
      oil: player.oilRemaining > 0,
      nitro: player.nitroRemaining > 0 || player.nitroPowerRemaining > 0,
    }),
  ] as const));
  const onlineFxClock = useRaceMotionClock(onlineFxEnabled &&
    Object.values(onlineTrailModes).some((mode) => mode !== "none"));
  const onlineCinematicStyle = useRaceCinematicCamera({
    enabled: onlineFxEnabled,
    width: screenWidth,
    height: screenHeight,
    ground: groundY,
    speedKmh: me?.speed ?? 0,
    nitro: onlineFxNitro,
    impact: onlineImpactEvents[mySessionId],
  });

  return (
    <View style={styles.container} onLayout={() => setOnlineTrackLaidOut(true)}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, onlineCinematicStyle]}>
      <MemoCenarioBackground
        mapId={
          (params.mapId as CenarioId) ||
          getOnlineRaceMapSelection()?.mapId ||
          "sao_paulo"
        }
        skyTheme={
          (params.skyTheme as SkyTheme) ||
          getOnlineRaceMapSelection()?.skyTheme ||
          "day"
        }
        groundY={groundY}
        sceneLift={ROAD_SURFACE_RISE}
        isMoving={phase === "racing" && !dropped}
        travelX={sceneryTravel}
      />
      <RaceRoad ground={groundY} travel={sceneryTravel} theme={(params.skyTheme as SkyTheme) || getOnlineRaceMapSelection()?.skyTheme || "day"} />
      <RaceSpeedStreaks
        ground={groundY - ROAD_SURFACE_RISE}
        travel={sceneryTravel}
        enabled={onlineFxEnabled && (me?.lives ?? 0) > 0}
        speedKmh={me?.speed ?? 0}
        nitro={onlineFxNitro}
      />
      </Animated.View>

      {/* Uma única linha de solo para todos os carros.
          A posição X entre eles vem dos snapshots suavizados da AWS. */}

      {/* HUD superior: mesmos estilos do offline (ranking / minimapa / cronômetro). */}
      <View style={styles.leftHud} pointerEvents="none">
        <View style={styles.racersPanel}>
          {leadPlayer.map((player, index) => (
            <View
              key={player.sessionId}
              style={[
                styles.racerHudRow,
                player.sessionId === mySessionId && styles.racerHudRowPlayer,
                !player.connected && onlineMapStyles.offlineRacer,
              ]}
            >
              <Text
                style={[
                  styles.racerHudPosition,
                  player.sessionId === mySessionId &&
                    styles.racerHudPositionPlayer,
                ]}
              >
                {player.rank > 0 ? player.rank : index + 1}
              </Text>
              <View
                style={[
                  styles.racerHudDot,
                  {
                    backgroundColor:
                      ALPHA9_COLORS[
                        Math.max(0, player.slot) % ALPHA9_COLORS.length
                      ],
                  },
                ]}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.racerHudName,
                  player.sessionId === mySessionId && styles.racerHudNamePlayer,
                ]}
              >
                {player.sessionId === mySessionId
                  ? t("onlineMap.you")
                  : t("onlineMap.rival")}{" "}
                · {player.carId.toUpperCase()}
              </Text>
              <Text style={onlineMapStyles.racerHudMetres}>
                {Math.round(distanceRun(player))}u
              </Text>
            </View>
          ))}
          {leadPlayer.length === 0 && (
            <Text style={onlineMapStyles.smallHint}>
              {t("onlineMap.receivingRacers")}
            </Text>
          )}
        </View>
        <View style={onlineMapStyles.connectionPill}>
          <Text numberOfLines={1} style={onlineMapStyles.smallHint}>
            {!room
              ? `● ${t("onlineMap.noSession")}`
              : dropped
                ? `● ${t("onlineMap.reconnecting")}`
                : "● ONLINE"}{" "}
            · {ping === null ? "PING —" : `${ping}ms`}
          </Text>
          {myAlpha15 && (
            <Text style={onlineMapStyles.smallHint}>
              🧲 {t("onlineMap.raceChips")}: {myAlpha15.chipsCollected} · 🛡️
              ARMOR: {myAlpha15.armorCharges}
            </Text>
          )}
          <Text
            numberOfLines={1}
            style={[
              onlineMapStyles.smallHint,
              { color: serverBuild ? "#8DFBB3" : "#FFCA7D" },
            ]}
          >
            AWS BUILD: {serverBuild ?? t("onlineMap.unconfirmed")}
          </Text>
          {serverPhysicsWarnings > 0 && (
            <Text style={onlineMapStyles.physicsWarningLabel}>
              ⚠️ AWS PHYSICS GUARD: {serverPhysicsWarnings}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.miniMapContainer} pointerEvents="none">
        <View style={styles.miniMapLine} />
        {racePlayers.map((player) => {
          const progress = progressOf(player);
          const own = player.sessionId === mySessionId;
          return (
            <View
              key={`minimap-${player.sessionId}`}
              style={[
                styles.miniMapDot,
                {
                  left: `${progress}%` as `${number}%`,
                  backgroundColor:
                    ALPHA9_COLORS[
                      Math.max(0, player.slot) % ALPHA9_COLORS.length
                    ],
                  width: own ? 14 : 10,
                  height: own ? 14 : 10,
                  top: "50%",
                  borderRadius: own ? 7 : 5,
                  marginTop: own ? -7 : -5,
                  transform: [{ translateX: own ? -7 : -5 }],
                  borderWidth: own ? 1.5 : 0,
                  borderColor: "#FFF",
                  zIndex: own ? 4 : 2,
                },
              ]}
            />
          );
        })}
      </View>

      <View style={styles.rightHud}>
        <View pointerEvents="none" style={onlineMapStyles.lootScore}>
          <Text style={onlineMapStyles.lootScoreText}>
            ⚙️{myLoot.engrenagem} 🔧{myLoot.motor} 🎨{myLoot.spray} 🟣
            {myLoot.chips}
          </Text>
        </View>
        <View style={styles.timerBadge} pointerEvents="none">
          <Text style={styles.scoreText}>
            ⏱ {Math.floor((race?.raceTime ?? 0) / 60)}:
            {Math.floor((race?.raceTime ?? 0) % 60)
              .toString()
              .padStart(2, "0")}
          </Text>
        </View>
        <View style={onlineMapStyles.phaseChip} pointerEvents="none">
          <Text style={onlineMapStyles.phaseChipTitle}>
            {t(`onlineMap.phase.${phase}`)}
          </Text>
          {/* A contagem agora fica no semáforo central, não em números no HUD. */}
        </View>
        <View style={onlineMapStyles.sessionActions}>
          <TouchableOpacity
            style={onlineMapStyles.sessionButton}
            onPress={returnToLab}
          >
            <Text style={onlineMapStyles.sessionButtonText}>LAB</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={isLeaving}
            style={[
              onlineMapStyles.sessionButton,
              onlineMapStyles.sessionButtonLeave,
            ]}
            onPress={() => void abandonRoom()}
          >
            <Text style={onlineMapStyles.sessionButtonText}>
              {t("onlineMap.leave")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Cenário e entidades compartilham a transformação; a AWS continua
          determinando todas as posições. HUD e controles ficam fora dela. */}
      <Animated.View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFillObject, { zIndex: 2 }, onlineCinematicStyle]}
      >
      {/* Recursos só existem depois de drop causado por dano confirmado pela AWS.
          A coleta é exclusivamente calculada no WildRaceRoom. */}
      {wildLootDrops.map((drop) => {
        const x =
          screenWidth * 0.42 +
          (drop.x - (me?.x ?? 0)) * ALPHA9_PIXELS_PER_SERVER_UNIT;
        if (x < -55 || x > screenWidth + 55) return null;
        return (
          <View
            key={`wild-loot-${drop.id}`}
            pointerEvents="none"
            style={[onlineMapStyles.lootDrop, { left: x, top: groundY - 24 }]}
          >
            <Text style={onlineMapStyles.lootDropText}>
              {WILD_LOOT_ICONS[drop.type]}
            </Text>
          </View>
        );
      })}
      {/* Alpha 11.2: reutiliza artes já existentes no jogo.
          Os objetos seguem coordenadas autoritativas dos hazards na AWS.
          Nenhum destes componentes aplica dano, física ou colisão local. */}
      {(race?.hazards ?? []).map((hazard) => {
        const x =
          screenWidth * 0.42 +
          (hazard.x - (me?.x ?? 0)) * ALPHA9_PIXELS_PER_SERVER_UNIT;
        if (hazard.kind === "bullet") {
          const intended = racePlayers.find(
            (player) => player.sessionId === hazard.targetId,
          );
          const targetScreenX = intended
            ? screenWidth * 0.42 +
              (intended.x - (me?.x ?? 0)) * ALPHA9_PIXELS_PER_SERVER_UNIT
            : undefined;
          return (
            <Alpha153BulletFlight
              key={`hazard-${hazard.id}`}
              // hazard.y é relativo ao solo e vem da AWS; manter a mesma faixa
              // vertical da carroceria, sem inventar uma segunda trajetória.
              x={x}
              y={groundY - ONLINE_PROJECTILE_CENTER_ABOVE_GROUND + hazard.y}
              targetX={targetScreenX}
            />
          );
        }
        if (hazard.kind === "oil_spit") {
          return (
            <OilSpitVisual
              key={`hazard-${hazard.id}`}
              x={x}
              groundY={groundY}
            />
          );
        }
        if (hazard.kind === "tnt") {
          return (
            <View
              key={`hazard-${hazard.id}`}
              pointerEvents="none"
              style={[
                onlineMapStyles.tntCrate,
                { left: x, top: groundY - PLAYER_SIZE },
              ]}
            >
              <View style={onlineMapStyles.tntBandTop} />
              <View style={onlineMapStyles.tntBandBottom} />
              <Text style={onlineMapStyles.tntCrateText}>TNT</Text>
            </View>
          );
        }
        return null;
      })}
      {/* Cada carro usa SEMPRE o carId do Schema, nunca o CarContext nem os bots. */}
      {racePlayers.map((player) => {
        const supported =
          WILD_CAR_IDS.includes(player.carId as WildCarId) &&
          Object.prototype.hasOwnProperty.call(carMaps, player.carId);
        const localCosmetics =
          player.sessionId === mySessionId && selectedCar === player.carId;
        const frontColor =
          player.colorFront ||
          (localCosmetics
            ? selectedColorFront
            : ALPHA9_COLORS[Math.max(0, player.slot) % ALPHA9_COLORS.length]);
        const backColor =
          player.colorBack || (localCosmetics ? selectedColorBack : frontColor);
        const visualEquipment = parseAlpha12Json<typeof selectedEquipment>(
          player.equipmentJson,
          localCosmetics ? selectedEquipment : ({} as typeof selectedEquipment),
        );
        const horizontalX = relativePositionValue(player.sessionId, player.x);
        const fx = alpha15Visual[player.sessionId];
        return (
          <Animated.View
            key={`online-car-${player.sessionId}`}
            pointerEvents="none"
            style={[
              onlineMapStyles.carAnchor,
              {
                left: screenWidth * 0.42,
                top: groundY - PLAYER_SIZE, // mesma altura e rodas na mesma pista
                zIndex: player.sessionId === mySessionId ? 9 : 8,
                transform: [{ translateX: horizontalX }],
                opacity: player.connected ? 1 : 0.45,
              },
            ]}
          >
            <RaceGroundLight
              online
              size={PLAYER_SIZE}
              ground={groundY}
              y={verticalPositionValue(player.sessionId, player.y)}
              mode={getRaceGroundLightMode({
                enabled: onlineFxEnabled && supported && player.connected && player.lives > 0 && !onlineSwapLocked,
                speedKmh: player.speed,
                grounded: player.grounded,
                drive: player.sessionId === mySessionId ? driveRef.current : 0,
                nitro: player.nitroRemaining > 0 || player.nitroPowerRemaining > 0,
              })}
            />
            <TireShadow online y={verticalPositionValue(player.sessionId, player.y)} ground={groundY} />
            <View style={onlineMapStyles.carTag}>
              <Text style={onlineMapStyles.carTagText} numberOfLines={1}>
                {player.sessionId === mySessionId
                  ? t("onlineMap.you")
                  : `${t("onlineMap.rival")} ${player.slot}`}{" "}
                · {player.carId.toUpperCase()}
              </Text>
              {player.nitroRemaining > 0 && (
                <Text style={onlineMapStyles.nitroFlag}>⚡ NITRO</Text>
              )}
              {!player.grounded && (
                <Text style={onlineMapStyles.nitroFlag}>
                  🪽 {t("onlineMap.inAir")}
                </Text>
              )}
              {player.slowRemaining > 0 && (
                <Text style={onlineMapStyles.slowFlag}>
                  🐌 SLOW {player.slowRemaining.toFixed(1)}s
                </Text>
              )}
              <Text style={onlineMapStyles.shieldFlag}>
                ❤️ {player.lives}/{player.maxLives}
              </Text>
              {player.chainsRemaining > 0 && (
                <Text style={onlineMapStyles.slowFlag}>⛓️ CHAINS</Text>
              )}
              {player.oilRemaining > 0 && (
                <Text style={onlineMapStyles.slowFlag}>🛢️ OIL</Text>
              )}
              {player.shieldCharges > 0 && (
                <Text style={onlineMapStyles.shieldFlag}>🛡️ SHIELD</Text>
              )}
              {(fx?.armorCharges ?? 0) > 0 && (
                <Text style={onlineMapStyles.shieldFlag}>
                  🦾 ARMOR ×{fx.armorCharges}
                </Text>
              )}
              {(fx?.ghostRemaining ?? 0) > 0 && (
                <Text style={onlineMapStyles.shieldFlag}>👻 GHOST</Text>
              )}
              {fx?.secondChanceReady && (
                <Text style={onlineMapStyles.shieldFlag}>❤️ SECOND CHANCE</Text>
              )}
              {(fx?.magnetRemaining ?? 0) > 0 && (
                <Text style={onlineMapStyles.shieldFlag}>🧲 MAGNET</Text>
              )}
              {(fx?.tornadoRemaining ?? 0) > 0 && (
                <Text style={onlineMapStyles.slowFlag}>🌪️ TORNADO</Text>
              )}
              {(fx?.bubbleRemaining ?? 0) > 0 && (
                <Text style={onlineMapStyles.slowFlag}>🫧 BUBBLE</Text>
              )}
              {player.nitroPowerRemaining > 0 && (
                <Text style={onlineMapStyles.nitroFlag}>
                  ⚡ POWER {player.nitroPowerRemaining.toFixed(1)}s
                </Text>
              )}
            </View>
            <Animated.View
              style={{
                width: PLAYER_SIZE,
                height: PLAYER_SIZE,
                justifyContent: "flex-end",
                alignItems: "center",
                transform: [
                  {
                    translateY: verticalPositionValue(
                      player.sessionId,
                      player.y,
                    ),
                  },
                  {
                    translateX: getHitVisual(player.sessionId).sway.interpolate(
                      {
                        inputRange: [-1, 0, 1],
                        outputRange: [-11, 0, 11],
                      },
                    ),
                  },
                  {
                    rotate: getHitVisual(player.sessionId).rotate.interpolate({
                      inputRange: [0, 720],
                      outputRange: ["0deg", "720deg"],
                    }),
                  },
                  { scale: getHitVisual(player.sessionId).swapScale },
                ],
              }}
            >
              <RaceVehicleTrail
                phase={onlineFxClock}
                mode={supported ? (onlineTrailModes[player.sessionId] ?? "none") : "none"}
                size={PLAYER_SIZE}
                renderWidth={onlineCarWidth}
                rival={player.sessionId !== mySessionId}
              />
              {player.slowRemaining > 0 && (
                <SlowSlowVisual variant="racer" size={PLAYER_SIZE} />
              )}
              {player.nitroPowerRemaining > 0 && (
                <View
                  pointerEvents="none"
                  style={onlineMapStyles.alpha153NitroAura}
                >
                  <Text style={onlineMapStyles.alpha153NitroAuraIcon}>⚡</Text>
                </View>
              )}
              {(fx?.magnetRemaining ?? 0) > 0 && (
                <View pointerEvents="none" style={styles.magnetAura}>
                  <Text style={styles.magnetAuraIcon}>🧲</Text>
                </View>
              )}
              {(fx?.bubbleRemaining ?? 0) > 0 &&
                !alpha153BubbleInFlight.includes(player.sessionId) && (
                  <BubbleLiftVisual
                    variant="trap"
                    x={0}
                    y={0}
                    targetSize={PLAYER_SIZE}
                    padding={10}
                    angle={0}
                  />
                )}
              {alpha153Cues
                .filter((cue) => cue.sessionId === player.sessionId)
                .map((cue) => (
                  <Alpha153CardBurst
                    key={`alpha153-burst-${cue.id}`}
                    cardId={cue.cardId}
                    blocked={cue.blocked}
                  />
                ))}
              {/* Os ícones Alpha 15 foram substituídos por efeitos reais na Alpha 15.3. */}
              {empVisualTarget === player.sessionId && (
                <EmpPulseVisual size={PLAYER_SIZE} paused={false} />
              )}
              {supported ? (
                <DefenseCardVisual
                  size={PLAYER_SIZE}
                  shieldCharges={player.shieldCharges}
                  armorCharges={fx?.armorCharges ?? 0}
                  isGhost={(fx?.ghostRemaining ?? 0) > 0}
                  secondChanceReady={fx?.secondChanceReady ?? false}
                  isInvincible={player.hitInvulnerableRemaining > 0}
                  event={onlineDefenseVisuals[player.sessionId]}
                >
                  <View style={onlineMapStyles.carContent}>
                    <Carro
                      carType={player.carId as CarKey}
                      carColorFront={frontColor}
                      carColorBack={backColor}
                      paintFinishId={
                        (player.finishId ||
                          (localCosmetics
                            ? selectedFinishId
                            : "solid")) as typeof selectedFinishId
                      }
                      equipment={visualEquipment}
                      speed={player.speed / KMH_PER_PHYSICS_UNIT}
                      skin="default"
                      renderWidth={onlineCarWidth}
                    />
                  </View>
                </DefenseCardVisual>
              ) : (
                <View style={onlineMapStyles.unsupportedCar}>
                  <Text style={onlineMapStyles.unsupportedText}>
                    {t("onlineMap.unknownCar")}:{" "}
                    {player.carId || t("onlineMap.noId")}
                  </Text>
                </View>
              )}
            </Animated.View>
            <RaceImpactBurst
              event={onlineImpactEvents[player.sessionId]}
              enabled={onlineFxEnabled && player.connected}
              size={PLAYER_SIZE}
              liftY={verticalPositionValue(player.sessionId, player.y)}
            />
          </Animated.View>
        );
      })}

      {/* Eventos gráficos breves; a AWS já computou o resultado. */}
      {visualImpacts.map((effect) => (
        <ExplosionVisual
          key={`alpha12-impact-${effect.id}`}
          x={
            screenWidth * 0.42 +
            (effect.x - (me?.x ?? 0)) * ALPHA9_PIXELS_PER_SERVER_UNIT
          }
          y={groundY - PLAYER_SIZE}
        />
      ))}
      {/* A bolha percorre visualmente o caminho confirmado; a vítima é do servidor. */}
      {alpha153Bubbles.map((effect) => (
        <View
          key={`alpha153-bubble-${effect.id}`}
          pointerEvents="none"
          style={{
            position: "absolute",
            zIndex: 13,
            left:
              screenWidth * 0.42 +
              (effect.callerX - (me?.x ?? 0)) * ALPHA9_PIXELS_PER_SERVER_UNIT +
              (PLAYER_SIZE - ONLINE_BUBBLE_VISUAL_SIZE) / 2,
            top:
              groundY -
              ONLINE_PROJECTILE_CENTER_ABOVE_GROUND -
              ONLINE_BUBBLE_VISUAL_SIZE / 2 +
              effect.callerY,
          }}
        >
          <Alpha153BubbleTravel
            distance={
              (effect.targetX - effect.callerX) * ALPHA9_PIXELS_PER_SERVER_UNIT
            }
            heightDifference={effect.targetY - effect.callerY}
          />
        </View>
      ))}
      {/* TornadoVisual do OFFLINE: somente desenho, sem chamar handleTornadoHit. */}
      {alpha153Tornados.map((effect) => (
        <TornadoVisual
          key={`alpha153-tornado-${effect.id}`}
          callerX={
            screenWidth * 0.42 +
            (effect.callerX - (me?.x ?? 0)) * ALPHA9_PIXELS_PER_SERVER_UNIT
          }
          callerY={groundY - PLAYER_SIZE}
          victims={[
            {
              id: effect.targetSessionId,
              x:
                screenWidth * 0.42 +
                ((racePlayers.find(
                  (p) => p.sessionId === effect.targetSessionId,
                )?.x ?? effect.targetX) -
                  (me?.x ?? 0)) *
                  ALPHA9_PIXELS_PER_SERVER_UNIT,
              y:
                groundY -
                PLAYER_SIZE +
                (racePlayers.find((p) => p.sessionId === effect.targetSessionId)
                  ?.y ?? 0),
            },
          ]}
          onHitVictim={() => {
            // Não decidir impacto pela posição/interpolação do componente visual.
            // alpha16-launch da AWS é o único evento que inicia salto/giro.
          }}
          onComplete={() => {
            setAlpha153Tornados((prev) =>
              prev.filter((fx) => fx.id !== effect.id),
            );
          }}
        />
      ))}
      {/* Chains é um estado imposto pelo servidor; a corrente é somente visual. */}
      {phase === "racing" &&
        me &&
        rival &&
        (me.chainsRemaining > 0 || rival.chainsRemaining > 0) &&
        (() => {
          const attacker = me.chainsRemaining > 0 ? rival : me;
          const target = me.chainsRemaining > 0 ? me : rival;
          const toScreen = (worldX: number) =>
            screenWidth * 0.42 +
            (worldX - me.x) * ALPHA9_PIXELS_PER_SERVER_UNIT +
            PLAYER_SIZE / 2;
          return (
            <CorrenteVisual
              callerX={toScreen(attacker.x)}
              callerY={groundY - PLAYER_SIZE / 2}
              targetX={toScreen(target.x)}
              targetY={groundY - PLAYER_SIZE / 2}
            />
          );
        })()}
      </Animated.View>

      {phase === "racing" && (me?.slowRemaining ?? 0) > 0 && (
        <SlowSlowVisual variant="screen" />
      )}
      {phase === "racing" && (myAlpha15?.blindRemaining ?? 0) > 0 && (
        <View pointerEvents="none" style={styles.blindEffect} />
      )}
      {/* Semáforo da largada offline; física e validação dos toques permanecem na AWS. */}
      {canPerfectTap && (
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={tapPerfectStart}
          style={[
            styles.miniGameBtn,
            {
              position: "absolute",
              zIndex: 100,
              elevation: 30,
              left: Math.min(screenWidth - 76, onlineTapPosition.left),
              top: Math.min(screenHeight - 140, onlineTapPosition.top),
            },
          ]}
        >
          <Text style={styles.miniGameBtnText}>⚡</Text>
        </TouchableOpacity>
      )}
      {((phase === "countdown" && !dropped) || onlineStartGoVisible) && (
        <View
          pointerEvents="none"
          style={[styles.overlay, onlineMapStyles.onlineStartOverlay]}
        >
          {phase === "countdown" ? (
            onlineTrafficStep !== null && onlineTrafficStep > 3 ? (
              <Text style={styles.titleText}>{t("onlineMap.preparing")}</Text>
            ) : (
              <View style={styles.trafficLightContainer}>
                <View
                  style={[
                    styles.light,
                    {
                      backgroundColor:
                        (onlineTrafficStep ?? 4) <= 3 ? "#00D084" : "#FF3B30",
                    },
                  ]}
                />
                <View
                  style={[
                    styles.light,
                    {
                      backgroundColor:
                        (onlineTrafficStep ?? 4) <= 2 ? "#00D084" : "#FF3B30",
                    },
                  ]}
                />
                <View
                  style={[
                    styles.light,
                    {
                      backgroundColor:
                        (onlineTrafficStep ?? 4) <= 1 ? "#00D084" : "#FF3B30",
                    },
                  ]}
                />
              </View>
            )
          ) : (
            <Text style={[styles.titleText, { color: "#00D084" }]}>
              {t("onlineMap.go")}
            </Text>
          )}
        </View>
      )}

      {problem !== "" && (
        <View style={onlineMapStyles.warningPanel}>
          <Text style={onlineMapStyles.warningText}>{problem}</Text>
        </View>
      )}

      {(phase === "paused" || dropped) && (
        <View style={onlineMapStyles.centerNotice} pointerEvents="none">
          <Text style={onlineMapStyles.noticeText}>
            ⏸️ {t("onlineMap.waitingReconnect")}
          </Text>
          <Text style={onlineMapStyles.noticeDetail}>
            {t("onlineMap.noLocalMovement")}
          </Text>
        </View>
      )}
      {phase === "finished" && (
        <View style={onlineMapStyles.centerNotice}>
          <Text style={onlineMapStyles.finishTitle}>{finishState}</Text>
          <Text style={onlineMapStyles.noticeDetail}>
            {race?.finishReason || t("onlineMap.confirmedResult")}
          </Text>
          <Text style={onlineMapStyles.noticeDetail}>
            {alpha17FinishStatus || t("onlineMap.pendingCredit")}
          </Text>
          {alpha17SyncFailed && (
            <TouchableOpacity
              style={onlineMapStyles.readyButton}
              onPress={() => {
                alpha17FinishLockRef.current = false;
                setAlpha17Retry((value) => value + 1);
              }}
            >
              <Text style={onlineMapStyles.readyText}>
                {t("onlineMap.syncAgain")}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      {phase === "waiting" && canReady && (
        <View style={onlineMapStyles.centerNotice}>
          <Text style={onlineMapStyles.noticeText}>
            {t("onlineMap.readyQuestion")}
          </Text>
          <TouchableOpacity
            style={onlineMapStyles.readyButton}
            onPress={() => sendCommand("ready", true)}
          >
            <Text style={onlineMapStyles.readyText}>
              {t("onlineMap.imReady")}
            </Text>
          </TouchableOpacity>
        </View>
      )}
      {phase === "waiting" && me?.ready && (
        <View style={onlineMapStyles.centerNotice} pointerEvents="none">
          <Text style={onlineMapStyles.noticeText}>
            {onlineEntry.stage === "loading"
              ? "🏎️ AGUARDANDO OS MAPAS CARREGAREM..."
              : t("onlineMap.waitingDriver")}
          </Text>
          {onlineEntry.stage === "loading" && (
            <Text style={onlineMapStyles.noticeDetail}>
              {onlineEntry.loadedSessions.length} de {race?.players.length ?? 2}{" "}
              pilotos prontos na pista
            </Text>
          )}
        </View>
      )}

      {/* ALPHA 11: os 4 slots do HUD sao sincronizados pela AWS.
          Boost, cooldowns, buffs e escudo nao sao calculados no cliente. */}
      <View style={styles.bottomHud}>
        <View style={styles.bottomHudLeft}>
          <View style={styles.deckPanel}>
            <View style={styles.deckHandContainer}>
              {deck.map((cardId, index) => {
                const card = getCardDefinition(cardId);
                if (!card) return null;
                const available = cardAvailable(cardId);
                const enabled = ALPHA12_ENABLED.has(cardId);
                const cost = ALPHA13_COST[cardId] ?? card.cost;
                const seconds = Math.max(0, Math.ceil(cardCooldown(cardId)));
                const swapLocked = cardId === "swap" && phase === "racing" && onlineSwapLocked;
                const status = available ? undefined :
                  !me?.battleSyncReady ? "⚠️" :
                  !canDrive ? "⏳" :
                  cardPending ? "..." :
                  (me?.boost ?? 0) < cost ? "💧" : "⏳";
                return (
                  <RaceCardTile
                    key={`alpha11-card-${index}-${cardId}`}
                    card={card}
                    cost={cost}
                    seconds={seconds}
                    locked={!enabled || swapLocked}
                    disabled={!enabled || swapLocked}
                    status={status}
                    onPress={() => tryOnlineCard(cardId)}
                  />
                );
              })}
            </View>
            <RaceBoostMeter
              value={me?.boost ?? 0}
              max={10}
              lives={me?.lives ?? 5}
            />
            {me && !me.battleSyncReady && (
              <Text style={onlineMapStyles.schemaMissingLabel}>
                {t("onlineMap.schemaMissing")}
              </Text>
            )}
          </View>
        </View>
        <View style={styles.bottomHudRight}>
          <View style={styles.performanceRow}>
            <TouchableOpacity
              activeOpacity={canNitro ? 0.72 : 1}
              disabled={!canNitro}
              onPress={() => sendCommand("nitro-activate", {})}
              style={[styles.nitroBtn, !canNitro && styles.nitroBtnDisabled]}
            >
              <Text style={styles.nitroBtnIcon}>⚡</Text>
              <Text
                style={[
                  styles.nitroBtnText,
                  !canNitro && styles.nitroBtnTextDisabled,
                ]}
              >
                NITRO
              </Text>
            </TouchableOpacity>
            <RaceVacuumMeter
              percent={me?.nitroCharge ?? 0}
              ready={(me?.nitroCharge ?? 0) >= 99.99}
              label={t("onlineMap.vacuum")}
            />
            <TouchableOpacity
              activeOpacity={canJump ? 0.7 : 1}
              disabled={!canJump}
              onPress={() => sendCommand("alpha16-jump", {})}
              style={[
                styles.nitroBtn,
                styles.jumpBtn,
                !canJump && styles.nitroBtnDisabled,
              ]}
            >
              <Text style={styles.nitroBtnIcon}>🪽</Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[
                  styles.nitroBtnText,
                  styles.jumpBtnText,
                  !canJump && styles.nitroBtnTextDisabled,
                ]}
              >
                {t("onlineMap.jump")}
              </Text>
            </TouchableOpacity>
            <View style={styles.speedometer}>
              <Text
                style={[
                  styles.speedometerValue,
                  (me?.nitroRemaining ?? 0) > 0 && styles.speedometerValueNitro,
                ]}
              >
                {Math.max(0, Math.round(me?.speed ?? 0))}
              </Text>
              <Text style={styles.speedometerUnit}>
                {t("onlineMap.awsSpeed")}
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.analogPanel,
              !canDrive && onlineMapStyles.disabledAnalog,
            ]}
          >
            <Text style={[styles.analogSideLabel, styles.analogBrakeLabel]}>
              {t("onlineMap.brake")}
            </Text>
            <View
              {...stickResponder.panHandlers}
              style={styles.analogTrack}
              onLayout={(e) => {
                stickWidthRef.current = e.nativeEvent.layout.width;
              }}
            >
              <View style={styles.analogBrakeZone} />
              <View style={styles.analogThrottleZone} />
              <View style={styles.analogCenterMark} />
              <Animated.View
                style={[
                  styles.analogKnob,
                  { transform: [{ translateX: stickX }] },
                ]}
              >
                <View style={styles.analogKnobInner} />
              </Animated.View>
            </View>
            <Text style={[styles.analogSideLabel, styles.analogThrottleLabel]}>
              {t("onlineMap.accelerate")}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

// O isolamento entre componentes impede que qualquer effect/game loop offline
// execute quando a rota veio do WildOnlineLab.
export default function Mapa(props: MapaProps) {
  const params = useLocalSearchParams<{ mode?: string }>();
  return params.mode === "onlineAlpha9" ? (
    <OnlineAlpha9Mapa />
  ) : (
    <OfflineMapa {...props} />
  );
}

const onlineMapStyles = StyleSheet.create({
  lootScore: {
    alignSelf: "flex-end",
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 4,
    backgroundColor: HUD.panel,
    borderWidth: 1,
    borderColor: HUD.strokeSoft,
  },
  lootScoreText: { fontSize: 11, fontWeight: "800", color: "#FFFFFF" },
  lootDrop: {
    position: "absolute",
    zIndex: 12,
    width: 27,
    height: 27,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(25,22,33,0.75)",
    borderColor: "rgba(255,255,255,0.75)",
    borderWidth: 1,
  },
  lootDropText: { fontSize: 15 },
  // Acima dos HUDs online; a apresentação usa trafficLightContainer/light
  // originais do OfflineMapa para manter o mesmo visual de largada.
  onlineStartOverlay: { zIndex: 80, elevation: 80 },
  alpha15EffectIcon: { fontSize: 18, textAlign: "center" },
  alpha153Burst: {
    position: "absolute",
    alignSelf: "center",
    top: -28,
    zIndex: 19,
    width: 36,
    height: 36,
    borderWidth: 2.5,
    borderRadius: 22,
    backgroundColor: "rgba(10,13,24,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  alpha153BurstIcon: { fontSize: 19, textAlign: "center" },
  alpha153NitroAura: {
    position: "absolute",
    top: 3,
    left: -8,
    width: 60,
    height: 40,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: "rgba(45,233,255,0.85)",
    backgroundColor: "rgba(10,207,255,0.16)",
    zIndex: 0,
  },
  alpha153NitroAuraIcon: {
    fontSize: 15,
    position: "absolute",
    left: -11,
    top: 9,
  },
  tntCrate: {
    position: "absolute",
    width: PLAYER_SIZE,
    height: PLAYER_SIZE,
    backgroundColor: "#B22222",
    borderWidth: 2,
    borderColor: "#8B0000",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 7,
  },
  tntBandTop: {
    position: "absolute",
    width: "100%",
    height: 4,
    backgroundColor: "#8B0000",
    top: 10,
  },
  tntBandBottom: {
    position: "absolute",
    width: "100%",
    height: 4,
    backgroundColor: "#8B0000",
    bottom: 10,
  },
  tntCrateText: {
    color: "#FFF",
    fontSize: 24,
    fontWeight: "900",
    textShadowColor: "#000",
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  // Pista única: as artes têm a mesma coordenada Y.
  carAnchor: {
    position: "absolute",
    width: PLAYER_SIZE,
    height: PLAYER_SIZE,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  carContent: {
    width: "200%",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  carTag: {
    position: "absolute",
    bottom: 65,
    alignSelf: "center",
    minWidth: 76,
    borderRadius: 7,
    paddingHorizontal: 5,
    paddingVertical: 2,
    backgroundColor: "rgba(12,15,24,0.88)",
    alignItems: "center",
  },
  carTagText: { color: "#FFF", fontSize: 8, fontWeight: "900" },
  nitroFlag: { color: "#00FFFF", fontSize: 8, fontWeight: "900" },
  slowFlag: { color: "#FFDB68", fontSize: 8, fontWeight: "900" },
  shieldFlag: { color: "#61B8FF", fontSize: 8, fontWeight: "900" },
  unsupportedCar: {
    width: 130,
    borderRadius: 8,
    backgroundColor: "#A83232",
    padding: 5,
  },
  unsupportedText: { color: "#FFF", fontSize: 9, fontWeight: "800" },
  offlineRacer: { opacity: 0.43 },
  racerHudMetres: { color: "#B9FFDF", fontSize: 8, fontWeight: "800" },
  connectionPill: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    marginTop: 5,
    borderRadius: 5,
    backgroundColor: HUD.panel,
    borderWidth: 1,
    borderColor: HUD.strokeSoft,
  },
  smallHint: { color: "#FFF", fontSize: 8, fontWeight: "800" },
  physicsWarningLabel: { color: "#FFCA7D", fontSize: 8, fontWeight: "900" },
  phaseChip: {
    marginTop: 5,
    borderRadius: 5,
    paddingVertical: 4,
    paddingHorizontal: 7,
    backgroundColor: HUD.panel,
    alignItems: "center",
  },
  phaseChipTitle: { color: "#FFD60A", fontSize: 8, fontWeight: "900" },
  phaseChipInfo: { color: "#DDD", fontSize: 7, fontWeight: "700" },
  sessionActions: { flexDirection: "row", gap: 5, marginTop: 5 },
  sessionButton: {
    backgroundColor: HUD.surface,
    borderRadius: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  sessionButtonLeave: { backgroundColor: "rgba(160,33,48,0.92)" },
  sessionButtonText: { color: "#FFF", fontWeight: "900", fontSize: 9 },
  inactiveCard: { position: "relative" },
  schemaMissingLabel: {
    color: "#FF6767",
    fontSize: 8,
    fontWeight: "900",
    textAlign: "center",
  },
  disabledAnalog: { opacity: 0.42 },
  warningPanel: {
    position: "absolute",
    bottom: BOTTOM_HUD_HEIGHT + 7,
    left: 12,
    right: 12,
    backgroundColor: "rgba(180,20,20,0.93)",
    padding: 7,
    borderRadius: 8,
    zIndex: 55,
  },
  warningText: {
    color: "#FFF",
    fontSize: 10,
    fontWeight: "800",
    textAlign: "center",
  },
  centerNotice: {
    position: "absolute",
    top: "37%",
    alignSelf: "center",
    zIndex: 45,
    backgroundColor: "rgba(7,12,21,0.88)",
    borderRadius: 16,
    padding: 16,
    minWidth: 245,
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  noticeText: {
    color: "#FFD60A",
    fontSize: 15,
    fontWeight: "900",
    textAlign: "center",
  },
  finishTitle: { color: "#00D084", fontSize: 25, fontWeight: "900" },
  noticeDetail: { color: "#FFF", fontSize: 11, textAlign: "center" },
  readyButton: {
    backgroundColor: "#00A86B",
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#FFF",
  },
  readyText: { color: "#FFF", fontSize: 12, fontWeight: "900" },
});
