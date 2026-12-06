import type { Routine } from "@openbot/contracts/ipc";
import type { AgentTableSummary } from "../agent-data/agent-tables";

export function listedTable({ ownerAgentId, rowCount, ...table }: AgentTableSummary) {
  return {
    ...table,
    ...(ownerAgentId === null ? {} : { ownerAgentId }),
    ...(rowCount === null ? {} : { rowCount }),
  };
}

export function listedChannel<
  T extends { name: string; title: string; instructions: string; leadAgentId: string | null },
>({ title, leadAgentId, ...channel }: T, describe: (instructions: string) => string) {
  return {
    ...channel,
    ...(title && title !== channel.name ? { title } : {}),
    instructions: describe(channel.instructions),
    ...(leadAgentId === null ? {} : { leadAgentId }),
  };
}

export function listedRoutine({
  agentId: _agentId,
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...routine
}: Routine) {
  return routine;
}
