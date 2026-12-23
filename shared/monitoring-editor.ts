import {
  MONITOR_LIMITS,
  monitorUrl,
  type JsonValue,
  type MonitorTarget,
} from "./monitoring";

export function suggestTargetId(url: string, targets: MonitorTarget[]) {
  if (!monitorUrl.safeParse(url).success) return "";
  const host = new URL(url).hostname
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "");
  const used = new Set(targets.map((target) => target.id));
  for (let index = 1; index <= used.size + 1; index++) {
    const suffix = index === 1 ? "" : "-" + index;
    const stem = host
      .slice(0, MONITOR_LIMITS.TARGET_ID_LENGTH - suffix.length)
      .replace(/-+$/, "");
    const id = (stem || "endpoint") + suffix;
    if (!used.has(id)) return id;
  }
  return "";
}

export const JSON_FIELD_TYPES = [
  "string",
  "number",
  "boolean",
  "null",
  "object",
  "array",
] as const;
export type JsonField = {
  id: string;
  key: string;
  type: (typeof JSON_FIELD_TYPES)[number];
  value: string;
  children: JsonField[];
};
export function jsonFields(
  value: Record<string, JsonValue> | JsonValue[],
): JsonField[] {
  return Object.entries(value).map(([key, child]) => ({
    id: crypto.randomUUID(),
    key,
    type:
      child === null
        ? "null"
        : Array.isArray(child)
          ? "array"
          : (typeof child as "string" | "number" | "boolean" | "object"),
    value: child === null || typeof child === "object" ? "" : String(child),
    children:
      child !== null && typeof child === "object" ? jsonFields(child) : [],
  }));
}
export function jsonFieldsValue(
  fields: JsonField[],
  array = false,
): Record<string, JsonValue> | JsonValue[] {
  if (
    !array &&
    new Set(fields.map((field) => field.key)).size !== fields.length
  )
    throw new Error("JSON property names must be unique within each object.");
  const entries = fields.map((field): [string, JsonValue] => {
    let value: JsonValue;
    switch (field.type) {
      case "null":
        value = null;
        break;
      case "object":
        value = jsonFieldsValue(field.children, false);
        break;
      case "array":
        value = jsonFieldsValue(field.children, true) as JsonValue[];
        break;
      case "number":
        if (!field.value.trim() || !Number.isFinite(Number(field.value)))
          throw new Error(
            "Enter a finite number for each numeric JSON expectation.",
          );
        value = Number(field.value);
        break;
      case "boolean":
        value = field.value === "true";
        break;
      default:
        value = field.value;
    }
    return [field.key, value];
  });
  return array
    ? entries.map(([, value]) => value)
    : Object.fromEntries(entries);
}
