import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WalkthroughVideo } from "./WalkthroughVideo";
afterEach(cleanup);
it("shows a thumbnail and creates the player only after an explicit play request", () => {
  const { container } = render(<WalkthroughVideo />);
  expect(screen.getByRole("img")).toHaveAttribute(
    "src",
    expect.stringContaining("maxresdefault.jpg"),
  );
  expect(container.querySelector("iframe")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", {
      name: "Play ParikshaGPT product walkthrough",
    }),
  );
  expect(container.querySelector("iframe")).toHaveAttribute(
    "src",
    "https://www.youtube-nocookie.com/embed/6ze4l16_3hA?rel=0&autoplay=1",
  );
  expect(
    screen.getByRole("link", { name: "Watch on YouTube" }),
  ).toHaveAttribute("href", "https://www.youtube.com/watch?v=6ze4l16_3hA");
});
it("falls back to a local product preview when external thumbnails cannot load", () => {
  render(<WalkthroughVideo />);
  fireEvent.error(screen.getByRole("img"));
  expect(screen.getByRole("img")).toHaveAttribute(
    "src",
    expect.stringContaining("hqdefault.jpg"),
  );
  fireEvent.error(screen.getByRole("img"));
  expect(screen.getByRole("img")).toHaveAttribute(
    "src",
    "/images/pariksha-walkthrough-preview.jpg",
  );
  expect(screen.getByRole("img")).toHaveAttribute(
    "alt",
    "Illustrative ParikshaGPT workspace preview",
  );
  expect(
    screen.getByText("Product preview · play the walkthrough"),
  ).toBeInTheDocument();
  fireEvent.error(screen.getByRole("img"));
  expect(
    screen.getByRole("button", {
      name: "Play ParikshaGPT product walkthrough",
    }),
  ).toBeVisible();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
it("rejects the tiny unavailable-thumbnail image rather than displaying it as a poster", () => {
  render(<WalkthroughVideo />);
  const image = screen.getByRole("img");
  Object.defineProperty(image, "naturalWidth", {
    value: 120,
    configurable: true,
  });
  fireEvent.load(image);
  expect(screen.getByRole("img")).toHaveAttribute(
    "src",
    expect.stringContaining("hqdefault.jpg"),
  );
});
