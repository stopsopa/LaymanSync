import type { MainOptionalTypes } from "../../tools/commonTypes";

export type ConfigLoad = { ok: true; data: MainOptionalTypes[] } | { ok: false; reason: string };

/**
 * Checks that parsed JSON has the shape of a LaymanSyncBulk config:
 * an array of objects with optional string `source` / `target` and optional boolean `delete`.
 * null / undefined means a new or empty file and is a valid empty config.
 * Unknown extra keys are tolerated (and preserved on save).
 */
export function validateConfig(raw: unknown): ConfigLoad {
  if (raw === null || raw === undefined) return { ok: true, data: [] };
  if (!Array.isArray(raw)) return { ok: false, reason: "Config must be a JSON array of entries." };
  for (const [i, e] of raw.entries()) {
    if (typeof e !== "object" || e === null || Array.isArray(e)) {
      return { ok: false, reason: `Entry ${i + 1} is not an object.` };
    }
    for (const k of ["source", "target"] as const) {
      if (e[k] !== undefined && typeof e[k] !== "string") {
        return { ok: false, reason: `Entry ${i + 1}: "${k}" must be a string.` };
      }
    }
    if (e.delete !== undefined && typeof e.delete !== "boolean") {
      return { ok: false, reason: `Entry ${i + 1}: "delete" must be true or false.` };
    }
  }
  return { ok: true, data: raw as MainOptionalTypes[] };
}
