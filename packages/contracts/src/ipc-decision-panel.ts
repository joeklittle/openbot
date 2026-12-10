import { isDynamicRecord } from "./runtime-values";

/** Largest decision file main reads, in bytes. */
export const DECISION_PANEL_MAX_BYTES = 2 * 1024 * 1024;

export const DECISION_PANEL_LIMITS = {
  groups: 20,
  items: 300,
  choices: 8,
  title: 200,
  hint: 400,
  label: 200,
  summary: 1_000,
  detail: 20_000,
  reply: 4_000,
  short: 80,
} as const;

export interface DecisionPanelChoice {
  label: string;
  reply: string;
}

export interface DecisionPanelItem {
  id: string;
  title: string;
  summary: string;
  detail: string;
  due: string;
  badge: string;
  choices: DecisionPanelChoice[];
}

export interface DecisionPanelGroup {
  label: string;
  items: DecisionPanelItem[];
}

export interface DecisionPanel {
  version: 1;
  generated: string;
  title: string;
  hint: string;
  groups: DecisionPanelGroup[];
}

const AGENT_ID = /^agent-[0-9a-f-]{36}$/i;

export function isDecisionPanelAgentId(value: unknown): value is string {
  return typeof value === "string" && AGENT_ID.test(value);
}

function text(value: unknown, limit: number): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value).slice(0, limit);
  return typeof value === "string" ? value.slice(0, limit) : "";
}

function sanitizeChoice(value: unknown): DecisionPanelChoice | null {
  if (!isDynamicRecord(value)) return null;
  const reply = text(value.reply, DECISION_PANEL_LIMITS.reply);
  if (reply.trim() === "") return null;
  const label = text(value.label, DECISION_PANEL_LIMITS.label).trim();
  return { label: label || reply.slice(0, DECISION_PANEL_LIMITS.short), reply };
}

function sanitizeItem(value: unknown): DecisionPanelItem | null {
  if (!isDynamicRecord(value)) return null;
  const id = text(value.id, DECISION_PANEL_LIMITS.short).trim();
  const title = text(value.title, DECISION_PANEL_LIMITS.title).trim();
  const summary = text(value.summary, DECISION_PANEL_LIMITS.summary).trim();
  if (id === "" && title === "" && summary === "") return null;
  const choices = (Array.isArray(value.choices) ? value.choices : [])
    .slice(0, DECISION_PANEL_LIMITS.choices)
    .flatMap((choice) => sanitizeChoice(choice) ?? []);
  return {
    id,
    title,
    summary,
    detail: text(value.detail, DECISION_PANEL_LIMITS.detail),
    due: text(value.due, DECISION_PANEL_LIMITS.short).trim(),
    badge: text(value.badge, DECISION_PANEL_LIMITS.short).trim(),
    choices,
  };
}

/**
 * Checks and trims parsed decision-file JSON. Unknown versions and files with no usable item answer null.
 * Every field but the groups, items, choices, replies and labels is optional.
 */
export function sanitizeDecisionPanel(value: unknown): DecisionPanel | null {
  if (!isDynamicRecord(value) || value.version !== 1 || !Array.isArray(value.groups)) return null;
  let remaining: number = DECISION_PANEL_LIMITS.items;
  const groups: DecisionPanelGroup[] = [];
  for (const group of value.groups.slice(0, DECISION_PANEL_LIMITS.groups)) {
    if (remaining <= 0) break;
    if (!isDynamicRecord(group) || !Array.isArray(group.items)) continue;
    const items = group.items.slice(0, remaining).flatMap((item) => sanitizeItem(item) ?? []);
    if (items.length === 0) continue;
    remaining -= items.length;
    groups.push({ label: text(group.label, DECISION_PANEL_LIMITS.label).trim(), items });
  }
  if (groups.length === 0) return null;
  return {
    version: 1,
    generated: text(value.generated, DECISION_PANEL_LIMITS.short).trim(),
    title: text(value.title, DECISION_PANEL_LIMITS.title).trim(),
    hint: text(value.hint, DECISION_PANEL_LIMITS.hint).trim(),
    groups,
  };
}

/** Preload decoder for the read result. A value that fails the check shows no card. */
export function decodeDecisionPanelResult(value: unknown): DecisionPanel | null {
  return sanitizeDecisionPanel(value);
}
