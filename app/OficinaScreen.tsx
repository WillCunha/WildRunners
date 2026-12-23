import CarColorPicker from '@/components/CarColorPicker';
import CarEquipmentLayers from '@/components/Game/CarEquipmentLayers';
import SkiaCarBody from '@/components/Game/SkiaCarBody';
import WildBackButton from '@/components/ui/WildBackButton';
import { useCarSelection } from '@/context/CarContext';
import { useLanguage } from '@/context/LanguageContext';
import { beginOnlinePlayerMutation, confirmOnlinePlayerMutation } from '@/src/services/sync/onlinePlayerMutation';
import { usePlayerStore } from '@/src/store/playerStore';
import type { EquippedCarEquipment, PaintFinishId } from '@/src/types/playerTypes';
import { getAvailableEquipmentCategories, type EquipmentCategory, type CarEquipment } from '@/src/utils/carEquipments';
import { carMaps } from '@/src/utils/carMaps';
import { getEquipmentAccentColor } from '@/src/utils/equipmentAccent';
import { CAR_PAINT_FINISHES, DEFAULT_CAR_PAINT } from '@/src/utils/carPaints';
import { getPlayerLevel } from '@/src/utils/progression';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import {
    Alert,
    Image,
    ImageSourcePropType,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions
} from 'react-native';

const MAX_LEVEL = 10;
const BASE_COST = 50;
const ACCENT = '#FFD60A';
// Paleta simples para o decalque. O branco é a opção padrão.
const DECAL_COLORS = [
    '#FFFFFF', '#111827', '#A855F7', '#FFD60A', '#FF3B30',
    '#FF8A00', '#32D74B', '#00C2FF', '#FF4DCC', '#C0C0C0',
] as const;

type CarKey = keyof typeof carMaps;
type PartCategory = 'motor' | 'spray' | 'engrenagem';

type CarCanvasProps = {
    carId: CarKey;
    width: number;
    colorFront: string;
    colorBack: string;
    finishId: PaintFinishId;
    equipment: EquippedCarEquipment;
};

type StatBarProps = {
    label: string;
    progress: number;
    level: number;
};

const CarCanvas = React.memo(
    ({ carId, width, colorFront, colorBack, finishId, equipment }: CarCanvasProps) => {
        const car = carMaps[carId];
        const scale = width / car.baseSize.width;
        const height = car.baseSize.height * scale;
        const { t } = useLanguage();

        return (
            <View style={{ width, height }}>
                <SkiaCarBody
                    carId={carId}
                    width={width}
                    primaryColor={colorFront}
                    secondaryColor={colorBack}
                    finishId={finishId}
                    style={styles.carLayer}
                />

                <CarEquipmentLayers
                    carId={carId}
                    width={width}
                    height={height}
                    equipped={equipment}
                />

                <Image
                    source={car.wheelImage as ImageSourcePropType}
                    resizeMode="contain"
                    style={[
                        styles.wheel,
                        {
                            width: car.wheels.oficina.size.width * scale,
                            height: car.wheels.oficina.size.height * scale,
                            left: car.wheels.oficina.rodaTras.x * scale,
                            bottom: car.wheels.oficina.rodaTras.y * scale,
                        },
                    ]}
                />
                <Image
                    source={car.wheelImage as ImageSourcePropType}
                    resizeMode="contain"
                    style={[
                        styles.wheel,
                        {
                            width: car.wheels.oficina.size.width * scale,
                            height: car.wheels.oficina.size.height * scale,
                            left: car.wheels.oficina.rodaFrente.x * scale,
                            bottom: car.wheels.oficina.rodaFrente.y * scale,
                        },
                    ]}
                />
            </View>
        );
    },
);

const StatBar = ({
    label,
    progress,
    level,
}: StatBarProps) => {
    const { t } = useLanguage();

    return (
        <View style={styles.statBlock}>
            <View style={styles.statHeader}>
                <Text style={styles.statLabel}>
                    {label}
                </Text>

                <Text style={styles.statValue}>
                    {t('workshop.levelShort')} {level}
                </Text>
            </View>

            <View style={styles.statTrack}>
                <View
                    style={[
                        styles.statFill,
                        {
                            width: `${Math.max(
                                4,
                                Math.min(100, progress),
                            )}%`,
                        },
                    ]}
                />

                <View style={styles.statMarkerOne} />
                <View style={styles.statMarkerTwo} />
            </View>
        </View>
    );
};

export default function OficinaScreen() {
    const { width, height } = useWindowDimensions();
    const isCompactLandscape = height < 430;
    const { t } = useLanguage();

    const {
        selectedCar,
        selectedColorFront,
        selectedColorBack,
        setSelectedColorFront,
        setSelectedColorBack,
        setSelectedFinishId,
        setSelectedEquipment,
    } = useCarSelection();

    const profile = usePlayerStore(state => state.profile);
    const upgradeCar = usePlayerStore(state => state.upgradeCar);
    const applyCarPaint = usePlayerStore(state => state.applyCarPaint);
    const purchaseAndEquipEquipment = usePlayerStore(state => state.purchaseAndEquipEquipment);
    const setEquippedEquipment = usePlayerStore(state => state.setEquippedEquipment);
    const setDecalColor = usePlayerStore(state => state.setDecalColor);

    const carId = selectedCar as CarKey;
    const carData = carMaps[carId];
    const ownedCar = profile?.garage?.[selectedCar];
    const playerLevel = getPlayerLevel(profile?.xp ?? 0);

    const fallbackEquipment: EquippedCarEquipment = {
        frontBumper: null,
        rearBumper: null,
        spoiler: null,
        sideSkirt: null,
        decalque: null,
        decalColor: '#FFFFFF',
    };

    const savedPaint = ownedCar?.customization?.paint ?? {
        ...DEFAULT_CAR_PAINT,
        primaryColor: selectedColorFront || DEFAULT_CAR_PAINT.primaryColor,
        secondaryColor: selectedColorBack || DEFAULT_CAR_PAINT.secondaryColor,
    };
    const savedEquipment = ownedCar?.customization?.equipment ?? fallbackEquipment;

    const [workshopMode, setWorkshopMode] = React.useState<'upgrades' | 'customization'>('upgrades');
    const [customCategory, setCustomCategory] = React.useState<'paint' | EquipmentCategory>('paint');
    const [activeColorLayer, setActiveColorLayer] = React.useState<'primary' | 'secondary'>('primary');
    const [previewPaint, setPreviewPaint] = React.useState(savedPaint);
    const [previewEquipment, setPreviewEquipment] = React.useState<EquippedCarEquipment>(savedEquipment);
    const upgradesScrollRef = React.useRef<ScrollView>(null);

    const beginWorkshopMutation = React.useCallback(async () => {
        const start = await beginOnlinePlayerMutation();
        if (!start.online) {
            Alert.alert(
                'WILD NETWORK',
                'Oficina e compras precisam de internet. As corridas continuam disponíveis offline.',
            );
            return null;
        }
        return start.before;
    }, []);

    const confirmWorkshopMutation = React.useCallback(async (before: any) => {
        const confirmed = await confirmOnlinePlayerMutation(before);
        if (!confirmed) {
            Alert.alert(
                'WILD NETWORK',
                'A alteração não foi confirmada no servidor e foi revertida neste dispositivo. Tente novamente com conexão estável.',
            );
        }
        return confirmed;
    }, []);

    React.useEffect(() => {
        setPreviewPaint(savedPaint);
        setPreviewEquipment(savedEquipment);
    }, [selectedCar, ownedCar]);

    React.useEffect(() => {
        requestAnimationFrame(() => {
            upgradesScrollRef.current?.scrollTo({
                y: 0,
                animated: false,
            });
        });
    }, [workshopMode]);

    const availableEquipmentCategories = React.useMemo(
        () => getAvailableEquipmentCategories(String(carId)),
        [carId],
    );

    if (!profile || !carData || !ownedCar) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <StatusBar hidden={true} />

                <View style={styles.errorContainer}>
                    <Text style={styles.errorEyebrow}>
                        {t('workshop.carNotFound.eyebrow')}
                    </Text>

                    <Text style={styles.errorTitle}>
                        {t('workshop.carNotFound.title')}
                    </Text>

                    <Text style={styles.errorText}>
                        {t('workshop.carNotFound.message')}
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    const myParts = profile.parts;

    const calculateProgress = (level = 1) =>
        Math.min(
            100,
            Math.max(0, ((level - 1) / (MAX_LEVEL - 1)) * 100),
        );

    const speedLevel = ownedCar.motor.speedLevel;
    const accelerationLevel = ownedCar.motor.accelerationLevel;
    const jumpLevel = ownedCar.motor.jumpPowerLevel;
    const defenseLevel = ownedCar.engrenagem.defenseLevel;

    const previewWidth = Math.min(
        isCompactLandscape ? width * 0.42 : width * 0.46,
        isCompactLandscape ? 385 : 465,
    );

    const getResourceName = (
        category: PartCategory,
    ) => {
        if (category === 'motor') {
            return t('workshop.resources.engineParts');
        }

        if (category === 'engrenagem') {
            return t('workshop.resources.gears');
        }

        return t('workshop.resources.sprays');
    };

    const renderUpgradeItem = (
        title: string,
        subtitle: string,
        currentLevel: number,
        partCategory: PartCategory,
        statKey: any,
        icon: string,
    ) => {
        const isMaxed = currentLevel >= MAX_LEVEL;
        const upgradeCost = currentLevel * BASE_COST;
        const balance = myParts[partCategory] ?? 0;
        const canAfford = balance >= upgradeCost;
        const progress = calculateProgress(currentLevel);

        const handleUpgrade = async () => {
            if (isMaxed) {
                return;
            }

            const before = await beginWorkshopMutation();
            if (!before) return;

            const success = upgradeCar(
                selectedCar,
                partCategory,
                statKey,
                upgradeCost,
            );

            if (!success) {
                Alert.alert(
                    t('workshop.insufficientResourcesTitle'),
                    t('workshop.insufficientResourcesMessage', {
                        cost: upgradeCost,
                        resource: getResourceName(partCategory),
                    }),
                );
                return;
            }

            await confirmWorkshopMutation(before);
        };

        return (
            <View key={`${partCategory}-${statKey}`} style={styles.upgradeCard}>
                <View style={styles.upgradeCardHeader}>
                    <View style={styles.upgradeIconBox}>
                        <Text style={styles.upgradeIcon}>{icon}</Text>
                    </View>

                    <View style={styles.upgradeIdentity}>
                        <Text style={styles.upgradeTitle}>{title}</Text>
                        <Text style={styles.upgradeSubtitle}>{subtitle}</Text>
                    </View>

                    <View style={styles.levelBadge}>
                        <Text style={styles.levelBadgeLabel}> {t('workshop.level')}</Text>
                        <Text style={styles.levelBadgeValue}>
                            {currentLevel}/{MAX_LEVEL}
                        </Text>
                    </View>
                </View>

                <View style={styles.upgradeTrack}>
                    <View
                        style={[
                            styles.upgradeTrackFill,
                            { width: `${Math.max(4, progress)}%` },
                        ]}
                    />
                    <View style={styles.upgradeMarkerOne} />
                    <View style={styles.upgradeMarkerTwo} />
                </View>

                <View style={styles.upgradeFooter}>
                    <View>
                        <Text style={styles.costLabel}>
                            {isMaxed
                                ? t('workshop.status')
                                : t('workshop.nextLevelCost')}
                        </Text>
                        <Text
                            style={[
                                styles.costValue,
                                !canAfford && !isMaxed && styles.costValueLow,
                            ]}
                        >
                            {isMaxed
                                ? t('workshop.upgradeComplete')
                                : `${icon} ${upgradeCost}  •  ${t(
                                    'workshop.balance',
                                )} ${balance}`}
                        </Text>
                    </View>

                    <TouchableOpacity
                        activeOpacity={0.84}
                        onPress={handleUpgrade}
                        disabled={isMaxed}
                        style={[
                            styles.upgradeButton,
                            !canAfford && !isMaxed && styles.upgradeButtonLowBalance,
                            isMaxed && styles.upgradeButtonMaxed,
                        ]}
                    >
                        <Text
                            style={[
                                styles.upgradeButtonText,
                                !canAfford &&
                                !isMaxed &&
                                styles.upgradeButtonTextLow,
                                isMaxed &&
                                styles.upgradeButtonTextMaxed,
                            ]}
                        >
                            {isMaxed
                                ? t('workshop.maximum')
                                : canAfford
                                    ? t('workshop.install')
                                    : t('workshop.noParts')}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    };

    const handleApplyPaint = async () => {
        const finish = CAR_PAINT_FINISHES[previewPaint.finishId];
        const before = await beginWorkshopMutation();
        if (!before) return;

        const result = applyCarPaint(
            String(carId),
            previewPaint,
            finish.requiredLevel,
            finish.price,
        );

        if (result === 'level_locked') {
            Alert.alert(
                t('workshop.paintLockedTitle'),
                t('workshop.availableFromLevel', {
                    level: finish.requiredLevel,
                }),
            );
            return;
        }

        if (result === 'insufficient_spray') {
            Alert.alert(
                t('workshop.insufficientSprayTitle'),
                t('workshop.insufficientSprayMessage', {
                    price: finish.price,
                }),
            );
            return;
        }

        if (
            result === 'invalid' ||
            result === 'car_not_owned' ||
            result === 'no_profile'
        ) {
            Alert.alert(
                t('workshop.applyPaintErrorTitle'),
                t('workshop.applyPaintErrorMessage'),
            );
            return;
        }

        if (!(await confirmWorkshopMutation(before))) return;

        setSelectedColorFront(previewPaint.primaryColor);
        setSelectedColorBack(previewPaint.secondaryColor);
        setSelectedFinishId(previewPaint.finishId);
    };

    const handleEquipmentAction = async (
        category: ReturnType<typeof getAvailableEquipmentCategories>[number],
        item: CarEquipment,
    ) => {
        const accentColor = item.accentImage != null
            ? getEquipmentAccentColor(previewEquipment, item)
            : undefined;
        const before = await beginWorkshopMutation();
        if (!before) return;

        const owned = ownedCar.customization?.ownedEquipment?.includes(item.id) ?? false;
        const result = owned
            ? (setEquippedEquipment(String(carId), category.slot, item.id, accentColor) ? 'equipped' : 'invalid')
            : purchaseAndEquipEquipment(
                String(carId),
                category.slot,
                item.id,
                item.requiredLevel,
                item.price,
                accentColor,
            );

        if (result === 'level_locked') {
            Alert.alert(
                t('workshop.partLockedTitle'),
                t('workshop.availableFromLevel', {
                    level: item.requiredLevel,
                }),
            );
            return;
        }

        if (result === 'insufficient_spray') {
            Alert.alert(
                t('workshop.insufficientSprayTitle'),
                t('workshop.insufficientSprayMessage', {
                    price: item.price,
                }),
            );
            return;
        }

        if (
            result === 'invalid' ||
            result === 'car_not_owned' ||
            result === 'no_profile'
        ) {
            Alert.alert(
                t('workshop.equipErrorTitle'),
                t('workshop.equipErrorMessage'),
            );
            return;
        }

        if (!(await confirmWorkshopMutation(before))) return;

        const confirmedEquipment = usePlayerStore.getState().profile?.garage?.[carId]?.customization?.equipment;
        if (confirmedEquipment) {
            setPreviewEquipment(confirmedEquipment);
            setSelectedEquipment(confirmedEquipment);
        }
    };

    // O toque no desenho/cor é somente uma PRÉVIA. Um único clique neste botão
    // compra (se necessário), equipa e salva a cor numa mesma confirmação cloud.
    const handleApplyDecal = async (category: ReturnType<typeof getAvailableEquipmentCategories>[number]) => {
        const decalId = previewEquipment.decalque;
        const item = category.items.find(candidate => candidate.id === decalId);
        if (!item) return;

        const color = previewEquipment.decalColor ?? '#FFFFFF';
        const before = await beginWorkshopMutation();
        if (!before) return;

        const owned = ownedCar.customization?.ownedEquipment?.includes(item.id) ?? false;
        const result = owned
            ? (setEquippedEquipment(String(carId), 'decalque', item.id) ? 'equipped' : 'invalid')
            : purchaseAndEquipEquipment(String(carId), 'decalque', item.id, item.requiredLevel, item.price);

        if (result === 'level_locked') {
            Alert.alert(t('workshop.partLockedTitle'), t('workshop.availableFromLevel', { level: item.requiredLevel }));
            return;
        }
        if (result === 'insufficient_spray') {
            Alert.alert(t('workshop.insufficientSprayTitle'), t('workshop.insufficientSprayMessage', { price: item.price }));
            return;
        }
        if (result === 'invalid' || result === 'car_not_owned' || result === 'no_profile' || !setDecalColor(String(carId), color)) {
            Alert.alert(t('workshop.equipErrorTitle'), t('workshop.equipErrorMessage'));
            return;
        }

        if (!(await confirmWorkshopMutation(before))) return;
        // Atualiza o contexto usado pelo mapa offline apenas após confirmação.
        const confirmedEquipment = usePlayerStore.getState().profile?.garage?.[carId]?.customization?.equipment;
        if (confirmedEquipment) {
            setPreviewEquipment(confirmedEquipment);
            setSelectedEquipment(confirmedEquipment);
        }
    };

    const openCustomization = () => {
        setPreviewPaint(savedPaint);
        setPreviewEquipment(savedEquipment);
        setCustomCategory('paint');
        setWorkshopMode('customization');
    };

    const closeCustomization = () => {
        setPreviewPaint(ownedCar.customization?.paint ?? savedPaint);
        setPreviewEquipment(ownedCar.customization?.equipment ?? savedEquipment);
        setWorkshopMode('upgrades');
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <View
                style={[
                    styles.container,
                    isCompactLandscape && styles.containerCompact,
                ]}
            >
                <View style={styles.header}>
                    <WildBackButton />
                    <View>
                        <Text
                            style={[
                                styles.title,
                                isCompactLandscape && styles.titleCompact,
                            ]}
                        >
                            {t('workshop.title')}
                        </Text>
                        <Text style={styles.subtitle}>
                            {t('workshop.subtitle')}
                        </Text>
                    </View>

                    <View style={styles.accountRow}>
                        <View style={styles.accountBadge}>
                            <Text style={styles.accountLabel}>{t('workshop.engine')}</Text>
                            <Text style={styles.accountValue}>⚙️ {myParts.engrenagem}</Text>
                        </View>

                        <View style={styles.accountBadge}>
                            <Text style={styles.accountLabel}>{t('workshop.parts')}</Text>
                            <Text style={styles.accountValue}>
                                🔧 {myParts.motor}
                            </Text>
                        </View>

                        <View style={styles.accountBadge}>
                            <Text style={styles.accountLabel}> {t('workshop.spray')}</Text>
                            <Text style={styles.accountValue}>🎨 {myParts.spray}</Text>
                        </View>
                    </View>
                </View>

                <View style={styles.mainRow}>
                    <View style={styles.showroomPane}>
                        <View style={styles.showroomBackdrop}>
                            <View style={styles.diagonalLineOne} />
                            <View style={styles.diagonalLineTwo} />
                            <View style={styles.roadLine} />
                            <View style={styles.roadShadow} />

                            <View style={styles.vehicleIdentityRow}>
                                <View>
                                    <Text style={styles.vehicleEyebrow}>
                                        {t('workshop.vehicleInMaintenance')}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.vehicleName,
                                            isCompactLandscape && styles.vehicleNameCompact,
                                        ]}
                                        numberOfLines={1}
                                    >
                                        {String(selectedCar).toUpperCase()}
                                    </Text>
                                </View>

                                <View style={styles.vehicleBadgesRow}>
                                    <View style={styles.vehicleBadge}>
                                        <Text style={styles.vehicleBadgeLabel}>   {t('workshop.category')}</Text>
                                        <Text style={styles.vehicleBadgeValue}>
                                            {t('workshop.level')} {carData.tier}
                                        </Text>
                                    </View>
                                    <View style={[styles.vehicleBadge, styles.readyBadge]}>
                                        <Text style={styles.vehicleBadgeLabel}> {t('workshop.status')}</Text>
                                        <Text style={[styles.vehicleBadgeValue, styles.readyText]}>
                                            {t('workshop.onBench')}
                                        </Text>
                                    </View>
                                    <View style={styles.vehicleBadge}>
                                        <Text style={styles.vehicleBadgeLabel}> {t('workshop.paint')}</Text>
                                        <Text style={styles.vehicleBadgeValue}>{CAR_PAINT_FINISHES[previewPaint.finishId].name.toUpperCase()}</Text>
                                    </View>
                                </View>
                            </View>

                            <View style={styles.previewCarArea}>
                                <CarCanvas
                                    carId={carId}
                                    width={previewWidth}
                                    colorFront={previewPaint.primaryColor}
                                    colorBack={previewPaint.secondaryColor}
                                    finishId={previewPaint.finishId}
                                    equipment={previewEquipment}
                                />
                            </View>

                            <View style={styles.statsDock}>
                                <View style={styles.statsDockHeader}>
                                    <Text style={styles.statsDockTitle}>
                                        {t('workshop.installedConfiguration')}
                                    </Text>
                                    <Text style={styles.statsDockMeta}>
                                        {t('workshop.maxLevel', {
                                            level: MAX_LEVEL,
                                        })}
                                    </Text>
                                </View>

                                <View style={styles.statsGrid}>
                                    <View style={styles.statCell}>
                                        <StatBar
                                            label={t('workshop.speed')}
                                            level={speedLevel}
                                            progress={calculateProgress(speedLevel)}
                                        />
                                    </View>
                                    <View style={styles.statCell}>
                                        <StatBar
                                            label={t('workshop.acceleration')}
                                            level={accelerationLevel}
                                            progress={calculateProgress(accelerationLevel)}
                                        />
                                    </View>
                                    <View style={styles.statCell}>
                                        <StatBar
                                            label={t('workshop.jumpPower')}
                                            level={jumpLevel}
                                            progress={calculateProgress(jumpLevel)}
                                        />
                                    </View>
                                    <View style={styles.statCell}>
                                        <StatBar
                                            label={t('workshop.defense')}
                                            level={defenseLevel}
                                            progress={calculateProgress(defenseLevel)}
                                        />
                                    </View>
                                </View>
                            </View>
                        </View>
                    </View>

                    <View style={styles.upgradesPane}>
                        <View style={styles.upgradesHeader}>
                            <View>
                                <Text style={styles.upgradesEyebrow}>
                                    {workshopMode === 'upgrades'
                                        ? t('workshop.technicalBench')
                                        : t('workshop.visualStudio')}
                                </Text>

                                <Text style={styles.upgradesTitle}>
                                    {workshopMode === 'upgrades'
                                        ? t('workshop.upgrades')
                                        : t('workshop.customization')}
                                </Text>
                            </View>

                            {workshopMode === 'customization' ? (
                                <TouchableOpacity style={styles.backModeButton} onPress={closeCustomization}>
                                    <Text style={styles.backModeButtonText}>‹ {t('workshop.back')}</Text>
                                </TouchableOpacity>
                            ) : (
                                <View style={styles.workshopStatusBadge}>
                                    <View style={styles.workshopStatusDot} />
                                    <Text style={styles.workshopStatusText}>{t('workshop.online')}</Text>
                                </View>
                            )}
                        </View>

                        <Text style={styles.upgradesDescription}>
                            {workshopMode === 'upgrades'
                                ? t('workshop.upgradesDescription')
                                : t('workshop.customizationDescription')}
                        </Text>

                        <ScrollView
                            ref={upgradesScrollRef}
                            style={styles.upgradesScroll}
                            contentContainerStyle={styles.upgradesScrollContent}
                            showsVerticalScrollIndicator={false}
                            bounces={false}
                        >
                            {workshopMode === 'upgrades' ? (
                                <>
                                    {renderUpgradeItem(
                                        t('workshop.upgradeItems.maxSpeed.title'),
                                        t('workshop.upgradeItems.maxSpeed.subtitle'),
                                        speedLevel,
                                        'motor',
                                        'speedLevel',
                                        '🔧',
                                    )}

                                    {renderUpgradeItem(
                                        t('workshop.upgradeItems.acceleration.title'),
                                        t('workshop.upgradeItems.acceleration.subtitle'),
                                        accelerationLevel,
                                        'motor',
                                        'accelerationLevel',
                                        '🔧',
                                    )}

                                    {renderUpgradeItem(
                                        t('workshop.upgradeItems.jumpPower.title'),
                                        t('workshop.upgradeItems.jumpPower.subtitle'),
                                        jumpLevel,
                                        'motor',
                                        'jumpPowerLevel',
                                        '🔧',
                                    )}

                                    {renderUpgradeItem(
                                        t('workshop.upgradeItems.defense.title'),
                                        t('workshop.upgradeItems.defense.subtitle'),
                                        defenseLevel,
                                        'engrenagem',
                                        'defenseLevel',
                                        '⚙️',
                                    )}

                                    <TouchableOpacity activeOpacity={0.84} style={styles.customizationCard} onPress={openCustomization}>
                                        <View style={styles.upgradeIconBox}>
                                            <Text style={styles.upgradeIcon}>🎨</Text>
                                        </View>
                                        <View style={styles.upgradeIdentity}>
                                            <Text style={styles.upgradeTitle}>
                                                {t('workshop.customize')}
                                            </Text>

                                            <Text style={styles.upgradeSubtitle}>
                                                {t('workshop.customizeDescription')}
                                            </Text>
                                        </View>
                                        <Text style={styles.customizationArrow}>›</Text>
                                    </TouchableOpacity>
                                </>
                            ) : (
                                <>
                                    <View style={styles.categoryTabs}>
                                        <TouchableOpacity
                                            style={[styles.categoryTab, customCategory === 'paint' && styles.categoryTabSelected]}
                                            onPress={() => setCustomCategory('paint')}
                                        >
                                            <Text style={[styles.categoryTabText, customCategory === 'paint' && styles.categoryTabTextSelected]}>{t('workshop.paint')}</Text>
                                        </TouchableOpacity>

                                        {availableEquipmentCategories.map(category => (
                                            <TouchableOpacity
                                                key={category.key}
                                                style={[styles.categoryTab, customCategory === category.key && styles.categoryTabSelected]}
                                                onPress={() => setCustomCategory(category.key)}
                                            >
                                                <Text style={[styles.categoryTabText, customCategory === category.key && styles.categoryTabTextSelected]}>
                                                    {category.label.toUpperCase()}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>

                                    {customCategory === 'paint' ? (
                                        <View style={styles.paintEditor}>
                                            <View style={styles.paintLayerRow}>
                                                <TouchableOpacity
                                                    style={[styles.paintLayerButton, activeColorLayer === 'primary' && styles.paintLayerButtonSelected]}
                                                    onPress={() => setActiveColorLayer('primary')}
                                                >
                                                    <View style={[styles.paintSwatch, { backgroundColor: previewPaint.primaryColor }]} />
                                                    <Text style={styles.paintLayerText}>{t('workshop.primaryColor')}</Text>
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={[styles.paintLayerButton, activeColorLayer === 'secondary' && styles.paintLayerButtonSelected]}
                                                    onPress={() => setActiveColorLayer('secondary')}
                                                >
                                                    <View style={[styles.paintSwatch, { backgroundColor: previewPaint.secondaryColor }]} />
                                                    <Text style={styles.paintLayerText}> {t('workshop.secondaryColor')}</Text>
                                                </TouchableOpacity>
                                            </View>

                                            <CarColorPicker
                                                width={Math.min(285, width * 0.27)}
                                                value={activeColorLayer === 'primary' ? previewPaint.primaryColor : previewPaint.secondaryColor}
                                                onChange={color => setPreviewPaint(current => ({
                                                    ...current,
                                                    [activeColorLayer === 'primary' ? 'primaryColor' : 'secondaryColor']: color,
                                                }))}
                                            />

                                            <Text style={styles.customSectionTitle}>{t('workshop.finish')}</Text>
                                            <View style={styles.finishGrid}>
                                                {Object.values(CAR_PAINT_FINISHES).map(finish => {
                                                    const locked = playerLevel < finish.requiredLevel;
                                                    const selected = previewPaint.finishId === finish.id;
                                                    return (
                                                        <TouchableOpacity
                                                            key={finish.id}
                                                            activeOpacity={0.82}
                                                            style={[styles.finishCard, selected && styles.finishCardSelected]}
                                                            onPress={() => !locked && setPreviewPaint(current => ({ ...current, finishId: finish.id }))}
                                                        >
                                                            <Text style={styles.finishName}>{finish.name.toUpperCase()}</Text>
                                                            <Text style={[styles.finishMeta, locked && styles.finishMetaLocked]}>
                                                                {locked ? `🔒 ${t('workshop.level')} ${finish.requiredLevel}` : `🎨 ${finish.price}`}
                                                            </Text>
                                                        </TouchableOpacity>
                                                    );
                                                })}
                                            </View>

                                            <TouchableOpacity style={styles.applyCustomizationButton} onPress={handleApplyPaint}>
                                                <Text style={styles.applyCustomizationButtonText}>
                                                    {t('workshop.apply')} • 🎨 {CAR_PAINT_FINISHES[previewPaint.finishId].price}
                                                </Text>
                                            </TouchableOpacity>
                                        </View>
                                    ) : (
                                        <>
                                            {availableEquipmentCategories
                                                .filter(category => category.key === customCategory)
                                                .map(category => (
                                                    <View key={category.key}>
                                                        <TouchableOpacity
                                                            style={styles.stockItem}
                                                            onPress={async () => {
                                                                const before = await beginWorkshopMutation();
                                                                if (!before) return;

                                                                const success = setEquippedEquipment(
                                                                    String(carId),
                                                                    category.slot,
                                                                    null,
                                                                );

                                                                if (!success) {
                                                                    Alert.alert(
                                                                        t('workshop.equipErrorTitle'),
                                                                        t('workshop.equipErrorMessage'),
                                                                    );
                                                                    return;
                                                                }

                                                                if (!(await confirmWorkshopMutation(before))) return;

                                                                const confirmed = usePlayerStore.getState().profile?.garage?.[carId]?.customization?.equipment;
                                                                if (confirmed) {
                                                                    setPreviewEquipment(confirmed);
                                                                    setSelectedEquipment(confirmed);
                                                                }
                                                            }}
                                                        >
                                                            <Text style={styles.equipmentName}>
                                                                {t('workshop.original')}
                                                            </Text>

                                                            <Text style={styles.equipmentMeta}>
                                                                {t('workshop.equipFree')}
                                                            </Text>
                                                        </TouchableOpacity>

                                                        {category.items.map(item => {
                                                            const owned = ownedCar.customization?.ownedEquipment?.includes(item.id) ?? false;
                                                            const equipped = ownedCar.customization?.equipment?.[category.slot] === item.id;
                                                            const previewed = previewEquipment[category.slot] === item.id;
                                                            const locked = playerLevel < item.requiredLevel;
                                                            return (
                                                                <View key={item.id} style={[styles.equipmentCard, equipped && styles.equipmentCardSelected, previewed && styles.equipmentCardPreview]}>
                                                                    <TouchableOpacity
                                                                        style={styles.equipmentPreviewButton}
                                                                        onPress={() => setPreviewEquipment(current => ({ ...current, [category.slot]: item.id }))}
                                                                    >
                                                                        <Image source={item.icon} resizeMode="cover" style={styles.equipmentThumb} />
                                                                        <View style={{ flex: 1 }}>
                                                                            <Text style={styles.equipmentName}>{item.name.toUpperCase()}</Text>
                                                                            <Text style={styles.equipmentMeta}>
                                                                                {locked ? `🔒  ${t('workshop.level')}  ${item.requiredLevel}` : owned ? (equipped ? ` ${t('workshop.equipped')}` : ` ${t('workshop.owned')}`) : `🎨 ${item.price}`}
                                                                            </Text>
                                                                        </View>
                                                                    </TouchableOpacity>
                                                                    {category.key !== 'decalques' && item.accentImage == null && (
                                                                        <TouchableOpacity
                                                                            disabled={locked || equipped}
                                                                            style={[styles.equipmentAction, (locked || equipped) && styles.equipmentActionDisabled]}
                                                                            onPress={() => handleEquipmentAction(category, item)}
                                                                        >
                                                                            <Text style={styles.equipmentActionText}>{equipped ? 'OK' : owned ? ` ${t('workshop.equip')}` : ` ${t('workshop.buy')}`}</Text>
                                                                        </TouchableOpacity>
                                                                    )}
                                                                </View>
                                                            );
                                                        })}
                                                        {category.key !== 'decalques' && (() => {
                                                            const item = category.items.find(candidate =>
                                                                candidate.id === previewEquipment[category.slot]
                                                            );
                                                            if (!item || item.accentImage == null) return null;
                                                            const installed = savedEquipment[category.slot] === item.id;
                                                            const currentColor = getEquipmentAccentColor(previewEquipment, item);
                                                            const savedColor = getEquipmentAccentColor(savedEquipment, item);
                                                            const unchanged = installed && savedColor === currentColor;
                                                            const owned = ownedCar.customization?.ownedEquipment?.includes(item.id) ?? false;
                                                            const locked = !owned && playerLevel < item.requiredLevel;
                                                            const disabled = locked || unchanged;
                                                            return (
                                                                <View style={styles.decalEditor}>
                                                                    <Text style={styles.customSectionTitle}>{item.name.toUpperCase()}</Text>
                                                                    <Text style={styles.customSectionTitle}>COR DOS DETALHES</Text>
                                                                    <CarColorPicker
                                                                        key={item.id}
                                                                        width={Math.max(100, Math.min(220, width * 0.32))}
                                                                        value={currentColor}
                                                                        onChange={color => setPreviewEquipment(current => ({
                                                                            ...current,
                                                                            accentColors: {
                                                                                ...current.accentColors,
                                                                                [item.id]: color,
                                                                            },
                                                                        }))}
                                                                    />
                                                                    <TouchableOpacity
                                                                        disabled={disabled}
                                                                        style={[styles.applyCustomizationButton, disabled && styles.equipmentActionDisabled]}
                                                                        onPress={() => handleEquipmentAction(category, item)}
                                                                    >
                                                                        <Text style={styles.applyCustomizationButtonText}>
                                                                            {locked ? `🔒 ${t('workshop.level')} ${item.requiredLevel}`
                                                                                : unchanged ? t('workshop.equipped')
                                                                                : owned ? t('workshop.apply')
                                                                                : `${t('workshop.buy')} • 🎨 ${item.price}`}
                                                                        </Text>
                                                                    </TouchableOpacity>
                                                                </View>
                                                            );
                                                        })()}
                                                        {category.key === 'decalques' && (
                                                            <View style={styles.decalEditor}>
                                                                <Text style={styles.customSectionTitle}>COR DO DECALQUE</Text>
                                                                <View style={styles.decalColorRow}>
                                                                    {DECAL_COLORS.map(color => {
                                                                        const selected = (previewEquipment.decalColor ?? '#FFFFFF').toUpperCase() === color;
                                                                        return (
                                                                            <TouchableOpacity
                                                                                key={color}
                                                                                accessibilityRole="button"
                                                                                accessibilityLabel={`Cor do decalque ${color}`}
                                                                                onPress={() => setPreviewEquipment(current => ({ ...current, decalColor: color }))}
                                                                                style={[styles.decalColorButton, selected && styles.decalColorButtonSelected]}
                                                                            >
                                                                                <View style={[styles.decalColorSquare, { backgroundColor: color }]} />
                                                                            </TouchableOpacity>
                                                                        );
                                                                    })}
                                                                </View>
                                                                {(() => {
                                                                    const item = category.items.find(candidate => candidate.id === previewEquipment.decalque);
                                                                    const currentEquipment = ownedCar.customization?.equipment;
                                                                    const unchanged = item?.id === currentEquipment?.decalque &&
                                                                        (previewEquipment.decalColor ?? '#FFFFFF').toUpperCase() ===
                                                                        (currentEquipment?.decalColor ?? '#FFFFFF').toUpperCase();
                                                                    const locked = item ? playerLevel < item.requiredLevel : true;
                                                                    const disabled = !item || locked || unchanged;
                                                                    const owned = item ? (ownedCar.customization?.ownedEquipment?.includes(item.id) ?? false) : false;
                                                                    return (
                                                                        <TouchableOpacity
                                                                            disabled={disabled}
                                                                            onPress={() => handleApplyDecal(category)}
                                                                            style={[styles.applyCustomizationButton, disabled && styles.equipmentActionDisabled]}
                                                                        >
                                                                            <Text style={styles.applyCustomizationButtonText}>
                                                                                {!item ? 'SELECIONE UM DECALQUE' : locked
                                                                                    ? `🔒 NÍVEL ${item.requiredLevel}` : unchanged ? 'DECALQUE INSTALADO'
                                                                                    : owned ? 'SALVAR DECALQUE E COR' : `COMPRAR E APLICAR • 🎨 ${item.price}`}
                                                                            </Text>
                                                                        </TouchableOpacity>
                                                                    );
                                                                })()}
                                                            </View>
                                                        )}
                                                    </View>
                                                ))}
                                        </>
                                    )}
                                </>
                            )}
                        </ScrollView>
                    </View>
                </View>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: '#101012',
    },
    container: {
        flex: 1,
        paddingHorizontal: 16,
        paddingVertical: 10,
        backgroundColor: '#171719',
    },
    containerCompact: {
        paddingVertical: 7,
    },

    header: {
        minHeight: 54,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 8,
    },
    title: {
        color: '#FFFFFF',
        fontSize: 29,
        fontWeight: '900',
        fontStyle: 'italic',
        letterSpacing: 1.8,
    },
    titleCompact: {
        fontSize: 23,
    },
    subtitle: {
        color: '#8D8D94',
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 1.5,
        marginTop: 1,
    },
    accountRow: {
        flexDirection: 'row',
        gap: 8,
    },
    accountBadge: {
        minWidth: 92,
        minHeight: 39,
        paddingHorizontal: 11,
        paddingVertical: 5,
        borderRadius: 11,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(255,255,255,0.45)',
        backgroundColor: '#242427',
        justifyContent: 'center',
    },
    accountLabel: {
        color: '#85858C',
        fontSize: 8,
        fontWeight: '900',
        letterSpacing: 0.8,
    },
    accountValue: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '900',
        marginTop: 1,
    },

    mainRow: {
        flex: 1,
        minHeight: 0,
        flexDirection: 'row',
    },
    showroomPane: {
        flex: 6.2,
        minWidth: 0,
        paddingRight: 14,
    },
    showroomBackdrop: {
        flex: 1,
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(255,255,255,0.18)',
        backgroundColor: '#202024',
        overflow: 'hidden',
    },
    diagonalLineOne: {
        position: 'absolute',
        width: '92%',
        height: 1,
        backgroundColor: 'rgba(255,255,255,0.07)',
        transform: [{ rotate: '-12deg' }],
        top: '31%',
        left: '-5%',
    },
    diagonalLineTwo: {
        position: 'absolute',
        width: '105%',
        height: 1,
        backgroundColor: 'rgba(255,255,255,0.05)',
        transform: [{ rotate: '9deg' }],
        top: '54%',
        left: '2%',
    },
    roadLine: {
        position: 'absolute',
        left: '9%',
        right: '9%',
        bottom: '33%',
        height: 2,
        backgroundColor: 'rgba(255,255,255,0.24)',
    },
    roadShadow: {
        position: 'absolute',
        left: '16%',
        right: '16%',
        bottom: '32%',
        height: 18,
        borderRadius: 999,
        backgroundColor: 'rgba(0,0,0,0.16)',
        transform: [{ scaleY: 0.35 }],
    },

    vehicleIdentityRow: {
        minHeight: 72,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 15,
        paddingTop: 10,
        gap: 12,
    },
    vehicleEyebrow: {
        color: '#8A8A91',
        fontSize: 8,
        fontWeight: '900',
        letterSpacing: 1.6,
    },
    vehicleName: {
        color: ACCENT,
        fontSize: 28,
        fontWeight: '900',
        fontStyle: 'italic',
        letterSpacing: 0.8,
        marginTop: -1,
    },
    vehicleNameCompact: {
        fontSize: 23,
    },
    vehicleBadgesRow: {
        flexDirection: 'row',
        gap: 6,
    },
    vehicleBadge: {
        minWidth: 73,
        paddingHorizontal: 8,
        paddingVertical: 6,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.13)',
        backgroundColor: '#27272B',
    },
    readyBadge: {
        borderColor: 'rgba(50,215,75,0.34)',
        backgroundColor: 'rgba(50,215,75,0.06)',
    },
    vehicleBadgeLabel: {
        color: '#77777F',
        fontSize: 7,
        fontWeight: '900',
    },
    vehicleBadgeValue: {
        color: '#FFFFFF',
        fontSize: 10,
        fontWeight: '900',
        marginTop: 2,
    },
    readyText: {
        color: '#32D74B',
    },

    previewCarArea: {
        flex: 1,
        minHeight: 0,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 10,
        paddingBottom: 4,
    },
    carLayer: {
        position: 'absolute',
        left: 0,
        top: 0,
        zIndex: 2,
    },
    wheel: {
        position: 'absolute',
        zIndex: 1,
    },

    statsDock: {
        flexShrink: 0,
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: 'rgba(255,255,255,0.16)',
        backgroundColor: 'rgba(15,15,17,0.82)',
    },
    statsDockHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 7,
    },
    statsDockTitle: {
        color: '#FFFFFF',
        fontSize: 9,
        fontWeight: '900',
        letterSpacing: 0.8,
    },
    statsDockMeta: {
        color: '#77777F',
        fontSize: 7,
        fontWeight: '900',
        letterSpacing: 0.5,
    },
    statsGrid: {
        flexDirection: 'row',
        gap: 12,
        alignItems: 'flex-start',
    },
    statCell: {
        flex: 1,
        minWidth: 0,
        minHeight: 28,
    },
    statBlock: {
        width: '100%',
        flexShrink: 0,
    },
    statHeader: {
        minHeight: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 4,
    },
    statLabel: {
        color: '#A0A0A7',
        fontSize: 8,
        fontWeight: '900',
        flexShrink: 1,
    },
    statValue: {
        color: '#FFFFFF',
        fontSize: 8,
        fontWeight: '900',
    },
    statTrack: {
        height: 7,
        borderRadius: 2,
        backgroundColor: '#303035',
        overflow: 'hidden',
    },
    statFill: {
        height: '100%',
        borderRadius: 2,
        backgroundColor: ACCENT,
    },
    statMarkerOne: {
        position: 'absolute',
        left: '33%',
        top: 0,
        bottom: 0,
        width: 1,
        backgroundColor: 'rgba(15,15,16,0.72)',
    },
    statMarkerTwo: {
        position: 'absolute',
        left: '66%',
        top: 0,
        bottom: 0,
        width: 1,
        backgroundColor: 'rgba(15,15,16,0.72)',
    },

    upgradesPane: {
        flex: 3.8,
        minWidth: 0,
        minHeight: 0,
        paddingLeft: 14,
        borderLeftWidth: StyleSheet.hairlineWidth,
        borderLeftColor: 'rgba(255,255,255,0.72)',
    },
    upgradesHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 10,
    },
    upgradesEyebrow: {
        color: '#8A8A91',
        fontSize: 8,
        fontWeight: '900',
        letterSpacing: 1.6,
    },
    upgradesTitle: {
        color: '#FFFFFF',
        fontSize: 24,
        fontWeight: '900',
        fontStyle: 'italic',
        letterSpacing: 0.8,
        marginTop: -1,
    },
    workshopStatusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'rgba(50,215,75,0.34)',
        backgroundColor: 'rgba(50,215,75,0.07)',
    },
    workshopStatusDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#32D74B',
    },
    workshopStatusText: {
        color: '#32D74B',
        fontSize: 7,
        fontWeight: '900',
        letterSpacing: 0.6,
    },
    upgradesDescription: {
        color: '#8D8D94',
        fontSize: 9,
        lineHeight: 12,
        fontWeight: '700',
        marginTop: 2,
        marginBottom: 8,
    },
    upgradesScroll: {
        flex: 1,
        minHeight: 0,
    },
    upgradesScrollContent: {
        paddingBottom: 8,
        gap: 7,
    },

    upgradeCard: {
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        backgroundColor: '#242428',
        padding: 9,
    },
    upgradeCardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    upgradeIconBox: {
        width: 30,
        height: 30,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: 'rgba(255,214,10,0.25)',
        backgroundColor: 'rgba(255,214,10,0.07)',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 8,
    },
    upgradeIcon: {
        fontSize: 14,
    },
    upgradeIdentity: {
        flex: 1,
        minWidth: 0,
    },
    upgradeTitle: {
        color: '#FFFFFF',
        fontSize: 11,
        fontWeight: '900',
        fontStyle: 'italic',
    },
    upgradeSubtitle: {
        color: '#85858C',
        fontSize: 7,
        fontWeight: '700',
        marginTop: 1,
    },
    levelBadge: {
        minWidth: 48,
        paddingHorizontal: 6,
        paddingVertical: 4,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        backgroundColor: '#2C2C31',
        alignItems: 'center',
    },
    levelBadgeLabel: {
        color: '#77777F',
        fontSize: 6,
        fontWeight: '900',
    },
    levelBadgeValue: {
        color: ACCENT,
        fontSize: 9,
        fontWeight: '900',
        marginTop: 1,
    },
    upgradeTrack: {
        height: 6,
        borderRadius: 2,
        backgroundColor: '#303035',
        overflow: 'hidden',
        marginTop: 7,
    },
    upgradeTrackFill: {
        height: '100%',
        borderRadius: 2,
        backgroundColor: ACCENT,
    },
    upgradeMarkerOne: {
        position: 'absolute',
        left: '33%',
        top: 0,
        bottom: 0,
        width: 1,
        backgroundColor: 'rgba(15,15,16,0.72)',
    },
    upgradeMarkerTwo: {
        position: 'absolute',
        left: '66%',
        top: 0,
        bottom: 0,
        width: 1,
        backgroundColor: 'rgba(15,15,16,0.72)',
    },
    upgradeFooter: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        gap: 8,
        marginTop: 7,
    },
    costLabel: {
        color: '#73737A',
        fontSize: 6,
        fontWeight: '900',
        letterSpacing: 0.4,
    },
    costValue: {
        color: '#EAEAEC',
        fontSize: 8,
        fontWeight: '900',
        marginTop: 1,
    },
    costValueLow: {
        color: '#FF6961',
    },
    upgradeButton: {
        minWidth: 86,
        minHeight: 31,
        paddingHorizontal: 10,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: ACCENT,
        backgroundColor: ACCENT,
        alignItems: 'center',
        justifyContent: 'center',
    },
    upgradeButtonLowBalance: {
        borderColor: '#5B5B62',
        backgroundColor: '#303035',
    },
    upgradeButtonMaxed: {
        borderColor: 'rgba(50,215,75,0.38)',
        backgroundColor: 'rgba(50,215,75,0.10)',
    },
    upgradeButtonText: {
        color: '#111113',
        fontSize: 8,
        fontWeight: '900',
        fontStyle: 'italic',
        letterSpacing: 0.4,
    },
    upgradeButtonTextLow: {
        color: '#8A8A91',
    },
    upgradeButtonTextMaxed: {
        color: '#32D74B',
    },

    customizationCard: {
        minHeight: 58,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,214,10,0.45)',
        backgroundColor: 'rgba(255,214,10,0.06)',
        padding: 10,
        flexDirection: 'row',
        alignItems: 'center',
    },
    customizationArrow: { color: ACCENT, fontSize: 28, fontWeight: '900', marginLeft: 8 },
    backModeButton: {
        paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8,
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', backgroundColor: '#29292D',
    },
    backModeButtonText: { color: '#FFFFFF', fontSize: 8, fontWeight: '900' },
    categoryTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
    categoryTab: {
        paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8, borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.14)', backgroundColor: '#29292D',
    },
    categoryTabSelected: { borderColor: ACCENT, backgroundColor: 'rgba(255,214,10,0.10)' },
    categoryTabText: { color: '#8D8D94', fontSize: 7, fontWeight: '900' },
    categoryTabTextSelected: { color: ACCENT },
    paintEditor: { gap: 10 },
    paintLayerRow: { flexDirection: 'row', gap: 7 },
    paintLayerButton: {
        flex: 1, minHeight: 38, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.13)',
        backgroundColor: '#29292D', paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 7,
    },
    paintLayerButtonSelected: { borderColor: ACCENT },
    paintSwatch: { width: 19, height: 19, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)' },
    paintLayerText: { color: '#FFFFFF', fontSize: 7, fontWeight: '900' },
    customSectionTitle: { color: '#8A8A91', fontSize: 8, fontWeight: '900', letterSpacing: 1.2, marginTop: 2 },
    finishGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    finishCard: {
        minWidth: '47%', flexGrow: 1, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.13)',
        backgroundColor: '#29292D', paddingHorizontal: 9, paddingVertical: 8,
    },
    finishCardSelected: { borderColor: ACCENT, backgroundColor: 'rgba(255,214,10,0.08)' },
    finishName: { color: '#FFFFFF', fontSize: 8, fontWeight: '900' },
    finishMeta: { color: ACCENT, fontSize: 7, fontWeight: '900', marginTop: 3 },
    finishMetaLocked: { color: '#77777F' },
    applyCustomizationButton: {
        minHeight: 38, borderRadius: 9, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center', marginTop: 2,
    },
    applyCustomizationButtonText: { color: '#111113', fontSize: 9, fontWeight: '900', fontStyle: 'italic' },
    stockItem: {
        borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', backgroundColor: '#29292D',
        padding: 10, marginBottom: 7,
    },
    equipmentCard: {
        borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.13)', backgroundColor: '#29292D',
        padding: 7, marginBottom: 7, flexDirection: 'row', alignItems: 'center', gap: 7,
    },
    equipmentCardSelected: { borderColor: '#32D74B' },
    equipmentCardPreview: { borderColor: ACCENT },
    equipmentPreviewButton: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
    equipmentThumb: { width: 68, height: 40 },
    equipmentName: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },
    equipmentMeta: { color: '#8D8D94', fontSize: 7, fontWeight: '800', marginTop: 2 },
    equipmentAction: {
        minWidth: 62, minHeight: 30, borderRadius: 7, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7,
    },
    equipmentActionDisabled: { backgroundColor: '#3A3A3F' },
    equipmentActionText: { color: '#111113', fontSize: 7, fontWeight: '900' },
    decalEditor: { gap: 9, marginTop: 7, marginBottom: 10 },
    decalColorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    decalColorButton: {
        padding: 3, borderRadius: 8, borderWidth: 2,
        borderColor: 'rgba(255,255,255,0.18)', backgroundColor: '#222226',
    },
    decalColorButtonSelected: { borderColor: ACCENT },
    decalColorSquare: {
        width: 25, height: 25, borderRadius: 4,
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)',
    },

    errorContainer: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 30,
        backgroundColor: '#171719',
    },
    errorEyebrow: {
        color: ACCENT,
        fontSize: 10,
        fontWeight: '900',
        letterSpacing: 1.6,
    },
    errorTitle: {
        color: '#FFFFFF',
        fontSize: 24,
        fontWeight: '900',
        fontStyle: 'italic',
        marginTop: 4,
    },
    errorText: {
        color: '#8D8D94',
        fontSize: 11,
        fontWeight: '700',
        textAlign: 'center',
        marginTop: 6,
    },
});
