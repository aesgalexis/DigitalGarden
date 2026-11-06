import { FLOWER_ENTRIES } from './catalog-data.js';

// Rarity is a reproducible frequency proxy, not conservation status or odds.
// GBIF Spain occurrence counts. Each entry records its snapshot date. Sampling and cultivated-plant
// biases apply. Boundaries: >=10,000 common, >=1,000 uncommon, otherwise rare.
export const RARITY = Object.freeze({
  common: { label: 'Common', color: '#83a38b', minimum: 10000 },
  uncommon: { label: 'Uncommon', color: '#729bb9', minimum: 1000 },
  rare: { label: 'Rare', color: '#b392bd', minimum: 0 },
});

export function rarityForCount(count) {
  if (!Number.isFinite(count) || count < 0) throw new TypeError('Invalid occurrence count');
  return count >= 10000 ? 'common' : count >= 1000 ? 'uncommon' : 'rare';
}

export const FLOWERS = Object.freeze(FLOWER_ENTRIES.map(entry => Object.freeze({
  ...entry, rarity: rarityForCount(entry.frequency.count),
  frequency: Object.freeze(entry.frequency), taxonomy: Object.freeze(entry.taxonomy),
})));

export const FLOWER_BY_ID = new Map(FLOWERS.map(flower => [flower.id, flower]));
export const FLOWER_BY_LATIN = new Map(FLOWERS.map(flower => [flower.latin.toLowerCase(), flower]));
