import type { BrowserElement } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { actionStatusView, snapshotElementLines } from "./browser-snapshot-lines";

const frame = { id: "F1A2B3C4D5E6F708192A3B4C5D6E7F80", url: "https://pay.example.com/checkout/form?session=abc" };

function element(ref: string, name: string, inFrame: boolean): BrowserElement {
  return {
    ref,
    role: "button",
    name,
    description: "",
    tag: "button",
    value: null,
    states: [],
    disabled: false,
    bounds: null,
    frame: inFrame ? frame : null,
  };
}

describe("snapshotElementLines", () => {
  it("gives each frame URL once and only the frame id on each element", () => {
    const lines = snapshotElementLines({
      url: "https://shop.example.com/",
      elements: [element("1:main:5", "Back", false), element("1:t:6", "Pay", true), element("1:t:7", "Cancel", true)],
    });
    expect(lines.frames).toEqual({ [frame.id]: frame.url });
    expect(lines.elements).toEqual([
      '1:main:5 button "Back"',
      `1:t:6 button "Pay" frame=${frame.id}`,
      `1:t:7 button "Cancel" frame=${frame.id}`,
    ]);
    expect(JSON.stringify(lines).split(frame.url).length - 1).toBe(1);
  });

  it("sends no frames key on a page without frames", () => {
    expect(snapshotElementLines({ elements: [element("1:main:5", "Back", false)] })).toEqual({
      elements: ['1:main:5 button "Back"'],
    });
  });
});

describe("snapshot and action defaults", () => {
  const fill = { mode: "fill" as const, width: 1312, height: 905, deviceScaleFactor: 1, preset: null };

  it("leaves out snapshot fields at their default value", () => {
    const view = snapshotElementLines({
      tabId: "tab-1",
      loading: false,
      viewport: fill,
      text: "Hello",
      elements: [],
      truncated: false,
      focus: null,
      diagnostics: [],
      actions: [],
    });
    expect(view).toEqual({ tabId: "tab-1", viewport: fill, text: "Hello", elements: [] });
  });

  it("keeps snapshot fields that are set", () => {
    const viewport = {
      mode: "custom" as const,
      width: 390,
      height: 844,
      deviceScaleFactor: 3,
      preset: "mobile" as const,
    };
    const focus = { tag: "input", role: "textbox", name: "Email", editable: true, inFrame: false };
    const view = snapshotElementLines({ loading: true, viewport, elements: [], truncated: true, focus });
    expect(view).toEqual({ loading: true, viewport, elements: [], truncated: true, focus });
  });

  it("leaves out a false loading and a null focus after an action", () => {
    expect(
      actionStatusView({
        tabId: "tab-1",
        revision: 3,
        title: "A",
        url: "https://a.test/",
        loading: false,
        focus: null,
      }),
    ).toEqual({
      tabId: "tab-1",
      revision: 3,
      title: "A",
      url: "https://a.test/",
    });
  });
});
