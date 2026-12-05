import { BoardPapers, type BoardPapersProps } from '../components/papers/BoardPapers';

/* Phone exam list for one board. Same page as the laptop view; the layout
   adapts by screen width. */
export function CommissionView(props: BoardPapersProps) {
  return <BoardPapers {...props} />;
}
