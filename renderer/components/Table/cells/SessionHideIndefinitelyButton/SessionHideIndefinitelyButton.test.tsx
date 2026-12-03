import { makeDetailedSession } from "~/renderer/__test-setup__/fixtures";
import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { createTestStore } from "~/renderer/__test-setup__/test-store";
import { useBoundStore } from "~/renderer/store";

import SessionHideIndefinitelyButton from "./SessionHideIndefinitelyButton";

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});

it.each(["current", "details"] as const)(
  "blocks %s controls for either game's active session and during exports",
  (kind) => {
    const store = createTestStore();
    const session = makeDetailedSession({
      priceSnapshot: {
        cardPrices: {},
        timestamp: "now",
        chaosToDivineRatio: 200,
      } as any,
    });
    store.setState((s) => {
      s.currentSession.poe1Session = session;
      s.sessionDetails.session = session;
    });
    vi.mocked(useBoundStore).mockImplementation(((selector: any) =>
      selector(store.getState())) as typeof useBoundStore);
    const { rerender } = renderWithProviders(
      <SessionHideIndefinitelyButton
        kind={kind}
        cardName="The Doctor"
        hidden
        hideIndefinitely={false}
      />,
    );
    if (kind === "current") expect(screen.getByRole("button")).toBeDisabled();
    else expect(screen.getByRole("button")).toBeEnabled();
    for (const reason of [
      "poe1",
      "poe2",
      "export",
      "remote-export",
      "stopping",
    ]) {
      store.setState((s) => {
        s.currentSession.poe1SessionInfo =
          reason === "poe1" ? { league: "Standard", startedAt: "now" } : null;
        s.currentSession.poe2SessionInfo =
          reason === "poe2" ? { league: "Standard", startedAt: "now" } : null;
        s.cards.isTransferringConfig = reason === "export";
        s.currentSession.isTransferringCardConfig = reason === "remote-export";
        s.currentSession.areSessionsStopping = reason === "stopping";
      });
      rerender(
        <SessionHideIndefinitelyButton
          kind={kind}
          cardName="The Doctor"
          hidden
          hideIndefinitely={false}
        />,
      );
      expect(screen.getByRole("button")).toBeDisabled();
    }
  },
);
