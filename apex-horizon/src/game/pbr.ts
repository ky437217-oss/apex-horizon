export type PbrSurfaceId = 'paint' | 'carbon' | 'alloy' | 'tyre';

export interface PbrMaterialSettings {
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export const PBR_SURFACES: Array<{ id: PbrSurfaceId; label: string; description: string }> = [
  { id: 'paint', label: 'Body Paint', description: 'Clear-coated automotive paint' },
  { id: 'carbon', label: 'Carbon Fibre', description: 'Woven composite body trim' },
  { id: 'alloy', label: 'Alloy Wheels', description: 'Machined metallic wheel finish' },
  { id: 'tyre', label: 'Tyre Rubber', description: 'Matte rubber with tread detail' },
];

export const PBR_PRESETS: Record<PbrSurfaceId, PbrMaterialSettings> = {
  paint: { metalness: 0.84, roughness: 0.18, clearcoat: 1 },
  carbon: { metalness: 0.42, roughness: 0.38, clearcoat: 0.28 },
  alloy: { metalness: 0.94, roughness: 0.2, clearcoat: 0.24 },
  tyre: { metalness: 0.015, roughness: 0.88, clearcoat: 0 },
};

export function clampPbrSettings(settings: PbrMaterialSettings): PbrMaterialSettings {
  const clamp = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  return {
    metalness: clamp(settings.metalness),
    roughness: clamp(settings.roughness),
    clearcoat: clamp(settings.clearcoat),
  };
}
