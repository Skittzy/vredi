/** Public valuation metadata. Old history entries need not contain it. */
export type Valuation = {
  basis: 'local_market' | 'foreign_market' | 'web_estimate' | 'ai_only' | 'unavailable';
  confidence: 'low' | 'medium';
  suggested_den: number | null;
  disagreement: boolean;
  references: Array<{ url: string; product: string; country: string; sale_type: string; used_for_estimate: boolean }>;
};

export function validValuation(value: unknown): value is Valuation | null | undefined {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return ['local_market', 'foreign_market', 'web_estimate', 'ai_only', 'unavailable'].includes(String(row.basis))
    && ['low', 'medium'].includes(String(row.confidence))
    && (row.suggested_den === null || (typeof row.suggested_den === 'number' && Number.isFinite(row.suggested_den) && row.suggested_den >= 0))
    && typeof row.disagreement === 'boolean' && Array.isArray(row.references)
    && row.references.length <= 6 && row.references.every(ref => ref && typeof ref === 'object'
      && typeof ref.url === 'string' && /^https?:\/\/[^/\s]+/.test(ref.url)
      && typeof ref.product === 'string' && typeof ref.country === 'string'
      && typeof ref.sale_type === 'string' && typeof ref.used_for_estimate === 'boolean');
}

export function valuationLabel(value: Valuation, lang: 'mk' | 'en'): string {
  const labels = {
    local_market: ['Процена од локални огласи', 'Local-listing estimate'],
    foreign_market: ['Процена од странски огласи', 'Foreign-listing estimate'],
    web_estimate: ['Груба AI процена со веб-извори', 'Rough AI estimate with web references'],
    ai_only: ['Груба AI процена без пазарна потврда', 'Rough AI estimate without market support'],
    unavailable: ['Нема доволно информации за цена', 'Insufficient information for a price'],
  };
  return labels[value.basis][lang === 'mk' ? 0 : 1];
}
