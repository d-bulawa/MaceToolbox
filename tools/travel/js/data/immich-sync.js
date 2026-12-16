// Immich sync: the photo places of every person linked to an Immich person become visits (model/immich-import.js),
// new visits get the Immich albums that hold their first photo. Runs on "Sync Now" and once a day on open.

import { loadLookup, locatePlace } from "../model/geo.js";
import { staysOf, mergeStays, applyCandidates, cachedLocate } from "../model/immich-import.js";
import { peopleOf, metaOf } from "../model/travel.js";

export async function syncImmich(app, { onProgress } = {}) {
  const client = app.immich;
  if (!client) throw new Error("Immich is not connected");
  const linked = peopleOf(app.repo.map).filter((p) => p.immichId);
  if (!linked.length) return { added: [], updated: [], people: 0 };
  const data = await loadLookup();
  const locate = cachedLocate((lon, lat) => locatePlace(data, lon, lat));
  const meta = metaOf(app.repo.map);
  const stays = [];
  let photos = 0;
  for (const [i, p] of linked.entries()) {
    onProgress?.({ person: p.name, step: i + 1, of: linked.length, photos });
    const assets = await client.placesOf(p.immichId, (n) => onProgress?.({ person: p.name, step: i + 1, of: linked.length, photos: photos + n }));
    photos += assets.length;
    stays.push(...staysOf(p.id, assets, { locate, home: meta.home, homeRadiusKm: meta.homeRadiusKm }));
  }
  const candidates = mergeStays(stays);
  let result = { added: [], updated: [] };
  await app.repo.change((map) => {
    result = applyCandidates(map, candidates);
    map.meta.main = { ...metaOf(map), lastImmichSync: Date.now() };
    return map;
  }, "Immich sync");
  // albums of the new visits (the albums holding their first photo)
  const albums = {};
  for (const id of result.added) {
    const first = app.repo.map.visits[id]?.assets?.[0];
    if (!first) continue;
    const list = await client.albumsFor(first).catch(() => []);
    if (list.length) albums[id] = list.slice(0, 5).map((a) => ({ id: a.id, name: a.name }));
  }
  if (Object.keys(albums).length) await app.repo.change((map) => { for (const [id, a] of Object.entries(albums)) if (map.visits[id]) map.visits[id].albums = a; return map; }, "Immich albums linked");
  return { ...result, people: linked.length, photos };
}
