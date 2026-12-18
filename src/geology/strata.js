const LAYERS = Object.freeze([
  { id: 'topsoil', name: '表土', base: 0, thickness: 1.5, hardness: 0.08, porosity: 0.42, color: '#594633' },
  { id: 'sediment', name: '堆積土', base: 1.5, thickness: 7, hardness: 0.22, porosity: 0.34, color: '#92764f' },
  { id: 'sedimentary', name: '堆積岩', base: 8.5, thickness: 24, hardness: 0.48, porosity: 0.16, color: '#8a8068' },
  { id: 'igneous', name: '火成岩', base: 32.5, thickness: 42, hardness: 0.82, porosity: 0.06, color: '#555c60' },
  { id: 'metamorphic', name: '変成岩', base: 74.5, thickness: 70, hardness: 0.91, porosity: 0.035, color: '#77777b' },
  { id: 'basement', name: '基盤岩', base: 144.5, thickness: Infinity, hardness: 1, porosity: 0.015, color: '#393f48' }
]);

export function sampleStrata(depth, { elevation = 0, biome = 'temperate_forest' } = {}) {
  const erosion = Math.max(0, elevation - 80) * 0.035;
  const sedimentBoost = biome === 'wetland' || biome === 'river' ? 5 : 0;
  const adjustedDepth = Math.max(0, depth + erosion - sedimentBoost);
  const layer = LAYERS.find(item => adjustedDepth >= item.base && adjustedDepth < item.base + item.thickness) ?? LAYERS.at(-1);
  return { ...layer, depth: adjustedDepth, elevation };
}

export function getStrataLayers() {
  return LAYERS.map(layer => ({ ...layer }));
}
