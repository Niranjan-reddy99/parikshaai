import { useState } from "react";
import { ArrowUpRight, BookOpenCheck, Play } from "lucide-react";
const POSTERS = [
  "https://i.ytimg.com/vi/6ze4l16_3hA/maxresdefault.jpg",
  "https://i.ytimg.com/vi/6ze4l16_3hA/hqdefault.jpg",
  "/images/pariksha-walkthrough-preview.jpg",
];

export function WalkthroughVideo() {
  const [playing, setPlaying] = useState(false);
  const [poster, setPoster] = useState(0);
  const advancePoster = () =>
    setPoster((index) => Math.min(index + 1, POSTERS.length));
  return (
    <div className="lp2-demo-video-shell">
      <div className="lp2-demo-video-topbar" aria-hidden="true">
        <span className="lp2-demo-video-dots">
          <i />
          <i />
          <i />
        </span>
        <span>Inside ParikshaGPT</span>
        <span className="lp2-demo-video-status">Walkthrough</span>
      </div>
      <div className="lp2-demo-video-frame">
        {playing ? (
          <iframe
            src="https://www.youtube-nocookie.com/embed/6ze4l16_3hA?rel=0&autoplay=1"
            title="ParikshaGPT product walkthrough"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            className="lp-video-preview"
            onClick={() => setPlaying(true)}
            aria-label="Play ParikshaGPT product walkthrough"
          >
            {poster < POSTERS.length ? (
              <img
                className="lp-video-poster"
                src={POSTERS[poster]}
                alt={
                  poster < 2
                    ? "ParikshaGPT product walkthrough thumbnail"
                    : "Illustrative ParikshaGPT workspace preview"
                }
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={advancePoster}
                onLoad={(event) => {
                  if (poster < 2 && event.currentTarget.naturalWidth <= 120)
                    advancePoster();
                }}
              />
            ) : (
              <span className="lp-video-no-poster" aria-hidden="true">
                <BookOpenCheck size={40} />
              </span>
            )}
            <span className="lp-video-shade" aria-hidden="true" />
            <span className="lp-video-play" aria-hidden="true">
              <Play size={27} fill="currentColor" />
            </span>
            <span className="lp-video-caption">
              <strong>Watch ParikshaGPT in action</strong>
              <span>
                {poster >= 2
                  ? "Product preview · play the walkthrough"
                  : "Papers. Practice. A clearer next step."}
              </span>
            </span>
          </button>
        )}
      </div>
      <div className="lp-video-footer">
        <span>
          {playing ? "Product walkthrough" : "See how the workspace works"}
        </span>
        <a
          href="https://www.youtube.com/watch?v=6ze4l16_3hA"
          target="_blank"
          rel="noopener noreferrer"
        >
          Watch on YouTube <ArrowUpRight size={13} />
        </a>
      </div>
    </div>
  );
}
