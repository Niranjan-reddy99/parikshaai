import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PublicPracticePreview } from "./PublicPracticePreview";
afterEach(cleanup);
it("requires an answer and explains an incorrect choice without sending a request", () => {
  render(<PublicPracticePreview />);
  expect(screen.getByRole("button", { name: "Check answer" })).toBeDisabled();
  fireEvent.click(
    screen.getByRole("radio", {
      name: "An increase in the price of one product",
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Check answer" }));
  expect(screen.getByRole("status")).toHaveTextContent("The answer is B");
  expect(screen.getByRole("status")).toHaveTextContent(
    "One product becoming more expensive",
  );
  expect(
    screen
      .getAllByRole("radio")
      .every((input) => input.hasAttribute("disabled")),
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Try the sample again" }));
  expect(screen.getByRole("button", { name: "Check answer" })).toBeDisabled();
});
it("gives correct-answer feedback and resets when changing the preview mode", () => {
  render(<PublicPracticePreview />);
  fireEvent.click(
    screen.getByRole("radio", {
      name: "A sustained rise in the general price level",
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Check answer" }));
  expect(screen.getByRole("status")).toHaveTextContent("That’s right");
  fireEvent.click(screen.getByRole("button", { name: "Exam mode" }));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Reveal sample review" }),
  ).toBeDisabled();
  expect(screen.getByText(/In a full timed paper/)).toBeInTheDocument();
  expect(screen.getByText("Illustrative sample")).toBeInTheDocument();
});
