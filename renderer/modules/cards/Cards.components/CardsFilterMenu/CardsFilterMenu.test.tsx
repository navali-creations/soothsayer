import { fireEvent } from "@testing-library/react";

import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { useBoundStore } from "~/renderer/store";

import { CardsFilterMenu } from "./CardsFilterMenu";

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});

const transferFilterConfig = vi.fn();

beforeEach(() => {
  transferFilterConfig.mockReset();
  vi.mocked(useBoundStore).mockReturnValue({
    currentSession: {
      getHiddenCardEditBlockedReason: () => null,
      isTransferringCardConfig: false,
    },
    cards: {
      getCanImportConfig: () => true,
      transferFilterConfig,
      isTransferringConfig: false,
    },
  } as any);
});

describe("CardsFilterMenu", () => {
  it("provides a labeled horizontal-dots trigger and describes additive imports", () => {
    renderWithProviders(<CardsFilterMenu />);
    expect(
      screen.getByRole("button", { name: "Hidden-card config" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Hide imported cards indefinitely"),
    ).toBeInTheDocument();
  });

  it.each(["export", "import"] as const)(
    "starts %s from its config action",
    (action) => {
      renderWithProviders(<CardsFilterMenu />);
      // JSDOM does not open native popovers; exercise the real button handler.
      fireEvent.click(
        screen.getByText(
          action === "export" ? "Export config" : "Import config",
        ),
      );
      expect(transferFilterConfig).toHaveBeenCalledWith(action);
    },
  );

  it("disables both config actions while a transfer is in progress", () => {
    vi.mocked(useBoundStore).mockReturnValue({
      currentSession: {
        getHiddenCardEditBlockedReason: () => null,
        isTransferringCardConfig: false,
      },
      cards: {
        getCanImportConfig: () => true,
        transferFilterConfig,
        isTransferringConfig: true,
      },
    } as any);
    renderWithProviders(<CardsFilterMenu />);
    expect(screen.getByText("Export config").closest("button")).toBeDisabled();
    expect(screen.getByText("Import config").closest("button")).toBeDisabled();
  });

  it("disables imports during a session and explains how to enable them", () => {
    vi.mocked(useBoundStore).mockReturnValue({
      currentSession: {
        getHiddenCardEditBlockedReason: () => null,
        isTransferringCardConfig: false,
      },
      cards: {
        getCanImportConfig: () => false,
        transferFilterConfig,
        isTransferringConfig: false,
      },
    } as any);
    renderWithProviders(<CardsFilterMenu />);
    const importButton = screen.getByText("Import config").closest("button")!;
    expect(importButton).toBeDisabled();
    expect(importButton).toHaveAttribute(
      "aria-description",
      "Finish all active sessions before importing hidden cards.",
    );
    expect(screen.getByText("Export config").closest("button")).toBeEnabled();
    fireEvent.click(importButton);
    expect(transferFilterConfig).not.toHaveBeenCalled();
  });
});
