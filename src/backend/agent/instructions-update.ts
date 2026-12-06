export const INSTRUCTIONS_UPDATE_TAG = "openbot_instructions_update";

const MAX_UPDATE_SHARE = 0.4;

function instructionUnits(text: string): string[] {
  const units: string[] = [];
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const open = /^<([a-z_]+)>$/u.exec(line);
    const close = open ? lines.indexOf(`</${open[1]}>`, index + 1) : -1;
    if (close === -1) {
      units.push(line);
      continue;
    }
    units.push(lines.slice(index, close + 1).join("\n"));
    index = close;
  }
  return units.filter((unit) => unit.trim() !== "");
}

function unitsMissingFrom(units: readonly string[], other: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const unit of other) left.set(unit, (left.get(unit) ?? 0) + 1);
  return units.filter((unit) => {
    const count = left.get(unit) ?? 0;
    if (count === 0) return true;
    left.set(unit, count - 1);
    return false;
  });
}

export function developerInstructionsUpdate(delivered: string, current: string): string | null {
  const before = instructionUnits(delivered);
  const after = instructionUnits(current);
  const removed = unitsMissingFrom(before, after);
  const added = unitsMissingFrom(after, before);
  if (removed.length === 0 && added.length === 0) return null;
  const update = [
    `<${INSTRUCTIONS_UPDATE_TAG}>`,
    "OpenBot changed your developer instructions. All other parts of your developer instructions still apply.",
    ...(removed.length > 0 ? ["These parts no longer apply:", "<removed>", ...removed, "</removed>"] : []),
    ...(added.length > 0 ? ["These parts apply now:", "<added>", ...added, "</added>"] : []),
    `</${INSTRUCTIONS_UPDATE_TAG}>`,
  ].join("\n");
  return update.length <= current.length * MAX_UPDATE_SHARE ? update : null;
}
