import { ProgressPage, type ProgressPageProps } from './progress/ProgressPage';

/** My Progress. Phone and laptop share one page; see views/progress/ProgressPage. */
export function DashboardView(props: ProgressPageProps) {
  return <ProgressPage {...props} />;
}
