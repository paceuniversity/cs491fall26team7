// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AccountMenuCard from "./AccountMenuCard";

afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
  document.querySelectorAll("[data-test-opener]").forEach((node) => node.remove());
});

function renderMenu(props = {}) {
  const onClose = vi.fn();
  const opener = document.createElement("button");
  opener.type = "button";
  opener.textContent = "Open account menu";
  opener.setAttribute("data-test-opener", "true");
  document.body.appendChild(opener);
  opener.focus();

  const view = render(
    <AccountMenuCard
      title="Green Leaf Cafe"
      subtitle="owner@greenleaf.test"
      onClose={onClose}
      footer={<button type="button">Log Out</button>}
      {...props}
    >
      <button type="button">Business Settings</button>
    </AccountMenuCard>,
  );

  return { ...view, onClose, opener };
}

describe("AccountMenuCard", () => {
  it("renders the title, subtitle, children and footer in a modal dialog", () => {
    renderMenu();

    const dialog = screen.getByRole("dialog", { name: "Green Leaf Cafe" });

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByText("owner@greenleaf.test")).toBeInTheDocument();
    expect(within(dialog).getByText("Business Settings")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Log Out" })).toBeInTheDocument();
  });

  it("accepts a custom avatar icon", () => {
    renderMenu({ avatarIcon: "bi-shop" });

    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("i.bi-shop")).not.toBeNull();
  });

  it("closes on Escape and on backdrop click", async () => {
    const user = userEvent.setup();
    const { onClose } = renderMenu();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Close account menu" }));
    expect(onClose).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("moves focus into the card and returns it to the opener on unmount", () => {
    const { unmount, opener } = renderMenu();

    expect(screen.getByRole("dialog")).toHaveFocus();

    unmount();

    expect(opener).toHaveFocus();
  });

  it("traps Tab inside the card", async () => {
    const user = userEvent.setup();
    renderMenu();

    const close = screen.getByRole("button", { name: "Close" });
    const logout = screen.getByRole("button", { name: "Log Out" });

    logout.focus();
    await user.tab();
    expect(close).toHaveFocus();

    await user.tab({ shift: true });
    expect(logout).toHaveFocus();
  });

  it("locks body scroll while open and restores it on unmount", () => {
    document.body.style.overflow = "auto";

    const { unmount } = renderMenu();
    expect(document.body.style.overflow).toBe("hidden");

    unmount();
    expect(document.body.style.overflow).toBe("auto");
  });
});
