import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SprintApp } from './SprintApp';

const root = document.getElementById('sprint-root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <SprintApp />
    </StrictMode>,
  );
}
