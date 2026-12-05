import { QuestionBank, type QuestionBankProps } from './browse/QuestionBank';

/* Question Bank. Phone and laptop share one component in the "Play" design. */
export function BrowseView(props: QuestionBankProps) {
  return <QuestionBank {...props} />;
}
