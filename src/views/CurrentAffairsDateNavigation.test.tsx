import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CurrentAffairsDateNavigation } from "./CurrentAffairsDateNavigation";
afterEach(() => { cleanup(); vi.useRealTimers(); });
function show(value = "2026-10-14") {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-14T06:00:00Z"));
  const onChange = vi.fn();
  render(<CurrentAffairsDateNavigation value={value} availableDates={["2026-10-14", "2026-10-13"]} onChange={onChange} />);
  return onChange;
}
describe("Compact news date navigation", () => {
  it("shows one date control and opens the calendar only on demand", () => {
    show();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Choose news date/ }));
    expect(screen.getByRole("dialog", { name: "Choose publication date" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Select 15 October 2026" })).toBeDisabled();
  });
  it("selects a publication day and restores focus when the calendar closes", () => {
    const change = show();
    const trigger = screen.getByRole("button", { name: /^Choose news date/ });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Select 13 October 2026" }));
    expect(change).toHaveBeenCalledWith("2026-10-13");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });
  it("supports escape and outside dismissal", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: /^Choose news date/ }));
    fireEvent.keyDown(screen.getByRole("dialog"), {key: "Escape"});
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Choose news date/ }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("navigates days and exposes all dates without a duplicate date field", () => {
    const change = show();
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect(change).toHaveBeenCalledWith("2026-10-13");
    expect(screen.getByRole("button", { name: "Next day" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "All dates" }));
    expect(change).toHaveBeenCalledWith("");
  });
});
