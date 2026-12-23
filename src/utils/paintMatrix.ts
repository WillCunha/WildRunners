type RGB = { r: number; g: number; b: number };

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const hexToRgb = (hex: string): RGB => {
  const clean = hex.trim().replace('#', '');

  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16) / 255,
      g: parseInt(clean[1] + clean[1], 16) / 255,
      b: parseInt(clean[2] + clean[2], 16) / 255,
    };
  }

  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16) / 255,
      g: parseInt(clean.slice(2, 4), 16) / 255,
      b: parseInt(clean.slice(4, 6), 16) / 255,
    };
  }

  // Fallback seguro para qualquer cor antiga/inválida salva no estado.
  return { r: 1, g: 1, b: 1 };
};

/**
 * Recolore uma camada neutra em grayscale sem apagar o relevo 2.5D.
 *
 * A luminância original vira a informação de sombra/highlight.
 * O meio-tom definido por sourcePivot vira exatamente a cor escolhida.
 */
export const makePaintMatrix = (
  color: string,
  sourcePivot: number,
  shadingStrength: number,
) => {
  const { r, g, b } = hexToRgb(color);
  const pivot = clamp01(sourcePivot);
  const strength = Math.max(0, shadingStrength);

  // Rec. 709: luminância perceptual aproximada.
  const lr = 0.2126 * strength;
  const lg = 0.7152 * strength;
  const lb = 0.0722 * strength;

  const pivotContribution = pivot * strength;

  return [
    lr, lg, lb, 0, r - pivotContribution,
    lr, lg, lb, 0, g - pivotContribution,
    lr, lg, lb, 0, b - pivotContribution,
    0, 0, 0, 1, 0,
  ];
};

