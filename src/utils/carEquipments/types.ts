import type { ImageSourcePropType } from "react-native";

export type EquipmentCategory =
  | "frontBumpers"
  | "rearBumpers"
  | "spoilers"
  | "decalques"
  | "sideSkirts";

export type { EquipmentSlot } from "@/src/types/playerTypes";

export type CarEquipment = {
  id: string;
  name: string;
  icon: ImageSourcePropType;
  image: ImageSourcePropType;
  /** Camada grayscale opcional, com a mesma origem e canvas da base. */
  accentImage?: ImageSourcePropType;
  accentDefaultColor?: string;
  accentSourcePivot?: number;
  accentShadingStrength?: number;
  requiredLevel: number;
  price: number;
};

export type CarEquipmentSet = Partial<
  Record<EquipmentCategory, CarEquipment[]>
>;

