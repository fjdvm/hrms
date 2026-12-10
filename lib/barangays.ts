import barangays from "./data/philippine-barangays.json";

/** Province (or region, for independent cities) → city or municipality → its barangays, from the PSA PSGC snapshot. Server only: the file is large, so the edit dialog asks for one city's list. See lib/data/README.md. */
const BARANGAYS: Record<string, Record<string, string[]>> = barangays;

export const barangaysOf = (province: string, city: string): string[] => BARANGAYS[province]?.[city] ?? [];
export const isBarangay = (province: string, city: string, barangay: string) => barangaysOf(province, city).includes(barangay);
