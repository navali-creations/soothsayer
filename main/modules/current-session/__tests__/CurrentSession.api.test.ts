import { beforeEach, describe, expect, it, vi } from "vitest";

import { CurrentSessionAPI } from "../CurrentSession.api";
import { CurrentSessionChannel } from "../CurrentSession.channels";

const { invoke, on, removeListener } = vi.hoisted(() => ({
  invoke: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
}));
vi.mock("electron", () => ({ ipcRenderer: { invoke, on, removeListener } }));
beforeEach(() => vi.resetAllMocks());

describe("hidden-card edit state preload contract", () => {
  it("loads both stopping and transfer state", async () => {
    const state = { isStopping: true, isTransferring: false };
    invoke.mockResolvedValue(state);
    expect(await CurrentSessionAPI.getCardRuleEditState()).toEqual(state);
    expect(invoke).toHaveBeenCalledWith(
      CurrentSessionChannel.GetCardRuleEditState,
    );
  });
  it.each([
    null,
    undefined,
    "invalid",
    {},
    { isTransferring: 1, isStopping: false },
    { isTransferring: false },
    { isTransferring: false, isStopping: "true" },
    { success: false, error: "private error" },
  ])("rejects malformed or failed state: %j", async (result) => {
    invoke.mockResolvedValue(result);
    await expect(CurrentSessionAPI.getCardRuleEditState()).rejects.toThrow(
      "Unable to load hidden-card edit state",
    );
  });
  it("forwards state events and removes the listener on cleanup", () => {
    const callback = vi.fn();
    const cleanup = CurrentSessionAPI.onCardRuleEditStateChanged(callback);
    const [channel, listener] = on.mock.calls[0];
    const state = { isStopping: false, isTransferring: true };
    listener({}, state);
    expect(callback).toHaveBeenCalledWith(state);
    cleanup();
    expect(removeListener).toHaveBeenCalledWith(channel, listener);
  });
  it("requires and forwards the completed session ID for historical rule changes", async () => {
    invoke.mockResolvedValue({ success: true });
    await CurrentSessionAPI.setCardHiddenIndefinitely(
      "poe1",
      "The Doctor",
      true,
      "completed-session",
    );
    expect(invoke).toHaveBeenCalledWith(
      CurrentSessionChannel.SetCardHiddenIndefinitely,
      "poe1",
      "The Doctor",
      true,
      "completed-session",
    );
  });
});
