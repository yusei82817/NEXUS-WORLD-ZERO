import { createSeededRandom } from '../core/seeded-random.js';

export function createClimate(seed) {
  const random = createSeededRandom(seed ^ 0x43a91d27);
  const windAngle = random() * Math.PI * 2;
  const windSpeed = 2 + random() * 8;
  const climateOffset = (random() - 0.5) * 8;

  function sample(x, z, elevation, date = new Date()) {
    const day = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000) + 1;
    const seasonal = Math.cos((day - 200) / 365.2422 * Math.PI * 2);
    const latitudeFactor = Math.min(1, Math.abs(z) / 12000);
    const temperature = 21 + climateOffset - latitudeFactor * 17 + seasonal * (3 + latitudeFactor * 9) - Math.max(0, elevation) * 0.0065;
    const humidityBase = 0.48 + 0.24 * Math.sin(x * 0.00013 + z * 0.00007 + seed * 0.0001);
    const humidity = Math.max(0.08, Math.min(1, humidityBase + Math.max(0, 100 - elevation) * 0.0008));
    const precipitation = Math.max(0, humidity * (1.2 + windSpeed * 0.08) * (temperature < 0 ? 0.65 : 1));
    const snowPotential = Math.max(0, Math.min(1, (2 - temperature) / 8));
    return {
      temperature, humidity, precipitation,
      wind: { x: Math.cos(windAngle) * windSpeed, z: Math.sin(windAngle) * windSpeed },
      snowPotential,
      biome: temperature < -2 ? 'tundra' : precipitation < 0.35 ? 'dryland' : temperature > 23 && humidity > 0.68 ? 'subtropical_forest' : 'temperate_forest'
    };
  }
  return { sample, prevailingWind: { x: Math.cos(windAngle) * windSpeed, z: Math.sin(windAngle) * windSpeed } };
}
