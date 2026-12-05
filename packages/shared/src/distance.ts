import type { CoordinateType } from "./type/coordinate.js"

// Physical constant: the Earth's mean radius in kilometres (International Union of Geodesy and Geophysics).
const earthRadiusKilometre = 6371

function convertToRadian(degree: number): number {
  return (degree * Math.PI) / 180
}

export function calculateDistance(origin: CoordinateType, destination: CoordinateType): number {
  const latitudeDifference = convertToRadian(destination.latitude - origin.latitude)
  const longitudeDifference = convertToRadian(destination.longitude - origin.longitude)
  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(convertToRadian(origin.latitude)) *
      Math.cos(convertToRadian(destination.latitude)) *
      Math.sin(longitudeDifference / 2) ** 2
  // Guards against rounding pushing the value above 1, where Math.asin returns NaN.
  return 2 * earthRadiusKilometre * Math.asin(Math.min(1, Math.sqrt(haversine)))
}
