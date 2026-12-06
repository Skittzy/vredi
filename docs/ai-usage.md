# How we used AI

Updated 22 September 2026. Vredi uses AI during development and at runtime.
We did not train a new model. Credentials are server-side and are not committed.

## Development assistance

Matej used Codex to help implement, test, debug and document recognition,
follow-up questions, diagnostics, comparable validation, hybrid valuation,
environmental impact and evaluation tooling. Codex also helped revise this
documentation and generate the pipeline illustration. Commit history records
changes; this does not assert exclusive human or AI authorship of every file.

Ljupka also used Codex assistance for the native Home/History UI, local photo
history, map/location presentation, impact cards, debugging and documentation.
This records assistance described in the development conversation, not exclusive
authorship or independently measured individual contributions.

The team supplied product goals, local context, photographs, fixture labels,
marketplace/destination data and manual-testing observations. Implementation
ideas and trade-offs were discussed with the assistant. Humans remain responsible
for reviewing changes, verifying data and deciding what to submit. We do not
claim every design choice was made without AI assistance.

## AI inside the app

- Vision extracts structured facts and uncertainty about the selected item.
- Follow-up interpretation updates relevant facts from text or detail photos.
- Identity research proposes candidates for user confirmation.
- Function calls request comparable search and deterministic market pricing.
- A bounded reviewer checks listing compatibility against the target.
- An independent production estimate and web research support hybrid pricing.
- Listing generation drafts text without publishing it.
- A separate optional blind guess is for debugging/evaluation only.

Code validates schemas and original evidence IDs, performs market arithmetic,
enforces question/photo budgets and recommendation rules, selects directory
destinations and calculates conditional impact. See [the current pipeline](pipeline.md).

## Problems encountered and safeguards added

1. **Incomplete watch identity.** A Casio brand alone was insufficient for useful
   exact-model pricing. The pipeline now requests model/label evidence and can
   decline pricing rather than invent an identity.
2. **Condition contract mismatch.** Valid `worn` and `like-new` outputs failed
   comparable validation in a saved evaluation. Contracts were aligned, with
   source-specific translations at external boundaries and tests for supported
   conditions, including missing values.
3. **Misleading comparables.** A case for a phone must not price the phone.
   Deterministic checks and bounded AI review retain accepted original evidence,
   with regression tests for both mismatches and legitimate matches.
4. **No local evidence did not mean no useful result.** Hybrid valuation adds
   labelled rough fallbacks while retaining identity gates and provenance.
   This increases possible coverage; it does not prove greater accuracy.

Mocked tests verify these contracts and safeguards. They are not evidence that
every real-model failure has been eliminated.

## What we do not claim

- Search-source URLs do not independently verify extracted prices.
- Estimates are not guaranteed sale prices or completed transactions.
- Fixture labels measure category/route agreement, not price accuracy.
- Diagnostics show observable stages, not private chain-of-thought.
- Environmental reports show potential scenarios, not measured savings.

We used AI to accelerate implementation and investigate failures while preserving
inspectable evidence, explicit uncertainty and reproducible tests for human review.
