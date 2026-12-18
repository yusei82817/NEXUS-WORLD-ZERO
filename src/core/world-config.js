export const WORLD_CONFIG = Object.freeze({
  size: 32768,
  chunkSize: 256,
  renderRadius: 12,
  seaLevel: 1.5,
  timezone: 'Asia/Tokyo',
  latitude: 35.6762,
  longitude: 139.6503,
  maxLoadedChunks: 441,
  lodRings: Object.freeze([
    { radius: 2, segments: 64 },
    { radius: 5, segments: 32 },
    { radius: 8, segments: 16 },
    { radius: 12, segments: 8 }
  ])
});

export function chunkKey(x, z) {
  return `${x},${z}`;
}

export function getChunkCoord(value, chunkSize = WORLD_CONFIG.chunkSize) {
  return Math.floor(value / chunkSize);
}

export function getChunkSeed(worldSeed, chunkX, chunkZ) {
  let hash = worldSeed >>> 0;
  hash = Math.imul(hash ^ Math.imul(chunkX | 0, 0x9e3779b1), 0x85ebca6b);
  hash = Math.imul(hash ^ Math.imul(chunkZ | 0, 0xc2b2ae35), 0x27d4eb2f);
  return (hash ^ (hash >>> 16)) >>> 0;
}
