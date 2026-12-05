import { PaperPage, type PaperPageProps } from '../components/papers/PaperPage';

/* Phone page for one exam paper. Same page as the laptop view; the layout
   adapts by screen width. */
export function ExamDetailView(props: PaperPageProps) {
  return <PaperPage {...props} />;
}
