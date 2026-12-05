import { PaperPage, type PaperPageProps } from '../components/papers/PaperPage';

/* Laptop page for one exam paper. The page itself lives in components/papers
   and is shared with the phone view. */
export function ExamDetailView(props: PaperPageProps) {
  return <PaperPage {...props} />;
}
