"""shared types. kept in one place so agents and tools agree on shapes."""
from dataclasses import dataclass, field
from typing import Literal, Optional, get_args

Condition = Literal["new", "like-new", "used", "worn", "broken"]
CONDITIONS = get_args(Condition)

Outcome = Literal["sell", "give", "recycle", "unknown"]
VerdictKind = Literal["point", "range", "unknown"]
IdentityConfidence = Literal["high", "medium", "low"]


@dataclass(frozen=True)
class IdentityCandidate:
    """A plausible identity that still needs user confirmation."""

    make: str
    model: str
    visual_evidence: str
    # URLs are populated only by the hosted web-search tool. Visual-only
    # candidates keep this empty until marketplace evidence supports them.
    source_urls: tuple[str, ...] = ()


@dataclass(frozen=True)
class CandidateSuggestion:
    """An unconfirmed visual candidate supported by marketplace titles."""

    label: str
    value: str
    visual_evidence: str
    evidence_count: int
    sources: tuple[str, ...]


@dataclass
class Comparable:
    """one real listing we priced against."""
    title: str
    price_den: int
    url: str
    posted_days_ago: int
    condition: str = "used"
    source: str = "pazar3"


@dataclass
class Item:
    """what identify.py returns about the photo."""
    category: str
    # A concrete human-readable type, narrower than the routing category.
    # Example: "digital wristwatch" rather than merely "electronics".
    item_type: Optional[str] = None
    identity_confidence: IdentityConfidence = "low"
    make: Optional[str] = None
    model: Optional[str] = None
    material: Optional[str] = None
    condition: Optional[Condition] = None
    # false for batteries, cables, dead bulbs: skip pricing entirely
    resale_plausible: bool = True
    # The user may explicitly continue without knowing the exact identity.
    # This suppresses a repeated identity question but never unlocks pricing.
    identity_declined: bool = False
    # Unconfirmed visual candidates. They may be offered to the user only after
    # marketplace titles independently support them; they never bypass the
    # exact-identity gate by themselves.
    identity_candidates: list[IdentityCandidate] = field(default_factory=list)
    # what identify was unsure about, most decisive first
    unknowns: list[str] = field(default_factory=list)
    # Different physical objects, not competing model identities of one object.
    subject_options: list[str] = field(default_factory=list)


@dataclass
class PriceVerdict:
    """never a bare number. always says how confident it is and why."""
    kind: VerdictKind
    low_den: Optional[int]
    high_den: Optional[int]
    reason: str
    comparables: list[Comparable] = field(default_factory=list)
    valuation: Optional[dict] = None

    @property
    def has_number(self) -> bool:
        return self.kind != "unknown"


@dataclass
class Destination:
    id: str
    name: str
    kind: str
    accepts: list[str]
    verified: bool = False
    phone: Optional[str] = None
    address: Optional[str] = None
    url: Optional[str] = None
    pickup: Optional[bool] = None
