import json

import pytest

from tools import search_comparables as module
from tools.search_comparables import _cached, _matches, search_comparables


def test_right_make_and_model_matches():
    assert _matches("Delonghi Magnifica", "De’Longhi Magnifica S aparat za kafe")
    assert _matches("iPhone 13", "Apple iPhone 13 128 GB")


def test_wrong_object_or_make_does_not_match():
    assert not _matches("Delonghi aparat za kafe", "Bosch aparat za kafe")
    assert not _matches("Delonghi Magnifica", "Kozen trosed i fotelja")
    assert not _matches("iPhone 13", "iPhone 12 Pro")
    assert not _matches("Lenovo ThinkPad", "Lenovo IdeaPad 320 laptop")


def test_common_marketplace_brand_misspelling_matches():
    assert _matches("Whirlpool frizider", "Frizider Whirpool")


def test_no_match_returns_empty_list():
    assert search_comparables("a-model-that-cannot-exist-xyz", "electronics") == []


def test_empty_category_file_returns_empty(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "DATA", tmp_path)
    (tmp_path / "empty.json").write_text("[]", encoding="utf-8")
    assert _cached("anything", "empty", 180) == []


def test_category_that_does_not_exist_returns_empty(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "DATA", tmp_path)
    assert _cached("anything", "missing", 180) == []


def test_malformed_cache_fails_closed(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "DATA", tmp_path)
    (tmp_path / "bad.json").write_text("not json", encoding="utf-8")
    assert _cached("anything", "bad", 180) == []


def test_live_failure_falls_back_to_cached(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "DATA", tmp_path)
    (tmp_path / "electronics.json").write_text(json.dumps([{
        "title": "Apple iPhone 13 128GB", "price_den": 18000,
        "url": "https://example.mk/1", "posted_days_ago": 2,
        "condition": "used", "source": "test",
    }]), encoding="utf-8")
    monkeypatch.setenv("COMPARABLES_MODE", "live")
    monkeypatch.setattr(module, "_live", lambda *args: (_ for _ in ()).throw(OSError()))
    results = search_comparables("iPhone 13", "electronics")

    assert len(results) == 1
    assert results.used_cache_fallback is True


def test_cached_results_are_deduplicated(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "DATA", tmp_path)
    row = {"title": "Lenovo ThinkPad T14", "price_den": 24000,
           "url": "https://example.mk/1", "posted_days_ago": 2,
           "condition": "used", "source": "test"}
    (tmp_path / "computer.json").write_text(json.dumps([row, row]), encoding="utf-8")
    assert len(_cached("Lenovo ThinkPad T14", "computer", 180)) == 1


def test_canonical_appliance_search_includes_legacy_small_appliance_cache(
        tmp_path, monkeypatch):
    monkeypatch.setattr(module, "DATA", tmp_path)
    row = {
        "title": "Delonghi Magnifica aparat za kafe",
        "price_den": 6500,
        "url": "https://example.mk/coffee",
        "posted_days_ago": 2,
        "condition": "used",
        "source": "test",
    }
    (tmp_path / "small-appliance.json").write_text(
        json.dumps([row]), encoding="utf-8",
    )

    results = _cached("Delonghi Magnifica", "appliance", 180)

    assert len(results) == 1
    assert results[0].title == row["title"]
