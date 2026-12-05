export type Coordinate = {
  latitude: number
  longitude: number
}

const earthRadiusKilometre = 3959

function convertToRadian(degree: number): number {
  return (degree * Math.PI) / 180
}

export function calculateDistance(origin: Coordinate, destination: Coordinate): number {
  const latitudeDifference = convertToRadian(destination.latitude - origin.latitude)
  const longitudeDifference = convertToRadian(destination.longitude - origin.longitude)
  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(convertToRadian(origin.latitude)) *
      Math.cos(convertToRadian(destination.latitude)) *
      Math.sin(longitudeDifference / 2) ** 2
  return 2 * earthRadiusKilometre * Math.asin(Math.sqrt(haversine))
}
