import type { PageFetcher, PlaceResult } from "./types";

/**
 * 25 invented businesses for free testing. Names, streets and links are made up.
 * Mix: 11 no website, 6 social only, 5 with a website, 1 temporarily closed
 * (no website, still shown), 2 permanently closed (always skipped).
 */
const C = { lat: 23.7808, lng: 90.4093 };
const at = (dLat: number, dLng: number) => ({ lat: C.lat + dLat, lng: C.lng + dLng });

export const SAMPLE_PLACES: PlaceResult[] = [
  { placeId: "sample_01", name: "Brightsmile Family Dental", address: "12 Lantern Road, Sample City", location: at(0.004, 0.002), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_02", name: "Green Leaf Physiotherapy", address: "4 Orchard Lane, Sample City", location: at(-0.006, 0.005), websiteUri: "https://www.facebook.com/greenleafphysio.sample", businessStatus: "OPERATIONAL" },
  { placeId: "sample_03", name: "Copperpot Kitchen", address: "88 Market Street, Sample City", location: at(0.009, -0.003), websiteUri: "https://copperpot-kitchen.example", businessStatus: "OPERATIONAL" },
  { placeId: "sample_04", name: "Quickfix Plumbing Co.", address: "3 Mill Yard, Sample City", location: at(-0.002, -0.008), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_05", name: "Rose Garden Eye Clinic", address: "21 Willow Avenue, Sample City", location: at(0.012, 0.007), websiteUri: "https://instagram.com/rosegardeneye.sample", businessStatus: "OPERATIONAL" },
  { placeId: "sample_06", name: "Harbor Light Bakery", address: "7 Quay Street, Sample City", location: at(-0.011, 0.001), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_07", name: "Northside Pediatric Care", address: "140 North Circle, Sample City", location: at(0.015, -0.006), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_08", name: "Old Mill Diner", address: "2 Mill Yard, Sample City", location: at(-0.003, -0.009), websiteUri: null, businessStatus: "CLOSED_PERMANENTLY" },
  { placeId: "sample_09", name: "Spark Electrical Services", address: "55 Foundry Street, Sample City", location: at(0.006, 0.011), websiteUri: "https://wa.me/0000000000", businessStatus: "OPERATIONAL" },
  { placeId: "sample_10", name: "Calm Waters Dental Studio", address: "9 River Walk, Sample City", location: at(-0.008, -0.004), websiteUri: "https://calmwatersdental.example", businessStatus: "OPERATIONAL" },
  { placeId: "sample_11", name: "Saffron Table", address: "31 Spice Row, Sample City", location: at(0.002, -0.012), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_12", name: "Peak Fitness Clinic", address: "60 Hill Road, Sample City", location: at(0.018, 0.003), websiteUri: "https://linktr.ee/peakfitness.sample", businessStatus: "OPERATIONAL" },
  { placeId: "sample_13", name: "Little Steps Speech Therapy", address: "17 School Lane, Sample City", location: at(-0.014, 0.009), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_14", name: "Ironclad Auto Repair", address: "101 Depot Road, Sample City", location: at(0.007, -0.015), websiteUri: "https://ironclad-auto.example", businessStatus: "OPERATIONAL" },
  { placeId: "sample_15", name: "Lotus Skin & Laser Clinic", address: "44 Garden Street, Sample City", location: at(-0.005, 0.014), websiteUri: null, businessStatus: "CLOSED_TEMPORARILY" },
  { placeId: "sample_16", name: "Morning Brew Cafe", address: "5 Station Square, Sample City", location: at(0.001, 0.006), websiteUri: "https://facebook.com/morningbrew.sample", businessStatus: "OPERATIONAL" },
  { placeId: "sample_17", name: "Evergreen Veterinary Clinic", address: "72 Park Lane, Sample City", location: at(0.011, -0.010), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_18", name: "Blue Tile Bathrooms", address: "26 Kiln Street, Sample City", location: at(-0.016, -0.002), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_19", name: "City Heart Cardiology", address: "3 Central Plaza, Sample City", location: at(0.003, 0.016), websiteUri: "https://cityheart-cardiology.example", businessStatus: "OPERATIONAL" },
  { placeId: "sample_20", name: "Golden Wok", address: "90 Lantern Road, Sample City", location: at(-0.009, 0.012), websiteUri: "https://www.tiktok.com/@goldenwok.sample", businessStatus: "OPERATIONAL" },
  { placeId: "sample_21", name: "Sunrise Home Cleaning", address: "14 Elm Court, Sample City", location: at(0.014, 0.010), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_22", name: "Corner Stitch Tailors", address: "8 Weaver Street, Sample City", location: at(-0.001, -0.016), websiteUri: null, businessStatus: "CLOSED_PERMANENTLY" },
  { placeId: "sample_23", name: "Willowbrook Dental Care", address: "35 Brook Road, Sample City", location: at(-0.012, -0.011), websiteUri: null, businessStatus: "OPERATIONAL" },
  { placeId: "sample_24", name: "Hilltop Pizza House", address: "19 Hill Road, Sample City", location: at(0.017, -0.013), websiteUri: "https://hilltop-pizza.example", businessStatus: "OPERATIONAL" },
  { placeId: "sample_25", name: "Clearview Hearing Centre", address: "50 Bell Street, Sample City", location: at(-0.004, 0.018), websiteUri: null, businessStatus: "OPERATIONAL" },
];

/** Page sizes 10, 10, 5 so paging and request counting get exercised. */
const SAMPLE_PAGES = [SAMPLE_PLACES.slice(0, 10), SAMPLE_PLACES.slice(10, 20), SAMPLE_PLACES.slice(20)];

/** Same 25 businesses for any niche and city. Costs nothing. */
export const samplePageFetcher: PageFetcher = async (_query, pageToken) => {
  const index = pageToken ? Number(pageToken.replace("sample-page-", "")) : 0;
  const places = SAMPLE_PAGES[index] ?? [];
  const next = index + 1 < SAMPLE_PAGES.length ? `sample-page-${index + 1}` : null;
  return { places, nextPageToken: next };
};
