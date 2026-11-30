import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { TrialActions } from "../ui/trial-actions";

it.each(["email", "pec"] as const)("sends the saved %s draft with one explicit command", channel => {
  const action = vi.fn();
  const controller = {action, editable: true, dirty: false, status: {busy: false}};
  const message = {channel, state: "draft"};
  function actions() {
    const props = {message, controller} as ComponentProps<typeof TrialActions>;
    return <TrialActions {...props} />;
  }
  const view = render(actions());
  const send = screen.getByRole("button", {name: channel === "pec" ? "Invia PEC" : "Invia Email"});
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(action).not.toHaveBeenCalled();
  fireEvent.click(send);
  expect(action).toHaveBeenCalledWith("trial-dispatch");
  controller.dirty = true;
  view.rerender(actions());
  expect(send).toBeDisabled();
  fireEvent.click(screen.getByRole("button", {name:"Salva bozza"}));
  expect(action).toHaveBeenCalledWith("save");
  fireEvent.click(screen.getByRole("button", {name:"Annulla comunicazione"}));
  expect(action).toHaveBeenCalledWith("cancel");
  controller.dirty = false;
  controller.status.busy = true;
  view.rerender(actions());
  expect(screen.getAllByRole("button").every(button => button.hasAttribute("disabled"))).toBe(true);
  controller.status.busy = false;
  controller.editable = false;
  message.state = "submitted";
  view.rerender(actions());
  expect(screen.getAllByRole("button").every(button => button.hasAttribute("disabled"))).toBe(true);
});
