import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HomeDailyFocus } from "./HomeDailyFocus";
const props = {
  commission: "UPSC",
  commissionLabel: "UPSC (Civil Services)",
  count: 2,
  goal: 50,
  heading: "Keep your momentum going.",
  description: "A short PYQ set, then a little revision.",
  actionLabel: "Practise 10 questions",
  onAction: vi.fn(),
  onEditGoals: vi.fn(),
};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
describe("daily practice focus", () => {
  it("represents actual answers and one goal without pretending a saved session exists", () => {
    render(<HomeDailyFocus {...props} />);
    const progress = screen.getByRole("progressbar", {
      name: "Today’s question goal",
    });
    expect(progress).toHaveAttribute("aria-valuenow", "2");
    expect(progress).toHaveAttribute("aria-valuemax", "50");
    expect(progress).toHaveAttribute(
      "aria-valuetext",
      "2 of 50 questions answered today",
    );
    expect(screen.queryByText("Resume practice")).not.toBeInTheDocument();
    expect(document.querySelector(".df-progress-track > span")).toHaveStyle({
      width: "4%",
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Practise 10 questions" }),
    );
    expect(props.onAction).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Edit goals" }));
    expect(props.onEditGoals).toHaveBeenCalledOnce();
  });
  it("keeps zero progress honest and changes the companion only on actual completion", () => {
    const { rerender } = render(<HomeDailyFocus {...props} count={0} />);
    expect(document.querySelector(".daily-focus")).toHaveAttribute(
      "data-state",
      "new",
    );
    expect(document.querySelector(".study-buddy")).toHaveAttribute(
      "data-mood",
      "hello",
    );
    expect(document.querySelector(".df-step-middle")).not.toHaveClass(
      "is-done",
    );
    rerender(<HomeDailyFocus {...props} count={25} />);
    expect(document.querySelector(".df-step-middle")).toHaveClass("is-done");
    expect(document.querySelector(".study-buddy")).toHaveAttribute(
      "data-mood",
      "encourage",
    );
    rerender(
      <HomeDailyFocus {...props} count={55} actionLabel="Review my progress" />,
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "50",
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "55 of 50 questions answered today",
    );
    expect(document.querySelector(".study-buddy")).toHaveAttribute(
      "data-mood",
      "celebrate",
    );
    fireEvent.click(screen.getByRole("button", { name: "Review my progress" }));
    expect(props.onAction).toHaveBeenCalledOnce();
  });
  it("handles an invalid stored goal safely rather than drawing an invalid tracker", () => {
    render(<HomeDailyFocus {...props} goal={NaN} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuemax",
      "20",
    );
    expect(document.querySelector(".df-progress-track > span")).toHaveStyle({
      width: "10%",
    });
  });
});
