import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

import pytest


@pytest.fixture(autouse=True)
def disable_optional_paid_experiments(monkeypatch):
    # A developer's .env must not make regular unit tests send extra API calls.
    monkeypatch.setenv("VREDI_DEBUG_GUESSED_PRICE", "false")
    # Legacy behavior tests remain a baseline; hybrid tests opt in with mocked IO.
    monkeypatch.setenv("VREDI_HYBRID_PRICING", "false")
    monkeypatch.setenv("VREDI_PRICE_WEB_SEARCH", "false")
