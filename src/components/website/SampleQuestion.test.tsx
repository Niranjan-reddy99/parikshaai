import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SampleQuestion } from "./SampleQuestion";
afterEach(cleanup);
it("explains an incorrect choice and identifies the right answer without starting a real attempt", async () => {
  const onStart = vi.fn();
  render(<SampleQuestion onStart={onStart} />);
  fireEvent.click(screen.getByRole("button", { name: /A Article 14/ }));
  await waitFor(() =>
    expect(screen.getByText("A useful distinction to remember.")).toBeVisible(),
  );
  expect(screen.getByRole("button", { name: /C Article 21/ })).toHaveAttribute(
    "data-correct",
    "true",
  );
  expect(screen.getByRole("button", { name: /A Article 14/ })).toBeDisabled();
  expect(onStart).not.toHaveBeenCalled();
});
it("can reset feedback and choose the correct answer", async () => {
  render(<SampleQuestion onStart={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: /A Article 14/ }));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(screen.getByRole("button", { name: /C Article 21/ })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: /C Article 21/ }));
  await waitFor(() =>
    expect(screen.getByText("Exactly. Now connect the idea.")).toBeVisible(),
  );
});
it("uses the existing sign-in action only when the learner requests an official paper", () => {
  const onStart = vi.fn();
  render(<SampleQuestion onStart={onStart} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Try an official paper" }),
  );
  expect(onStart).toHaveBeenCalledOnce();
});
