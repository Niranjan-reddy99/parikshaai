import '../styles/play/public-bar.css';

/** Top bar for pages a signed-out visitor can open (current affairs, study material):
 *  the logo goes home, the button opens sign-in. */
export function PublicPageBar({ onSignIn }: { onSignIn: () => void }) {
  const goHome = () => {
    window.history.pushState({}, '', '/');
    window.location.reload();
  };
  return (
    <header className="pub-bar">
      <button type="button" className="pub-brand" onClick={goHome} aria-label="ParikshaGPT home">
        <img src="/pwa-192x192.png" alt="" width="28" height="28" />
        <span>Pariksha<b>GPT</b></span>
      </button>
      <button type="button" className="pub-signin" onClick={onSignIn}>Sign in</button>
    </header>
  );
}
