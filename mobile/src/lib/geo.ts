import type { Campus, Unit } from './types';

/** Distancia en metros entre dos coordenadas (fórmula de Haversine). */
export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Busca la sede más cercana dentro de su radio. El cálculo se hace en el
 * dispositivo: la ubicación nunca se envía al servidor.
 */
export function findCampus(units: Unit[], lat: number, lon: number): { unit: Unit; campus: Campus; meters: number } | null {
  let best: { unit: Unit; campus: Campus; meters: number } | null = null;
  for (const unit of units) {
    for (const campus of unit.campuses) {
      const m = distanceMeters(lat, lon, campus.latitude, campus.longitude);
      if (m <= campus.radius_m && (!best || m < best.meters)) best = { unit, campus, meters: m };
    }
  }
  return best;
}
