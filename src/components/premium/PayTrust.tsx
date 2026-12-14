import { BadgeCheck, Mail, RefreshCwOff, Wallet } from 'lucide-react';
import { PAYMENT_HELP_EMAIL } from '../../lib/pricing';
import '../../styles/play/free-day.css';

/* The three answers students looked for before paying (PostHog FAQ opens: "Is this a
   subscription?", "Are these real official papers?", "How can I pay?", "I paid but
   Premium is not on"). Shown right above every Pay button. Keep every line true. */
export function PayTrust({ native = false, compact = false }: { native?: boolean; compact?: boolean }) {
  return (
    <ul className={compact ? 'pt-list pt-compact' : 'pt-list'} aria-label="Before you pay">
      <li>
        <span className="pt-icon" aria-hidden="true"><RefreshCwOff size={13} /></span>
        <span><b>One-time payment.</b> It never renews on its own.</span>
      </li>
      <li>
        <span className="pt-icon" aria-hidden="true"><BadgeCheck size={13} /></span>
        <span><b>Real questions from official past papers.</b> Not made up by AI.</span>
      </li>
      <li>
        <span className="pt-icon" aria-hidden="true"><Wallet size={13} /></span>
        <span>
          <b>Pay by UPI, card or net banking</b>{native ? ' on parikshagpt.in' : ''}.
          {' '}Paid but Premium is not on? Mail{' '}
          <a href={`mailto:${PAYMENT_HELP_EMAIL}`}><Mail size={12} aria-hidden="true" />{PAYMENT_HELP_EMAIL}</a>
        </span>
      </li>
    </ul>
  );
}
