import type { Language } from "../preferences/language";

const MEGABYTE = 1_000_000;
const GIGABYTE = 1_000_000_000;

/**
 * A download size as the picker shows it before the visitor chooses a model:
 * whole megabytes below 1 GB, gigabytes with one decimal from there on.
 *
 * @example downloadSizeLabel(1_101_000_000, "pt-BR") // "1,1 GB"
 */
export function downloadSizeLabel(bytes: number, language: Language): string {
  if (bytes < GIGABYTE) return `${Math.round(bytes / MEGABYTE)} MB`;
  const gigabytes = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${gigabytes.format(bytes / GIGABYTE)} GB`;
}
