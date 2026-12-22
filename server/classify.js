import { cities } from "./cities.js";

const sf = [37.7749, -122.4194];

export function distanceMiles([lat1, lng1], [lat2, lng2]) {
  const radians = degrees => degrees * Math.PI / 180;
  const a = Math.sin(radians(lat2 - lat1) / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) *
    Math.sin(radians(lng2 - lng1) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function classifyCamp(camp, coordinates = {}, radius = 25) {
  if (camp.delivery === "online") {
    return { status: camp.tech ? "eligible" : "excluded", distanceMiles: null, locationPrecision: null };
  }
  if (!["in_person", "hybrid"].includes(camp.delivery)) {
    return { status: "needs_review", distanceMiles: null, locationPrecision: null };
  }

  const addressKey = camp.address?.trim().toLowerCase();
  const cityKey = camp.city?.trim().toLowerCase();
  const exact = addressKey && coordinates[addressKey];
  const point = exact || (cityKey && cities[cityKey]);
  if (!Array.isArray(point) || point.length !== 2 ||
      !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
      Math.abs(point[0]) > 90 || Math.abs(point[1]) > 180) {
    return { status: "needs_review", distanceMiles: null, locationPrecision: null };
  }
  const distance = distanceMiles(sf, point);
  // City centers are approximate. Keep a review band just outside 25 miles.
  const status = distance <= radius ? "eligible" : distance <= radius + 5 ? "needs_review" : "excluded";
  return {
    status,
    distanceMiles: Math.round(distance * 10) / 10,
    locationPrecision: exact ? "address" : "city"
  };
}
