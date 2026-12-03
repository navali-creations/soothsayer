import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { createTestStore } from "~/renderer/__test-setup__/test-store";
import { useBoundStore } from "~/renderer/store";

import { CardsFilterStatus } from "./CardsFilterStatus";

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});

it("keeps a later export confirmation visible alongside unrelated errors", async () => {
  const store = createTestStore();
  store.setState((s) => {
    s.cards.viewModeError = "Unable to remember the selected view.";
    s.cards.hiddenCardError = "Unable to save a hidden rule.";
  });
  await store.getState().cards.transferFilterConfig("export");
  vi.mocked(useBoundStore).mockReturnValue(store.getState());
  renderWithProviders(<CardsFilterStatus />);
  expect(screen.getByRole("status")).toHaveTextContent(
    "Exported 0 hidden cards.",
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    "Unable to remember the selected view.",
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    "Unable to save a hidden rule.",
  );
});
