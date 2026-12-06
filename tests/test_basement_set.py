"""
the regression set. skips cleanly until the photos exist, so it never
blocks the build — but the moment you add photos it starts guarding you.
"""
import csv
import pathlib

import pytest

FIXTURES = pathlib.Path(__file__).resolve().parent / "fixtures" / "basement"
MANIFEST = FIXTURES / "manifest.csv"


def rows():
    with MANIFEST.open() as fh:
        return list(csv.DictReader(fh))


def test_manifest_is_readable():
    assert rows(), "manifest.csv is empty"


def test_manifest_covers_the_awkward_cases():
    """a set with no hard cases proves nothing."""
    outcomes = {r["expected_outcome"] for r in rows()}
    assert {"sell", "give", "recycle"} <= outcomes, "cover all three routes"
    assert "unknown" in outcomes, "include at least one photo it should refuse"


def test_at_least_one_item_must_skip_pricing():
    assert any(r["expected_category"] == "battery" for r in rows())


@pytest.mark.parametrize("row", rows(), ids=lambda r: r["file"])
def test_photo_exists(row):
    photo = FIXTURES / row["file"]
    if not photo.exists():
        pytest.skip(f"{row['file']} not photographed yet")
    assert photo.stat().st_size > 0


def test_benchmark_can_load_the_manifest():
    """Paid end-to-end evaluation lives in the explicit benchmark CLI, not pytest."""
    from tools.evaluate_pipeline import load_cases

    cases = load_cases(FIXTURES)
    assert len(cases) == len(rows())
