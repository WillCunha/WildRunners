import type { EquippedCarEquipment } from "../types/playerTypes";
import type { CarEquipment } from "./carEquipments/types";

export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value);

export function normalizeAccentColors(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([id, color]) => /^[a-zA-Z0-9_-]{1,100}$/.test(id) && isHexColor(color))
      .map(([id, color]) => [id, (color as string).toUpperCase()]),
  );
}

export function getEquipmentAccentColor(
  equipment: EquippedCarEquipment | undefined,
  item: Pick<CarEquipment, "id" | "accentDefaultColor">,
): string {
  const saved = equipment?.accentColors?.[item.id];
  if (isHexColor(saved)) return saved.toUpperCase();
  return isHexColor(item.accentDefaultColor)
    ? item.accentDefaultColor.toUpperCase()
    : "#FFFFFF";
}

/** Compara somente as cores das peças visíveis; cores de inventário não redesenham o carro. */
export function sameVisibleAccentColors(
  prev?: EquippedCarEquipment,
  next?: EquippedCarEquipment,
): boolean {
  const ids = [prev?.frontBumper, prev?.rearBumper, prev?.spoiler, prev?.sideSkirt];
  return ids.every(id => !id || prev?.accentColors?.[id] === next?.accentColors?.[id]);
}
