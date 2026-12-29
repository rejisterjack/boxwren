export function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function keyName(value: unknown) {
  const name = typeof value === "string" ? value.trim() : "";
  return Buffer.byteLength(name) <= 80 ? name : "";
}
export function validRun(value: unknown) {
  if (!object(value)) return false;
  for (const k of ["wasm_text", "wasm_base64", "entry"])
    if (k in value && typeof value[k] !== "string") return false;
  for (const k of ["fuel", "wall_ms", "memory_bytes"])
    if (k in value && (typeof value[k] !== "number" || !Number.isFinite(value[k]))) return false;
  if ("args" in value && !Array.isArray(value.args)) return false;
  return !("wait" in value) || value.wait === true;
}
