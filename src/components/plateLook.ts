/**
 * How each plate is drawn. Competition colours, 45 down to 2.5, and heights in
 * rough proportion to the real thing. Presentation attributes rather than CSS,
 * so the picture survives plain mode, where the stylesheet is switched off.
 */
export const PLATE_LOOK: Record<string, { color: string; width: number; height: number }> = {
  '45': { color: '#3d83f5', width: 18, height: 96 },
  '35': { color: '#f5c518', width: 16, height: 90 },
  '25': { color: '#35b558', width: 15, height: 84 },
  '10': { color: '#f2f2f2', width: 11, height: 58 },
  '5': { color: '#f0443a', width: 8, height: 42 },
  '2.5': { color: '#a9b0b8', width: 7, height: 32 },
}
