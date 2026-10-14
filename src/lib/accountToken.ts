/** A queued write may use a token only for the account that created it. */
export function accountApiToken(
  session: { user: { id: string }; access_token: string } | null,
  expectedUid?: string,
): string | null {
  if (!session || (expectedUid && session.user.id !== expectedUid)) return null;
  return session.access_token;
}
