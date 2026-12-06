"""
nothing unverified ships. this test is the enforcement.

if it fails because someone set verified=true without phoning, that is the
test doing its job — go and phone them.
"""
import json
import pathlib

from agents import route
from verify.categories import CATEGORY_SET
from verify.confidence_gate import offerable
from verify.types import Destination, Item

PATH = pathlib.Path(__file__).resolve().parent.parent / "directory" / "destinations.json"
REQUIRED = {"id", "name", "kind", "accepts", "verified"}


def load():
    return json.loads(PATH.read_text())["destinations"]


def test_directory_parses():
    assert load(), "directory is empty"


def test_every_entry_has_the_required_fields():
    for d in load():
        missing = REQUIRED - set(d)
        assert not missing, f"{d.get('id')} is missing {missing}"


def test_ids_are_unique():
    ids = [d["id"] for d in load()]
    assert len(ids) == len(set(ids))


def test_every_acceptance_uses_the_canonical_category_list():
    for destination in load():
        unexpected = set(destination["accepts"]) - CATEGORY_SET
        assert not unexpected, f"{destination['id']} uses {unexpected}"


def test_a_verified_entry_has_a_way_to_reach_it():
    for d in load():
        if d["verified"]:
            assert d.get("phone") or d.get("url"), \
                f"{d['id']} is marked verified but has no phone or url"
            assert d.get("verified_on"), f"{d['id']} is verified but has no date"
            assert "FILL" not in str(d.get("phone", "")), \
                f"{d['id']} is marked verified but the phone is still a placeholder"


def test_every_current_directory_entry_records_completed_verification():
    for destination in load():
        assert destination["verified"] is True
        assert destination["verified_on"] == "2026-09-20"
        assert destination["called_by"] == "Vredi team"


def test_unverified_destinations_are_never_offered():
    unverified = Destination(id="x", name="X", kind="charity",
                             accepts=["clothing"], verified=False)
    assert offerable(unverified, "clothing") is False


def test_verified_destination_is_offered_for_what_it_accepts():
    d = Destination(id="x", name="X", kind="charity",
                    accepts=["clothing"], verified=True)
    assert offerable(d, "clothing") is True
    assert offerable(d, "appliance") is False


def test_public_alternatives_remain_visibly_unverified(tmp_path, monkeypatch):
    directory = tmp_path / "destinations.json"
    directory.write_text(json.dumps({"destinations": [{
        "id": "clothes",
        "name": "Clothes contact",
        "kind": "charity",
        "accepts": ["clothing"],
        "verified": False,
        "phone": "+38970000000",
        "address": "Skopje",
        "url": None,
        "pickup": None,
    }]}))
    monkeypatch.setattr(route, "DIRECTORY", directory)

    item = Item(category="clothing")
    assert route.destinations_for(item, "give") == []
    choices = route.destination_options_for(item)["give"]
    assert len(choices) == 1
    assert choices[0].verified is False


def test_sell_destinations_are_hidden_when_resale_is_not_plausible(
        tmp_path, monkeypatch):
    directory = tmp_path / "destinations.json"
    directory.write_text(json.dumps({"destinations": [{
        "id": "market",
        "name": "Marketplace",
        "kind": "marketplace",
        "accepts": ["houseware"],
        "verified": True,
        "phone": None,
        "address": None,
        "url": "https://example.com",
        "pickup": None,
    }]}))
    monkeypatch.setattr(route, "DIRECTORY", directory)

    choices = route.destination_options_for(Item(
        category="houseware", resale_plausible=False,
    ))

    assert choices["sell"] == []


def test_disposable_plastic_bottle_only_offers_recycling(tmp_path, monkeypatch):
    directory = tmp_path / "destinations.json"
    directory.write_text(json.dumps({"destinations": [
        {
            "id": "give",
            "name": "Giveaway",
            "kind": "giveaway",
            "accepts": ["houseware"],
            "verified": True,
            "phone": "+38970000000",
            "address": None,
            "url": None,
            "pickup": None,
        },
        {
            "id": "plastic",
            "name": "Plastic recycling",
            "kind": "recycler",
            "accepts": ["houseware"],
            "verified": True,
            "phone": "+38970000001",
            "address": None,
            "url": None,
            "pickup": None,
        },
    ]}))
    monkeypatch.setattr(route, "DIRECTORY", directory)

    choices = route.destination_options_for(Item(
        category="houseware",
        item_type="plastic water bottle",
        material="PET plastic",
        resale_plausible=False,
    ))

    assert choices["sell"] == []
    assert choices["give"] == []
    assert [destination.id for destination in choices["recycle"]] == ["plastic"]


def test_unverified_acceptance_informs_decisions_but_is_not_verified(
        tmp_path, monkeypatch):
    directory = tmp_path / "destinations.json"
    directory.write_text(json.dumps({"destinations": [{
        "id": "unverified-shoes",
        "name": "Unverified shoes contact",
        "kind": "charity",
        "accepts": ["shoes"],
        "verified": False,
        "phone": None,
        "address": None,
        "url": None,
        "pickup": None,
    }]}))
    monkeypatch.setattr(route, "DIRECTORY", directory)
    item = Item(category="shoes", condition="used")

    assert route.has_destination_candidate(item, "give") is True
    assert route.destinations_for(item, "give") == []
