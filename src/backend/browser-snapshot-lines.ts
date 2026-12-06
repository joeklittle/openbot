import type { BrowserElement } from "@openbot/contracts/ipc";

const ROLE_TAGS: Readonly<Record<string, readonly string[]>> = {
  button: ["button"],
  link: ["a"],
  textbox: ["input", "textarea"],
  searchbox: ["input"],
  combobox: ["input"],
  checkbox: ["input"],
  radio: ["input"],
  slider: ["input"],
  spinbutton: ["input"],
  option: ["option"],
  img: ["img"],
};

function elementLine(element: BrowserElement): string {
  const tokens = [element.ref];
  if (element.role) tokens.push(element.role);
  tokens.push(JSON.stringify(element.name));
  if (!element.role || !ROLE_TAGS[element.role]?.includes(element.tag)) tokens.push(`<${element.tag}>`);
  if (element.value !== null) tokens.push(`value=${JSON.stringify(element.value)}`);
  if (element.description) tokens.push(`description=${JSON.stringify(element.description)}`);
  tokens.push(...element.states);
  const { bounds, frame } = element;
  if (bounds) tokens.push(`bounds=${bounds.x},${bounds.y},${bounds.width},${bounds.height}`);
  if (frame) tokens.push(`frame=${frame.id}`);
  return tokens.join(" ");
}

export function snapshotElementLines<T extends { elements: BrowserElement[] }>(
  snapshot: T,
): Omit<T, "elements"> & { elements: string[]; frames?: Record<string, string> } {
  const frames = new Map<string, string>();
  for (const { frame } of snapshot.elements) if (frame && !frames.has(frame.id)) frames.set(frame.id, frame.url);
  return {
    ...snapshot,
    elements: snapshot.elements.map(elementLine),
    ...(frames.size > 0 ? { frames: Object.fromEntries(frames) } : {}),
  };
}
