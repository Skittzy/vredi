"""Regression examples from Matej's 2026-09-21 phone tests."""
import pytest

from agents import decide
from localization import use_language
from verify.questions import as_question, question_key
from verify.types import Item, PriceVerdict


@pytest.mark.parametrize("note,expected", [
    ("Не е познато дали сијалицата работи.", "Дали сијалицата работи?"),
    ("Дали уредот работи и правилно ги вари јајцата.", "Дали уредот работи и правилно ги вари јајцата?"),
    ("Дали таблетот се вклучува, полни и работи исправно", "Дали таблетот се вклучува, полни и работи исправно?"),
    ("Состојбата на внатрешните прегради за картички, преградата за банкноти и рабовите.",
     "Каква е состојбата на внатрешните прегради за картички, преградата за банкноти и рабовите?"),
    ("Не се гледа дали има оштетување.", "Дали има оштетување?"),
    ("whether the watch works", "Can you confirm whether the watch works?"),
    ("It is unknown whether the motor works.", "Can you confirm whether the motor works?"),
    ("Does the motor work.", "Does the motor work?"),
    ("the condition of the lining", "What is the condition of the lining?"),
    ("hidden damage", 'Can you clarify the following: "hidden damage"?'),
    ("Невидливи оштетувања.", "Можеш ли да појасниш: „Невидливи оштетувања“?"),
    ("Кој е моделот? Фотографирај ја ознаката.", "Кој е моделот? Фотографирај ја ознаката."),
    ("Which item do you want us to check?", "Which item do you want us to check?"),
])
def test_notes_become_real_questions(note, expected):
    assert as_question(note) == expected
    assert as_question(expected) == expected
    assert decide.QuestionSpec(text=note).text == expected


def test_empty_question_is_rejected():
    with pytest.raises(ValueError):
        as_question("  ")


@pytest.mark.parametrize(("note", "expected"), [
    ("Дали телефонот работи исправно?", "Does the item work properly?"),
    ("Не се гледа дали екранот е оштетен.", "Does the screen work, and is it free of damage?"),
    ("Материјалот не е видлив.", "What material is the item made from?"),
])
def test_english_request_never_emits_a_macedonian_detail_question(note, expected):
    with use_language("en"):
        question = decide.QuestionSpec(text=note)
    assert question.text == expected


def test_equivalent_uncertainty_notes_share_one_question_key():
    assert question_key("whether the watch works") == question_key(
        "It is unknown whether the watch works."
    )


def test_next_question_skips_the_question_that_was_just_answered():
    first = "whether the watch works"
    duplicate = "It is unknown whether the watch works."
    next_fact = "whether the screen is cracked"
    item = Item(
        category="electronics",
        item_type="watch",
        identity_declined=True,
        unknowns=[first, duplicate, next_fact],
    )

    question = decide.next_question(
        item,
        PriceVerdict("unknown", None, None, "test"),
        questions_asked=1,
        excluded_questions=(as_question(first),),
    )

    assert question is not None
    assert question.source_unknown == next_fact
    assert question.text != as_question(first)


def test_damage_question_accepts_yes_no_or_a_detail_photo():
    assert decide.answer_input_for("whether the casing is damaged") == (
        "either", "damage",
    )


def test_rendering_preserves_original_fact_and_resolution(monkeypatch):
    note = "Не е познато дали сијалицата работи."
    unrelated = "Не се гледа етикетата."
    item = Item(category="electronics", item_type="LED light bulb",
                identity_declined=True, condition="used", unknowns=[note, unrelated])
    question = decide.next_question(item, PriceVerdict("unknown", None, None, "test"), questions_asked=1)
    assert question.text == "Дали сијалицата работи?"
    assert question.source_unknown == note
    assert question.input_kind == "text"
    monkeypatch.setattr(decide.llm, "ask", lambda *args, **kwargs: {
        "updates": [{"field": "condition", "value": "broken"}],
    })
    resolved = decide.apply_answer(item, question.text, "Не", source_unknown=question.source_unknown)
    assert resolved.condition == "broken"
    assert resolved.unknowns == [unrelated]
    assert item.unknowns == [note, unrelated]
