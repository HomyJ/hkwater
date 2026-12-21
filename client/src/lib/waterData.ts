export type RainfallPoint = { date: string; rain: number; quality?: string };
export type ReservoirRow = { name: string; storage: number; full: number | null };
export type StorageSnapshot = { date: string; rows: ReservoirRow[] };

export const INDIVIDUAL_STORAGE_SOURCE = "https://data.gov.hk/tc-data/dataset/hk-wsd-wsd2-storage-position-individual-reservoir-bi-weekly";
export const RAINFALL_SOURCE = "https://data.gov.hk/tc-data/dataset/hk-hko-rss-daily-total-rainfall";
const BASE_URL = import.meta.env.BASE_URL;

export const INDIVIDUAL_STORAGE_DATA = `${BASE_URL}data/individual-storage.json`;
export const RAINFALL_DATA = `${BASE_URL}data/daily-rainfall-hko.json`;
