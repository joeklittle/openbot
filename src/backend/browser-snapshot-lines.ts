import type {
  BrowserActionHistoryEntry,
  BrowserDiagnosticEntry,
  BrowserElement,
  BrowserFocus,
} from "@openbot/contracts/ipc";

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

interface SnapshotFields {
  elements: BrowserElement[];
  loading?: boolean;
  truncated?: boolean;
  focus?: BrowserFocus | null;
  diagnostics?: BrowserDiagnosticEntry[];
  actions?: BrowserActionHistoryEntry[];
}

type DefaultSnapshotKey = "elements" | "loading" | "truncated" | "focus" | "diagnostics" | "actions";

export function snapshotElementLines<T extends SnapshotFields>(
  snapshot: T,
): Omit<T, DefaultSnapshotKey> & {
  elements: string[];
  frames?: Record<string, string>;
  loading?: true;
  truncated?: true;
  focus?: BrowserFocus;
  diagnostics?: BrowserDiagnosticEntry[];
  actions?: BrowserActionHistoryEntry[];
} {
  const { elements, loading, truncated, focus, diagnostics, actions, ...rest } = snapshot;
  const frames = new Map<string, string>();
  for (const { frame } of elements) if (frame && !frames.has(frame.id)) frames.set(frame.id, frame.url);
  return {
    ...rest,
    ...(loading ? { loading: true as const } : {}),
    ...(truncated ? { truncated: true as const } : {}),
    ...(focus ? { focus } : {}),
    ...(diagnostics?.length ? { diagnostics } : {}),
    ...(actions?.length ? { actions } : {}),
    elements: elements.map(elementLine),
    ...(frames.size > 0 ? { frames: Object.fromEntries(frames) } : {}),
  };
}

export function actionStatusView<T extends { loading: boolean; focus: BrowserFocus | null }>(
  status: T,
): Omit<T, "loading" | "focus"> & { loading?: true; focus?: BrowserFocus } {
  const { loading, focus, ...rest } = status;
  return { ...rest, ...(loading ? { loading: true as const } : {}), ...(focus ? { focus } : {}) };
}
