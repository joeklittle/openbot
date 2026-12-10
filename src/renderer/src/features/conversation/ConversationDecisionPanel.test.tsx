import type { DecisionPanel } from "@openbot/contracts/ipc";
import { DecisionPanelCard } from "@openbot/ui/features/conversation/DecisionPanelCard";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { expect, it, vi } from "vitest";

const PANEL: DecisionPanel = {
  version: 1,
  generated: "2026-12-10T13:05:00-08:00",
  title: "Decisions waiting",
  hint: "Click a choice.",
  groups: [
    {
      label: "Urgent",
      items: [
        {
          id: "191",
          title: "Sample",
          summary: "MSJ window closes",
          detail: "Full detail text",
          due: "2026-12-10",
          badge: "ESCALATE",
          choices: [
            { label: "Yes", reply: "191 yes" },
            { label: "Ask", reply: "About #191: " },
          ],
        },
      ],
    },
  ],
};

it("lists items, expands one on click, and hands a choice's reply to onChoose without sending", async () => {
  const onChoose = vi.fn();
  render(() => <DecisionPanelCard panel={PANEL} onChoose={onChoose} onClose={vi.fn()} />);

  expect(screen.getByText("Urgent")).toBeTruthy();
  expect(screen.getByText("#191")).toBeTruthy();
  expect(screen.queryByText("Full detail text")).toBeNull();
  expect(screen.queryByText("Yes")).toBeNull();

  fireEvent.click(screen.getByText("MSJ window closes"));
  expect(await screen.findByText("Full detail text")).toBeTruthy();
  fireEvent.click(screen.getByText("Ask"));
  expect(onChoose).toHaveBeenCalledExactlyOnceWith("About #191: ");
});

it("closes through the close button", () => {
  const onClose = vi.fn();
  render(() => <DecisionPanelCard panel={PANEL} onChoose={vi.fn()} onClose={onClose} />);
  fireEvent.click(screen.getByRole("button", { name: "Hide decisions" }));
  expect(onClose).toHaveBeenCalledOnce();
});
