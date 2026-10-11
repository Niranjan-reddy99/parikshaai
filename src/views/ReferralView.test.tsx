import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ReferralView } from './ReferralView';
afterEach(cleanup);
describe('referral availability', () => {
  it('discloses that tracking and rewards are previews rather than active offers', () => {
    render(<ReferralView userId="user" displayName="Aspirant" email={null}/>);
    expect(screen.getByRole('status')).toHaveTextContent('Referral rewards are not active yet.');
    expect(screen.getByRole('status')).toHaveTextContent('Sharing a link does not grant premium days or a discount.');
  });
});
