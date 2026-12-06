# Cached comparables

The demo reads this cache so pricing never depends on venue Wi-Fi. It contains
**171 public asking-price listings across five canonical categories**, captured on
2026-09-19. Each row keeps only the title, asking price, listing URL, visible age,
condition and source. No image, seller name, phone number or description is copied.

## How it was collected

`python -m tools.collect_comparables` made one serial request at a time to public
Pazar3 search-result pages, waited two seconds between requests, and identified
itself as `VrediHackathon/1.0`. The live search path also attempts Reklama5 when
its public search page permits collection. We reviewed Pazar3's published
[rules and terms](https://www.pazar3.mk/korisnicka-poddrska/pravila-i-uslovi-za-oglasuvanje)
before collecting. Search pages include promoted results, so the collector applies
the same make/model matcher as the app and drops unrelated entries. Duplicate URLs
are discarded.

The 30 Reklama5 rows were reviewed in a normal browser and entered manually
using the same limited fields. This avoids depending on, or attempting to bypass,
Reklama5's anti-bot challenge.

Prices displayed in EUR were converted at the collector's fixed, reviewable rate of
61.5 MKD/EUR. These are asking prices, not completed sale prices. The source can
change or remove an ad; the cache is evidence of the market snapshot, while each URL
lets a user check whether it is still live.

## Coverage

| Category | Listings | Search families |
|---|---:|---|
| appliance | 47 | washing machine, refrigerator, stove, coffee maker, vacuum, mixer |
| electronics | 39 | phones, televisions, wearables |
| computer | 30 | laptop, MacBook, ThinkPad, desktop |
| furniture | 30 | sofa, table, wardrobe, armchair |
| clothing | 25 | jacket, dress, shoes |
| **Total** | **171** | captured 2026-09-19 |

The 28 small-appliance rows remain in the legacy `small-appliance.json` file so
the reviewed snapshot is not rewritten. Searches for the canonical `appliance`
category read both appliance cache files and deduplicate the results.

## Row format

```json
{
  "title": "Delonghi Magnifica S",
  "price_den": 6500,
  "url": "https://www.pazar3.mk/...",
  "posted_days_ago": 12,
  "condition": "used",
  "source": "pazar3"
}
```

The pricing gate independently rejects rows older than 180 days, prices below 50
denars, duplicate URLs, duplicate title/price pairs and isolated statistical outliers.

eBay.de is not included in this cache. It is an optional official-API live
fallback, used only when Pazar3 and Reklama5 return fewer than the confidence
threshold. Its active listings are converted from EUR at the same reviewable
rate and remain labelled `ebay-de` in the result.
