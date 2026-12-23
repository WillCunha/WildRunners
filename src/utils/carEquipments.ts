import type { CarEquipmentSet, EquipmentCategory, EquipmentSlot } from "./carEquipments/types";
import { ASTOR_EQUIPMENTS } from "./carEquipments/astor";
import { BUGGY_EQUIPMENTS, LEGACY_BUGGY_DECALS } from "./carEquipments/buggy";
export type { CarEquipment, CarEquipmentSet, EquipmentCategory, EquipmentSlot } from "./carEquipments/types";

// Fachada mantida: os imports do jogo não precisam mudar.
export const CAR_EQUIPMENTS: Partial<Record<string, CarEquipmentSet>> = {
  astor: ASTOR_EQUIPMENTS,
  buggy: BUGGY_EQUIPMENTS,
  fusca: {
    frontBumpers: [],
    rearBumpers: [],
    spoilers: [],
    decalques: [],
    sideSkirts: [],
  },
  kombi: {},
  uno: {},
};

export const EQUIPMENT_CATEGORIES: Array<{
  key: EquipmentCategory;
  slot: EquipmentSlot;
  label: string;
}> = [
    { key: "frontBumpers", slot: "frontBumper", label: "Para-choque dianteiro" },
    { key: "rearBumpers", slot: "rearBumper", label: "Para-choque traseiro" },
    { key: "spoilers", slot: "spoiler", label: "Aerofólio" },
    { key: "decalques", slot: "decalque", label: "Decalques" },
    { key: "sideSkirts", slot: "sideSkirt", label: "Saias laterais" },
  ];

export const getAvailableEquipmentCategories = (carId: string) => {
  const carEquipment = CAR_EQUIPMENTS[carId];
  if (!carEquipment) return [];

  return EQUIPMENT_CATEGORIES.map((category) => ({
    ...category,
    items: carEquipment[category.key] ?? [],
  })).filter((category) => category.items.length > 0);
};

export const hasCarEquipments = (carId: string) =>
  getAvailableEquipmentCategories(carId).length > 0;

export const getEquipmentById = (carId: string, itemId?: string | null) => {
  if (!itemId) return undefined;
  const carEquipment = CAR_EQUIPMENTS[carId];
  for (const category of EQUIPMENT_CATEGORIES) {
    const item = carEquipment?.[category.key]?.find((candidate) => candidate.id === itemId);
    if (item) return item;
  }
  // Compatibilidade com adesivos do Alpha anterior já equipados no Firestore.
  if (carId === "buggy")
    return LEGACY_BUGGY_DECALS.find((item) => item.id === itemId);
  return undefined;
};
