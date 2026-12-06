# The basement regression set

Real household photographs and a blank-image negative case, with the team's
expected categories and routes. Use this set to compare pipeline changes.

## How to add one

1. Photograph the object the way a real user would — bad light, on the floor, as found.
2. Save it here as `NN-short-name.jpg`.
3. Add a row to `manifest.csv` with the verdict **you** think is right, before you run
   the app on it.
4. Include the ones you expect it to get wrong. Those are the useful rows.

## Running it

The command below checks fixture bookkeeping, not live model accuracy:

```bash
pytest tests/test_basement_set.py
```

## Current state

21 photographs exist; the battery photo is still missing. Labels are team
expectations, not verified price references. Fixture bookkeeping tests do not measure real-model accuracy.

Use the [pipeline benchmark guide](../../../docs/pipeline-benchmark.md) for the
opt-in paid runner, saved HTML reports, and a repeatable before/after comparison.
