// Invented sample travels for ?mock=1 and the Pages demo: three made-up people and their trips. No real data.
// Places carry only name and position; mock.js looks up country and region with the real map data.

export const SAMPLE_PEOPLE = [["pa", "Alex", 1], ["pb", "Sam", 3], ["pc", "Mia", 2]];
export const SAMPLE_HOME = { name: "Frankfurt am Main", lat: 50.1109, lon: 8.6821, country: "DE", region: "", regionName: "Hessen", level: "city" };

// [name, lat, lon, from, to, people, transport, note]
export const SAMPLE_VISITS = [
  ["Paris", 48.8566, 2.3522, "2016-05-12", "2016-05-16", "pa pb", "train", "Honeymoon prequel"],
  ["Barcelona", 41.3874, 2.1686, "2017-08-02", "2017-08-12", "pa pb", "flight"],
  ["New York", 40.7128, -74.006, "2018-10-01", "2018-10-08", "pa pb", "flight", "Marathon week"],
  ["Washington", 38.9072, -77.0369, "2018-10-08", "2018-10-11", "pa pb", "train"],
  ["Rome", 41.9028, 12.4964, "2019-04-18", "2019-04-23", "pa pb", "flight"],
  ["Vienna", 48.2082, 16.3738, "2019-12-27", "2019-12-31", "pa pb", "train"],
  ["Copenhagen", 55.6761, 12.5683, "2020-08-10", "2020-08-14", "pa pb pc", "car"],
  ["Amsterdam", 52.3676, 4.9041, "2021-06-03", "2021-06-06", "pa pb pc", "car"],
  ["Lisbon", 38.7223, -9.1393, "2022-04-09", "2022-04-14", "pa pb pc", "flight"],
  ["Porto", 41.1579, -8.6291, "2022-04-14", "2022-04-17", "pa pb pc", "car"],
  ["Tokyo", 35.6762, 139.6503, "2022-11-02", "2022-11-09", "pa", "flight", "Conference"],
  ["Kyoto", 35.0116, 135.7681, "2022-11-09", "2022-11-12", "pa", "train"],
  ["Innsbruck", 47.2692, 11.4041, "2023-02-18", "2023-02-25", "pa pb pc", "car", "First time on skis for Mia"],
  ["Reykjavik", 64.1466, -21.9426, "2023-07-20", "2023-07-28", "pa pb pc", "flight"],
  ["Cape Town", -33.9249, 18.4241, "2024-03-05", "2024-03-15", "pa pb", "flight"],
  ["Split", 43.5081, 16.4402, "2024-07-22", "2024-08-02", "pa pb pc", "car"],
  ["London", 51.5072, -0.1276, "2024-10-25", "2024-10-28", "pb pc", "flight"],
  ["Bangkok", 13.7563, 100.5018, "2025-02-10", "2025-02-14", "pa pb pc", "flight"],
  ["Chiang Mai", 18.7883, 98.9853, "2025-02-14", "2025-02-19", "pa pb pc", "flight"],
  ["Phuket", 7.8804, 98.3923, "2025-02-19", "2025-02-26", "pa pb pc", "flight"],
  ["Sydney", -33.8688, 151.2093, "2025-09-01", "2025-09-12", "pa", "flight", "Work trip"],
  ["Prague", 50.0755, 14.4378, "2025-12-05", "2025-12-08", "pb pc", "train"],
  ["Mexico City", 19.4326, -99.1332, "2026-04-01", "2026-04-09", "pa pb pc", "flight"],
  ["Lake Garda", 45.6, 10.65, "", "", "pb", "car"],
];

// photos the mock Immich finds: [lat, lon, date, people, count] (one trip not entered by hand yet, one already known)
export const SAMPLE_PHOTOS = [
  [37.9838, 23.7275, "2026-06-12", "pa pb pc", 46],   // Athens: new, comes in on the first sync
  [36.3932, 25.4615, "2026-06-15", "pa pb pc", 31],   // Santorini
  [38.7223, -9.1393, "2022-04-10", "pa pb pc", 64],   // Lisbon: matches the visit above
  [50.112, 8.683, "2026-01-02", "pa pb pc", 12],      // at home: skipped
];
export const SAMPLE_ALBUMS = [["al1", "Greece 2026", "2026-06-12"], ["al2", "Portugal Easter", "2022-04-09"], ["al3", "Best of 2025", "2025-01-01"]];
