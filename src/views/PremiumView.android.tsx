import { PremiumPage, type PremiumPageProps } from './premium/PremiumPage';

/** Premium page. Phone and laptop share one layout (see premium/PremiumPage). */
export function PremiumView(props: PremiumPageProps) {
  return <PremiumPage {...props} />;
}
