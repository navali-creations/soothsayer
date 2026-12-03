import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";

import { HideIndefinitelyToggle } from "./HideIndefinitelyToggle";

it.each([false, true, "mixed"] as const)(
  "supports keyboard activation with pressed=%s",
  async (pressed) => {
    const onToggle = vi.fn();
    const { user } = renderWithProviders(
      <HideIndefinitelyToggle
        pressed={pressed}
        label="Hide indefinitely"
        tooltip="Change the future-session rule"
        disabled={false}
        onToggle={onToggle}
      />,
    );
    const button = screen.getByRole("button", { name: "Hide indefinitely" });
    expect(button).toHaveAttribute("aria-pressed", String(pressed));
    await user.tab();
    await user.keyboard("[Enter]");
    expect(onToggle).toHaveBeenCalledOnce();
  },
);

it("blocks a busy save and supports a disabled indicator without a handler", async () => {
  const onToggle = vi.fn();
  const { user, rerender } = renderWithProviders(
    <HideIndefinitelyToggle
      pressed
      label="Hide indefinitely"
      tooltip="Updating visibility"
      disabled
      busy
      onToggle={onToggle}
    />,
  );
  await user.click(screen.getByRole("button"));
  expect(onToggle).not.toHaveBeenCalled();
  expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
  rerender(
    <HideIndefinitelyToggle
      pressed
      label="Hide indefinitely"
      tooltip="Finish the active session"
      disabled
    />,
  );
  expect(screen.getByRole("button")).toBeDisabled();
});
