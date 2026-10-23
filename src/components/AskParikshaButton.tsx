import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Sparkles } from 'lucide-react';
import './ask-pariksha-button.css';

export function AskParikshaButton({ onClick }: { onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { threshold: 0.4 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <button ref={ref} type="button" className="home-ai-link" data-animate={visible}
      onClick={onClick} aria-label="Ask Pariksha">
      <span className="home-ai-icon" aria-hidden="true"><Sparkles size={20} /></span>
      <span>Ask Pariksha AI</span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

