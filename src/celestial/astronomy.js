import * as THREE from 'three';
import { WORLD_CONFIG } from '../core/world-config.js';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

function julianDay(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

// NOAA-style low-order solar position. Accurate enough for a real-time game sky.
export function getSolarPosition(date = new Date(), latitude = WORLD_CONFIG.latitude, longitude = WORLD_CONFIG.longitude) {
  const jd = julianDay(date);
  const t = (jd - 2451545) / 36525;
  const meanLongitude = (280.46646 + t * (36000.76983 + 0.0003032 * t)) % 360;
  const meanAnomaly = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * DEG;
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const equationCenter = (1.914602 - t * (0.004817 + 0.000014 * t)) * Math.sin(meanAnomaly)
    + (0.019993 - 0.000101 * t) * Math.sin(2 * meanAnomaly)
    + 0.000289 * Math.sin(3 * meanAnomaly);
  const trueLongitude = meanLongitude + equationCenter;
  const omega = (125.04 - 1934.136 * t) * DEG;
  const apparentLongitude = (trueLongitude - 0.00569 - 0.00478 * Math.sin(omega)) * DEG;
  const obliquity = (23.439291 - 0.0130042 * t + 0.00256 * Math.cos(omega)) * DEG;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(apparentLongitude));
  const y = Math.tan(obliquity / 2) ** 2;
  const l0 = meanLongitude * DEG;
  const equationTime = 4 * RAD * (
    y * Math.sin(2 * l0) - 2 * eccentricity * Math.sin(meanAnomaly)
    + 4 * eccentricity * y * Math.sin(meanAnomaly) * Math.cos(2 * l0)
    - 0.5 * y * y * Math.sin(4 * l0) - 1.25 * eccentricity * eccentricity * Math.sin(2 * meanAnomaly)
  );
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const trueSolarMinutes = ((utcMinutes + equationTime + 4 * longitude) % 1440 + 1440) % 1440;
  const hourAngle = (trueSolarMinutes / 4 - 180) * DEG;
  const lat = latitude * DEG;
  const altitude = Math.asin(Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle));
  const azimuth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(lat) - Math.tan(declination) * Math.cos(lat)) + Math.PI;
  return { altitude, azimuth, declination, daylight: THREE.MathUtils.clamp((Math.sin(altitude) + 0.08) / 0.28, 0, 1) };
}

export function getLunarPosition(date = new Date(), latitude = WORLD_CONFIG.latitude, longitude = WORLD_CONFIG.longitude) {
  const jd = julianDay(date);
  const d = jd - 2451543.5;
  const node = (125.1228 - 0.0529538083 * d) * DEG;
  const inclination = 5.1454 * DEG;
  const periapsis = (318.0634 + 0.1643573223 * d) * DEG;
  const eccentricity = 0.0549;
  const meanAnomaly = (115.3654 + 13.0649929509 * d) * DEG;
  const eccentricAnomaly = meanAnomaly + eccentricity * Math.sin(meanAnomaly) * (1 + eccentricity * Math.cos(meanAnomaly));
  const xv = Math.cos(eccentricAnomaly) - eccentricity;
  const yv = Math.sqrt(1 - eccentricity * eccentricity) * Math.sin(eccentricAnomaly);
  const trueAnomaly = Math.atan2(yv, xv);
  const radius = Math.hypot(xv, yv);
  const xh = radius * (Math.cos(node) * Math.cos(trueAnomaly + periapsis) - Math.sin(node) * Math.sin(trueAnomaly + periapsis) * Math.cos(inclination));
  const yh = radius * (Math.sin(node) * Math.cos(trueAnomaly + periapsis) + Math.cos(node) * Math.sin(trueAnomaly + periapsis) * Math.cos(inclination));
  const zh = radius * Math.sin(trueAnomaly + periapsis) * Math.sin(inclination);
  const rightAscension = Math.atan2(yh, xh);
  const declination = Math.atan2(zh, Math.hypot(xh, yh));
  const gmst = (280.46061837 + 360.98564736629 * (jd - 2451545)) * DEG;
  const hourAngle = gmst + longitude * DEG - rightAscension;
  const lat = latitude * DEG;
  const altitude = Math.asin(Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle));
  const azimuth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(lat) - Math.tan(declination) * Math.cos(lat)) + Math.PI;
  const sun = getSolarPosition(date, latitude, longitude);
  const elongation = Math.acos(THREE.MathUtils.clamp(Math.cos(declination) * Math.cos(sun.declination) * Math.cos(rightAscension - Math.atan2(Math.sin(sun.azimuth), Math.cos(sun.azimuth))) + Math.sin(declination) * Math.sin(sun.declination), -1, 1));
  return { altitude, azimuth, illumination: (1 - Math.cos(elongation)) / 2, ageDays: ((jd - 2451550.1) % 29.530588853 + 29.530588853) % 29.530588853 };
}

export function directionFromHorizontal(azimuth, altitude, target = new THREE.Vector3()) {
  const horizontal = Math.cos(altitude);
  return target.set(Math.sin(azimuth) * horizontal, Math.sin(altitude), Math.cos(azimuth) * horizontal).normalize();
}
