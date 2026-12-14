/* A screen that opens its own full-screen layer (for example the Current Affairs
   swipe reader) registers a closer here, so the phone's back button closes that
   layer first instead of leaving the page. The newest layer closes first. */

type Closer = () => void;

const closers: Closer[] = [];

/** Registers a closer; call the returned function when the layer closes. */
export function onBack(close: Closer): () => void {
  closers.push(close);
  return () => {
    const at = closers.lastIndexOf(close);
    if (at >= 0) closers.splice(at, 1);
  };
}

/** Runs the newest closer. True when one ran (the back press is handled). */
export function runBack(): boolean {
  const close = closers[closers.length - 1];
  if (!close) return false;
  close();
  return true;
}
