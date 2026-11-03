/* Deterministic narration-led editorial motion. No provider calls during render. */
window.__timelines = window.__timelines || {};
const timeline = gsap.timeline({ paused: true });
const timing = window.LESSON_TIMING;
function enter(selector, vars, position) {
  const elements = document.querySelectorAll(selector);
  if (elements.length) timeline.from(elements, vars, position);
}
timing.scenes.forEach((scene, index) => {
  const id = "#scene-" + scene.id;
  const t = scene.start;
  enter(
    id + " .brand",
    { y: -12, opacity: 0, duration: 0.45, ease: "power3.out" },
    t + 0.1,
  );
  enter(
    id + " .eyebrow",
    { x: -24, opacity: 0, duration: 0.45, ease: "expo.out" },
    t + 0.16,
  );
  enter(
    id + " h1",
    {
      y: 25,
      opacity: index === 0 ? 0.9 : 0,
      duration: 0.55,
      ease: "power3.out",
    },
    t + 0.22,
  );
  enter(
    id + " .visual-stage",
    { y: 25, opacity: 0, duration: 0.6, ease: "sine.out" },
    t + 0.4,
  );
  enter(
    id + " .preview-caption, " + id + " footer",
    { opacity: 0, duration: 0.5, ease: "sine.out" },
    t + 0.6,
  );
  if (index > 0) {
    const previous = "#scene-" + timing.scenes[index - 1].id;
    // The container swap itself is the crossfade, with no pre-transition content exit.
    timeline.to(
      previous,
      { opacity: 0, duration: 0.45, ease: "power2.inOut" },
      t,
    );
    timeline.to(id, { opacity: 1, duration: 0.45, ease: "power2.inOut" }, t);
  }
  enter(
    id + " .receipt-row",
    { x: 18, opacity: 0, duration: 0.45, stagger: 0.18, ease: "power2.out" },
    t + 0.9,
  );
  enter(
    id + " .draw-line",
    { strokeDashoffset: 1, duration: 1.5, ease: "power2.inOut" },
    t + 1,
  );
  enter(
    id + " .point",
    { scale: 0, duration: 0.4, stagger: 0.35, ease: "back.out(1.1)" },
    t + 1.05,
  );
  enter(
    id + " .value-label",
    { y: 12, opacity: 0, duration: 0.4, stagger: 0.35, ease: "power3.out" },
    t + 1.25,
  );
  enter(
    id + " .chart-bar",
    { scaleY: 0, duration: 0.8, stagger: 0.3, ease: "power3.out" },
    t + 1.05,
  );
  if (document.querySelector(id + " .marker"))
    timeline.to(
      id + " .marker",
      { scaleX: 1, duration: 0.6, stagger: 0.45, ease: "power2.out" },
      t + 1.1,
    );
  enter(
    id + " .option",
    { x: 25, opacity: 0, duration: 0.4, stagger: 0.2, ease: "power2.out" },
    t + 0.9,
  );
  if (document.querySelector(id + " .option.correct"))
    timeline.to(
      id + " .option.correct",
      { backgroundColor: "#e2f2ed", borderColor: "#0f766e", duration: 0.4 },
      t + scene.duration * 0.58,
    );
  if (["receipt", "chart", "equation"].includes(scene.kind))
    timeline.to(
      id + " .visual-stage",
      { scale: 1.025, duration: 1.1, ease: "sine.inOut" },
      t + scene.duration * 0.52,
    );
  enter(
    id + " .marker-rule",
    { scaleX: 0, duration: 0.7, ease: "power2.out" },
    t + 1.1,
  );
});
timing.captions.forEach((caption) => {
  const id = "#caption-" + caption.id;
  timeline.to(id, { opacity: 1, duration: 0.08, ease: "none" }, caption.start);
  timeline.to(
    id,
    { opacity: 0, duration: 0.08, ease: "none" },
    Math.max(caption.start, caption.end - 0.08),
  );
  timeline.set(id, { opacity: 0 }, caption.end);
});
window.__timelines.main = timeline;
