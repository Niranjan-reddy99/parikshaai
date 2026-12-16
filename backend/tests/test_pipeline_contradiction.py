"""The pipeline's answer-vs-explanation check must not confuse statement labels with options."""

import pipeline


def test_option_named_as_correct_is_a_contradiction():
    assert pipeline._explanation_contradicts_answer("Option B is correct because ...", "A")
    assert pipeline._explanation_contradicts_answer("So the correct answer is C.", "A")
    assert pipeline._explanation_contradicts_answer("B is the correct choice? No: D is correct.", "A")


def test_matching_option_is_not_a_contradiction():
    assert not pipeline._explanation_contradicts_answer("Option A is correct.", "A")


def test_statement_labels_are_not_options():
    text = (
        "Statement A is correct as it was the first legally binding treaty. "
        "Statement B is correct too. Statement C is incorrect."
    )
    assert not pipeline._explanation_contradicts_answer(text, "A")
    assert not pipeline._explanation_contradicts_answer("statement D is correct as per Article 51A.", "B")
    assert not pipeline._explanation_contradicts_answer("Conclusion C is correct because (1500 + 600) / 2 = 1050.", "B")
    assert not pipeline._explanation_contradicts_answer("Assertion A is correct but Reason B is right only in part.", "D")


def test_statement_label_does_not_hide_a_real_contradiction():
    text = "Statement A is correct. Therefore option C is correct."
    assert pipeline._explanation_contradicts_answer(text, "A")
