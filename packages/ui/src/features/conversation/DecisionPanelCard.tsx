import type { DecisionPanel, DecisionPanelItem } from "@openbot/contracts/ipc";
import { Button, ChevronDown, ChevronRight, ChevronUp, IconButton, X } from "@openbot/ui";
import { createSignal, createUniqueId, For, Show } from "solid-js";
import { useText } from "../../text";

export function decisionPanelTimeLabel(generated: string, locale?: string): string | null {
  const time = Date.parse(generated);
  if (!generated || Number.isNaN(time)) return null;
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(time);
}

export function decisionPanelCount(panel: DecisionPanel): number {
  return panel.groups.reduce((total, group) => total + group.items.length, 0);
}

export interface DecisionPanelCardProps {
  panel: DecisionPanel;
  /** Puts a reply in the composer. It must never send. */
  onChoose: (reply: string) => void;
  onClose: () => void;
}

function itemKey(groupIndex: number, itemIndex: number): string {
  return `${groupIndex}:${itemIndex}`;
}

export function DecisionPanelCard(props: DecisionPanelCardProps) {
  const { t } = useText();
  const listId = createUniqueId();
  const [collapsed, setCollapsed] = createSignal(false);
  const [expanded, setExpanded] = createSignal<string | null>(null);
  const time = () => decisionPanelTimeLabel(props.panel.generated);
  const heading = () => props.panel.title || t("conversation.decisions.title");

  function row(item: DecisionPanelItem, key: string) {
    const open = () => expanded() === key;
    const detailId = `${listId}-${key.replace(":", "-")}`;
    return (
      <li class="decision-panel-item" data-open={open() ? "" : undefined}>
        <Button
          variant="ghost"
          class="decision-panel-row"
          aria-expanded={open() ? "true" : "false"}
          aria-controls={detailId}
          onClick={() => setExpanded(open() ? null : key)}
        >
          <Show when={open()} fallback={<ChevronRight aria-hidden="true" class="decision-panel-chevron" />}>
            <ChevronDown aria-hidden="true" class="decision-panel-chevron" />
          </Show>
          <span class="decision-panel-text">
            <Show when={item.id}>
              <span class="decision-panel-id">#{item.id}</span>
            </Show>
            <Show when={item.title}>
              <span class="decision-panel-item-title">{item.title}</span>
            </Show>
            <Show when={item.title && item.summary}>
              <span class="decision-panel-dash" aria-hidden="true">
                {" — "}
              </span>
            </Show>
            <Show when={item.summary}>
              <span class="decision-panel-summary">{item.summary}</span>
            </Show>
          </span>
          <Show when={item.due}>
            <span class="decision-panel-due">{item.due}</span>
          </Show>
          <Show when={item.badge}>
            <span class="decision-panel-badge">{item.badge}</span>
          </Show>
        </Button>
        <Show when={open()}>
          <div id={detailId} class="decision-panel-detail">
            <Show when={item.detail}>
              <p class="decision-panel-detail-text">{item.detail}</p>
            </Show>
            <Show when={item.choices.length > 0}>
              <div class="decision-panel-choices">
                <For each={item.choices}>
                  {(choice) => (
                    <Button
                      variant="outline"
                      size="sm"
                      class="decision-panel-choice"
                      title={choice.reply}
                      onClick={() => props.onChoose(choice.reply)}
                    >
                      {choice.label}
                    </Button>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </Show>
      </li>
    );
  }

  return (
    <section
      class="decision-panel"
      aria-label={t("conversation.decisions.label")}
      data-collapsed={collapsed() ? "" : undefined}
    >
      <header class="decision-panel-header">
        <h2 class="decision-panel-title">
          {heading()} <span class="decision-panel-count">({decisionPanelCount(props.panel)})</span>
        </h2>
        <Show when={time()}>
          {(label) => <span class="decision-panel-time">{t("conversation.decisions.asOf", { time: label() })}</span>}
        </Show>
        <span class="decision-panel-spacer" />
        <IconButton
          label={collapsed() ? t("conversation.decisions.expand") : t("conversation.decisions.collapse")}
          variant="ghost"
          size="icon-xs"
          aria-expanded={collapsed() ? "false" : "true"}
          aria-controls={listId}
          onClick={() => setCollapsed((value) => !value)}
        >
          <Show when={collapsed()} fallback={<ChevronUp aria-hidden="true" />}>
            <ChevronDown aria-hidden="true" />
          </Show>
        </IconButton>
        <IconButton
          label={t("conversation.decisions.close")}
          variant="ghost"
          size="icon-xs"
          data-cuelume-tap="close"
          onClick={() => props.onClose()}
        >
          <X aria-hidden="true" />
        </IconButton>
      </header>
      <div id={listId} class="decision-panel-body" hidden={collapsed()}>
        <Show when={props.panel.hint}>
          <p class="decision-panel-hint">{props.panel.hint}</p>
        </Show>
        <For each={props.panel.groups}>
          {(group, groupIndex) => (
            <div class="decision-panel-group">
              <Show when={group.label}>
                <h3 class="decision-panel-group-label">{group.label}</h3>
              </Show>
              <ul class="decision-panel-items">
                <For each={group.items}>{(item, itemIndex) => row(item, itemKey(groupIndex(), itemIndex()))}</For>
              </ul>
            </div>
          )}
        </For>
      </div>
    </section>
  );
}
