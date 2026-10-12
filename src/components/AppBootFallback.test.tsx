import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppBootFallback } from "./AppBootFallback";

describe("continuous startup screen", () => {
  it("keeps the initial HTML and session-restoration screen visually identical", () => {
    const html = readFileSync("index.html", "utf8");
    const initial = new DOMParser().parseFromString(html, "text/html");
    const { container } = render(<AppBootFallback />);
    const before = initial.querySelector(".initial-loader-card")!;
    const after = container.querySelector(".initial-loader-card")!;
    expect(after.outerHTML.replace(/>\s+</g, "><")).toBe(
      before.outerHTML.replace(/>\s+</g, "><"),
    );
    expect(
      container.querySelector('[role="status"]')?.getAttribute("aria-busy"),
    ).toBe("true");
    // React replaces #root's children. Boot styles must survive that replacement.
    expect(initial.head.querySelector("#workspace-boot-styles")).not.toBeNull();
    expect(initial.querySelector("#root style")).toBeNull();
  });
});
