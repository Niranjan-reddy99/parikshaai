import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ModePreview } from "./ModePreview";

const preferences = vi.hoisted(() => ({ reduced: false }));
vi.mock("motion/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("motion/react")>()),
  useReducedMotion: () => preferences.reduced,
}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  preferences.reduced = false;
});

it("starts only on request and stops the practice sequence after its explanation", () => {
  vi.useFakeTimers();
  render(<ModePreview mode="practice" />);
  expect(vi.getTimerCount()).toBe(0);
  fireEvent.click(
    screen.getByRole("button", { name: "Play practice preview" }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("Read a question");
  act(() => vi.advanceTimersByTime(1200));
  expect(screen.getByRole("status")).toHaveTextContent("Choose your answer");
  act(() => vi.advanceTimersByTime(1200));
  expect(screen.getByRole("status")).toHaveTextContent("Understand the why");
  expect(
    screen.getByRole("button", { name: "Replay practice preview" }),
  ).toBeVisible();
  expect(vi.getTimerCount()).toBe(0);
});

it("shows the exam review flag and can stop and restart the demonstration", () => {
  vi.useFakeTimers();
  const { container } = render(<ModePreview mode="exam" />);
  fireEvent.click(screen.getByRole("button", { name: "Play exam preview" }));
  act(() => vi.advanceTimersByTime(1200));
  expect(screen.getByRole("status")).toHaveTextContent("Flag for review");
  expect(container.querySelector(".is-flagged")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Stop exam preview" }));
  expect(vi.getTimerCount()).toBe(0);
  expect(container.querySelector(".is-flagged")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Play exam preview" }));
  expect(screen.getByRole("status")).toHaveTextContent("Start the timer");
});

it("cleans up its timer when navigating away", () => {
  vi.useFakeTimers();
  const { unmount } = render(<ModePreview mode="exam" />);
  fireEvent.click(screen.getByRole("button", { name: "Play exam preview" }));
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it("shows the completed preview without timed motion when reduced motion is requested", () => {
  vi.useFakeTimers();
  preferences.reduced = true;
  render(<ModePreview mode="practice" />);
  fireEvent.click(
    screen.getByRole("button", { name: "Play practice preview" }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("Understand the why");
  expect(vi.getTimerCount()).toBe(0);
});
