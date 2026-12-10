import type { DecisionPanel } from "@openbot/contracts/ipc";
import { DecisionPanelCard } from "@openbot/ui/features/conversation/DecisionPanelCard";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { useConversationViewScope } from "./conversation-scope";
import { draftWithDecisionReply, readDecisionPanel } from "./decision-panel";

/**
 * A clickable list of decisions above the timeline of an agent conversation. It reads the agent's decision
 * file again whenever the agent is opened and whenever the window regains focus. A choice only fills the
 * composer; it never sends.
 */
export function ConversationDecisionPanel() {
  const { props, currentDraft, updateCurrentDraft, setComposerFocusRequest } = useConversationViewScope();
  const agentId = () => (props.channel ? undefined : props.agent?.id);
  const [panel, setPanel] = createSignal<DecisionPanel | null>(null);
  const [closed, setClosed] = createSignal(false);
  let generation = 0;

  async function load(id: string | undefined): Promise<void> {
    const mine = ++generation;
    const next = id === undefined ? null : await readDecisionPanel(id);
    if (mine === generation) setPanel(next);
  }

  createEffect(agentId, (id) => {
    setPanel(null);
    setClosed(false);
    void load(id);
  });
  createEffect(agentId, (id) => {
    if (id === undefined) return undefined;
    const refresh = () => void load(id);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  });
  onCleanup(() => {
    generation += 1;
  });

  function choose(reply: string): void {
    updateCurrentDraft({ text: draftWithDecisionReply(currentDraft().text, reply) });
    setComposerFocusRequest((value) => value + 1);
  }

  return (
    <Show when={!closed() && panel()}>
      {(shown) => <DecisionPanelCard panel={shown()} onChoose={choose} onClose={() => setClosed(true)} />}
    </Show>
  );
}
