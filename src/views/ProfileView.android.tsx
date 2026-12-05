import { ProfilePage, type ProfilePageProps } from './profile/ProfilePage';

/** Profile page. Phone and laptop share one layout (see profile/ProfilePage). */
export function ProfileView(props: ProfilePageProps) {
  return <ProfilePage {...props} />;
}
