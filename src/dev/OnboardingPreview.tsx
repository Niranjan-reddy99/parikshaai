import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OnboardingModal } from '../components/OnboardingModal';
import '../index.css';

function OnboardingPreview() {
  const [open, setOpen] = useState(true);
  const [dark, setDark] = useState(false);
  return <main style={{ padding: 32, fontFamily: 'var(--font-sans)', color: 'var(--text)', minHeight: '100dvh', background: 'var(--bg-alt)' }}>
    <h1>Onboarding preview</h1><p>Review the actual tour without signing in. Demo choices do not change your account.</p>
    <button type="button" onClick={() => setOpen(true)}>Replay tour</button>{' '}
    <button type="button" onClick={() => { document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark'); setDark(!dark); }}>{dark ? 'Light' : 'Dark'} theme</button>
    {open && <OnboardingModal userName="Aspirant" onComplete={() => setOpen(false)}/>}
  </main>;
}
// The regular production build excludes this entry. A dedicated preview
// build explicitly enables it and bundles only this tour, without authentication.
if (import.meta.env.DEV || import.meta.env.VITE_ONBOARDING_PREVIEW === true) createRoot(document.getElementById('root')!).render(<OnboardingPreview/>);
