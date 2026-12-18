// lib/geo.js - distance helpers
const toRad = (d) => (d * Math.PI) / 180;

// Great-circle distance in km
function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
// Roads are not straight lines: multiply by 1.3. Average city speed ~ 22 km/h
const roadKm = (km) => km * 1.3;
const travelMinutes = (km) => Math.max(2, Math.round((roadKm(km) / 22) * 60));

module.exports = { haversine, roadKm, travelMinutes };
