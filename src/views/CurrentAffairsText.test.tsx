import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CurrentAffairsText } from "./CurrentAffairsText";
afterEach(cleanup);
describe("Current affairs reading emphasis", () => {
  it("emphasises institutions, acronyms and numeric facts without changing the wording", () => {
    const text = "The Reserve Bank of India (RBI) set a 0.4% rate for transactions above ₹2,000.";
    const {container} = render(<CurrentAffairsText text={text}/>);
    expect(container.textContent).toBe(text);
    expect([...container.querySelectorAll('strong')].map(node => node.textContent)).toEqual(['Reserve Bank of India','RBI','0.4%','₹2,000']);
  });
  it("supports explicit bold text while keeping HTML and links inert", () => {
    const {container} = render(<CurrentAffairsText text={'**Key concept** <img src=x onerror=alert(1)> [link](javascript:alert(1))'}/>);
    expect(container.querySelector('strong')?.textContent).toBe('Key concept');
    expect(container.querySelector('img,a,script')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });
  it("limits automatic emphasis so an entire paragraph is not bold", () => {
    const {container} = render(<CurrentAffairsText text={'RBI NPCI UPI PFAS PFOA PFOS GDP'}/>);
    expect(container.querySelectorAll('strong')).toHaveLength(4);
    expect(container.textContent).toBe('RBI NPCI UPI PFAS PFOA PFOS GDP');
  });
});
