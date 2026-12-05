import { BoardPapers, type BoardPapersProps } from '../components/papers/BoardPapers';

/* Laptop exam list for one board. The page itself lives in components/papers
   and is shared with the phone view. */
export function CommissionView(props: BoardPapersProps) {
  return <BoardPapers {...props} />;
}
