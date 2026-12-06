"""Turn internal uncertainty notes into questions without another model call.

The original note remains source_unknown so resolving the displayed question
still removes exactly the right uncertainty, not unrelated facts.
"""
import re


_MK_QUESTION = re.compile(
    r"^(?:дали|кој|која|кое|кои|каков|каква|какво|какви|како|колку|каде|зошто|можеш)\b",
    re.IGNORECASE,
)
_EN_QUESTION = re.compile(
    r"^(?:is|are|was|were|does|do|did|can|could|will|would|has|have|what|which|how|where|why|who)\b",
    re.IGNORECASE,
)
_CYRILLIC = re.compile(r"[\u0400-\u04ff]")


def as_question_in_language(note: str, language: str) -> str:
    """Return a safe English question even when recognition ignored its locale."""
    question = as_question(note)
    if language != "en" or not _CYRILLIC.search(question):
        return question

    folded = note.casefold()
    if "батери" in folded:
        return "Does the battery charge, hold a charge, and work properly?"
    if "екран" in folded:
        return "Does the screen work, and is it free of damage?"
    if any(term in folded for term in ("додатоц", "вклучени")):
        return "Are all essential parts and accessories included?"
    if "недостига" in folded:
        return "Are any essential parts missing?"
    if any(term in folded for term in (
        "оштет", "греб", "пук", "вдлаб", "скинат", "дамк", "рѓ", "влага",
    )):
        return "Is there any visible damage?"
    if "состојб" in folded:
        return "What condition is the item in?"
    if any(term in folded for term in (
        "материјал", "дрво", "иверица", "кожа", "ткаенина", "метал",
        "стакло", "пластик", "злат", "сребр",
    )):
        return "What material is the item made from?"
    if any(term in folded for term in (
        "работ", "функци", "исправ", "вклуч", "полни", "водоотпорн",
    )):
        return "Does the item work properly?"
    return "Can you clarify the important missing detail about this item?"


def as_question(note: str) -> str:
    """Keep real questions; convert statements in their original MK/EN language."""
    text = " ".join(note.strip().split())
    if not text:
        raise ValueError("question must not be empty")
    macedonian = bool(re.search(r"[А-Ша-шЃѓЌќЉљЊњЏџЅѕЈј]", text))
    starter = _MK_QUESTION if macedonian else _EN_QUESTION
    # An identity question can be followed by instructions for a label photo.
    if starter.match(text) and "?" in text:
        return text[0].upper() + text[1:]
    text = text.rstrip(".!?;: ")
    if starter.match(text):
        return text[0].upper() + text[1:] + "?"
    if macedonian:
        # "Не е познато дали сијалицата работи." -> a direct question.
        clause = re.search(r"\bдали\s+.+", text, re.IGNORECASE)
        if clause:
            return "Д" + clause.group()[1:] + "?"
        if text.casefold().startswith("состојбата "):
            return "Каква е " + text[0].lower() + text[1:] + "?"
        return f"Можеш ли да појасниш: „{text}“?"
    clause = re.search(r"\bwhether\s+.+", text, re.IGNORECASE)
    if clause:
        return "Can you confirm " + clause.group()[0].lower() + clause.group()[1:] + "?"
    if text.casefold().startswith("the condition of "):
        return "What is " + text[0].lower() + text[1:] + "?"
    return f'Can you clarify the following: "{text}"?'


def question_key(note: str) -> str:
    """Canonical key used to prevent visually identical follow-up questions."""
    return " ".join(as_question(note).casefold().split())
