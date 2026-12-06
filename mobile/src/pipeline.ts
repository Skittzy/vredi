import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { Image, TurboModuleRegistry, type TurboModule } from 'react-native';
import categories from '../../shared/categories.json';
import type { Language } from './language';
import type { SubjectSelection } from './subject-selection';
import { validValuation, type Valuation } from './valuation-summary';

interface SourceCodeModule extends TurboModule {
  getConstants(): { scriptURL?: string };
}

export type DetectedItem = {
  category: string;
  item_type: string | null;
  identity_confidence: 'high' | 'medium' | 'low';
  make: string | null;
  model: string | null;
  material: string | null;
  condition: string | null;
  resale_plausible: boolean;
  identity_candidates: Array<{
    make: string;
    model: string;
    visual_evidence: string;
  }>;
  unknowns: string[];
};

export type PipelineNotice = { error: string; message: string };
export type PipelineOutcome = 'sell' | 'give' | 'recycle' | 'unknown';

export type PipelineTraceEvent = {
  name: string;
  label: string;
  status: 'running' | 'complete' | 'failed' | 'skipped';
  summary: string;
  started_at: string;
  duration_ms: number | null;
  details: Record<string, unknown>;
  error: Record<string, unknown> | null;
};

export type PipelineTrace = {
  trace_id: string;
  operation: string;
  status: string;
  summary: string;
  started_at: string;
  updated_at: string;
  events: PipelineTraceEvent[];
};

export class PipelineRequestError extends Error {
  constructor(message: string, public code: string, public status: number, public traceId?: string) {
    super(message);
    this.name = 'PipelineRequestError';
  }
}

export type Comparable = {
  title: string;
  price_den: number;
  url: string;
  posted_days_ago: number;
  condition: string;
  source: string;
};

export type MarketplaceListing = Comparable & {
  used_for_price: boolean;
  review_status: 'accepted' | 'rejected' | 'uncertain' | 'unreviewed';
};

export type PriceVerdict = {
  valuation?: Valuation | null;
  kind: 'point' | 'range' | 'unknown';
  low_den: number | null;
  high_den: number | null;
  reason: string;
  comparables: Comparable[];
};

export type Destination = {
  id: string;
  name: string;
  kind: string;
  accepts: string[];
  verified: boolean;
  phone: string | null;
  address: string | null;
  url: string | null;
  pickup: boolean | null;
};

export type ImpactMetric = {
  id: string;
  status: 'estimated' | 'conditional_count' | 'not_estimated';
  value: number | null;
  unit: string;
  label_mk: string;
  label_en: string;
  explanation_mk: string;
  explanation_en: string;
  source_ids: string[];
  conditional_on_action: boolean;
  confidence?: 'low' | null;
  calculation?: string | null;
};

export type ImpactResource = {
  id: string;
  label_mk: string;
  label_en: string;
  status: 'kept_in_use' | 'sent_for_recovery' | 'identified_only';
  quantity: number | null;
  unit: string | null;
  quantity_status: 'estimated' | 'not_measured';
  basis: 'identified_material' | 'category_typical' | 'representative_product';
};

export type IdentitySuggestion = {
  label: string;
  value: string;
  visual_evidence: string;
  evidence_count: number;
  sources: string[];
};

export type ImpactReport = {
  version: string;
  status: 'estimated' | 'qualitative' | 'unavailable';
  confidence: 'low' | null;
  scenario: 'recommended_action' | 'circular_action';
  outcome: PipelineOutcome;
  realized: false;
  used_for_decision: false;
  headline: {
    metric_id: string;
    value: number;
    unit: string;
    label_mk: string;
    label_en: string;
  } | null;
  metrics: ImpactMetric[];
  resources: ImpactResource[];
  assumptions: Record<string, unknown>;
  caveats: { mk: string; en: string };
  sources: Array<{
    id: string;
    organization: string;
    title: string;
    url: string;
    value_used: string;
  }>;
  methodology_path: string;
};

export type ScanQuestion = {
  scan_id: string;
  question: string;
  question_number: number;
  max_questions: number;
  allows_photo: boolean;
  input_kind: 'text' | 'photo' | 'either';
  photo_target: 'model_label' | 'serial_plate' | 'damage' | 'buttons_ports' | 'material' | 'front' | 'back' | 'detail' | null;
  photos_used: number;
  max_photos: number;
  answer_kind: 'identity' | 'detail' | 'subject';
  subject_options?: string[];
  suggestions: IdentitySuggestion[];
  item: DetectedItem;
  notices: PipelineNotice[];
};

export type ScanResult = {
  item: DetectedItem;
  outcome: PipelineOutcome;
  price: PriceVerdict;
  destinations: Destination[];
  destination_options: {
    sell: Destination[];
    give: Destination[];
    recycle: Destination[];
  };
  marketplace_listings: MarketplaceListing[];
  listing: string | null;
  /** Null only for history entries saved by app versions before this feature. */
  impact: ImpactReport | null;
  impact_kg: number;
  notices: PipelineNotice[];
};

export type ScanResponse = ScanQuestion | ScanResult;

export const categoryLabels: Record<string, string> = Object.fromEntries(
  [...categories.categories, categories.unknown].map(category => [category.id, category.label_mk]),
);

function apiUrl(route: string): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
  if (configured) {
    const root = configured.endsWith('/api') ? configured : `${configured}/api`;
    return `${root}/${route}`;
  }
  if (__DEV__) {
    const scriptURL = TurboModuleRegistry.get<SourceCodeModule>('SourceCode')?.getConstants().scriptURL;
    if (scriptURL && /^https?:\/\//.test(scriptURL)) {
      return `${new URL(scriptURL).origin}/vredi-api/${route}`;
    }
  }
  throw new Error('Анализата не е поврзана. Стартувај ги Expo и Vredi API повторно.');
}

function traceId(): string {
  return `mobile_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function parseItem(value: unknown): DetectedItem | undefined {
  if (!isRecord(value) || typeof value.category !== 'string' || !Object.hasOwn(categoryLabels, value.category)) return undefined;
  if (!['make', 'model', 'material', 'condition'].every(key => isNullableString(value[key]))
    || (value.item_type !== undefined && !isNullableString(value.item_type))
    || (value.identity_confidence !== undefined && !['high', 'medium', 'low'].includes(String(value.identity_confidence)))
    || typeof value.resale_plausible !== 'boolean'
    || !Array.isArray(value.unknowns)
    || !value.unknowns.every(unknown => typeof unknown === 'string')) return undefined;
  return {
    category: value.category,
    item_type: typeof value.item_type === 'string' ? value.item_type : null,
    identity_confidence: ['high', 'medium', 'low'].includes(String(value.identity_confidence))
      ? value.identity_confidence as DetectedItem['identity_confidence']
      : 'low',
    make: value.make as string | null,
    model: value.model as string | null,
    material: value.material as string | null,
    condition: value.condition as string | null,
    resale_plausible: value.resale_plausible,
    identity_candidates: Array.isArray(value.identity_candidates)
      ? value.identity_candidates.filter(candidate => isRecord(candidate)
        && typeof candidate.make === 'string'
        && typeof candidate.model === 'string'
        && typeof candidate.visual_evidence === 'string') as DetectedItem['identity_candidates']
      : [],
    unknowns: value.unknowns as string[],
  };
}

function validNotices(value: unknown): value is PipelineNotice[] {
  return Array.isArray(value) && value.every(notice => isRecord(notice)
    && typeof notice.error === 'string' && typeof notice.message === 'string');
}

function validComparable(value: unknown): value is Comparable {
  return isRecord(value) && typeof value.title === 'string' && typeof value.price_den === 'number'
    && typeof value.url === 'string' && typeof value.posted_days_ago === 'number'
    && typeof value.condition === 'string' && typeof value.source === 'string';
}

function validMarketplaceListing(value: unknown): value is MarketplaceListing {
  if (!validComparable(value)) return false;
  const listing = value as Comparable & Record<string, unknown>;
  return typeof listing.used_for_price === 'boolean'
    && ['accepted', 'rejected', 'uncertain', 'unreviewed'].includes(String(listing.review_status));
}

function validPrice(value: unknown): value is PriceVerdict {
  return isRecord(value) && ['point', 'range', 'unknown'].includes(String(value.kind))
    && (value.low_den === null || typeof value.low_den === 'number')
    && (value.high_den === null || typeof value.high_den === 'number')
    && typeof value.reason === 'string' && Array.isArray(value.comparables)
    && value.comparables.every(validComparable) && validValuation(value.valuation);
}

function validDestination(value: unknown): value is Destination {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string'
    && typeof value.kind === 'string' && Array.isArray(value.accepts)
    && value.accepts.every(item => typeof item === 'string') && typeof value.verified === 'boolean'
    && isNullableString(value.phone) && isNullableString(value.address) && isNullableString(value.url)
    && (value.pickup === null || typeof value.pickup === 'boolean');
}

function validImpact(value: unknown): value is ImpactReport {
  return isRecord(value)
    && ['estimated', 'qualitative', 'unavailable'].includes(String(value.status))
    && ['recommended_action', 'circular_action'].includes(String(value.scenario))
    && value.realized === false && value.used_for_decision === false
    && Array.isArray(value.metrics) && Array.isArray(value.resources)
    && Array.isArray(value.sources) && isRecord(value.assumptions)
    && isRecord(value.caveats);
}

function validTraceEvent(value: unknown): value is PipelineTraceEvent {
  return isRecord(value) && typeof value.name === 'string' && typeof value.label === 'string'
    && ['running', 'complete', 'failed', 'skipped'].includes(String(value.status))
    && typeof value.summary === 'string' && typeof value.started_at === 'string'
    && (value.duration_ms === null || typeof value.duration_ms === 'number')
    && isRecord(value.details) && (value.error === null || isRecord(value.error));
}

function parseTrace(value: unknown): PipelineTrace | undefined {
  if (!isRecord(value) || typeof value.trace_id !== 'string' || typeof value.operation !== 'string'
    || typeof value.status !== 'string' || typeof value.summary !== 'string'
    || typeof value.started_at !== 'string' || typeof value.updated_at !== 'string'
    || !Array.isArray(value.events) || !value.events.every(validTraceEvent)) return undefined;
  return value as PipelineTrace;
}

// Reused by history so persisted results cannot bypass the API's shape checks.
export function parseResponse(value: unknown): ScanResponse {
  if (!isRecord(value) || !validNotices(value.notices)) {
    throw new Error('Серверот врати нецелосен одговор. Пробај повторно.');
  }
  const item = parseItem(value.item);
  if (!item) throw new Error('Серверот врати нецелосен одговор. Пробај повторно.');
  if (typeof value.question === 'string' && typeof value.scan_id === 'string') {
    const inputKind = ['text', 'photo', 'either'].includes(String(value.input_kind))
      ? value.input_kind as ScanQuestion['input_kind']
      : value.allows_photo === true ? 'either' : 'text';
    const suggestions = Array.isArray(value.suggestions)
      ? value.suggestions.filter(suggestion => isRecord(suggestion)
        && typeof suggestion.label === 'string'
        && typeof suggestion.value === 'string'
        && typeof suggestion.visual_evidence === 'string'
        && typeof suggestion.evidence_count === 'number'
        && Array.isArray(suggestion.sources)
        && suggestion.sources.every(source => typeof source === 'string')) as IdentitySuggestion[]
      : [];
    return {
      ...value,
      item,
      question_number: typeof value.question_number === 'number' ? value.question_number : 1,
      max_questions: typeof value.max_questions === 'number' ? value.max_questions : 1,
      allows_photo: inputKind !== 'text',
      input_kind: inputKind,
      photo_target: typeof value.photo_target === 'string'
        ? value.photo_target as ScanQuestion['photo_target'] : null,
      photos_used: typeof value.photos_used === 'number' ? value.photos_used : 1,
      max_photos: typeof value.max_photos === 'number' ? value.max_photos : 3,
      answer_kind: value.answer_kind === 'subject' ? 'subject' : value.answer_kind === 'identity' ? 'identity' : 'detail',
      subject_options: Array.isArray(value.subject_options)
        ? value.subject_options.filter(option => typeof option === 'string') : [],
      suggestions,
    } as ScanQuestion;
  }
  if (!['sell', 'give', 'recycle', 'unknown'].includes(String(value.outcome))
    || !validPrice(value.price) || !Array.isArray(value.destinations)
    || !value.destinations.every(validDestination) || !isNullableString(value.listing)) {
    throw new Error('Серверот врати нецелосен резултат. Пробај повторно.');
  }
  const primary = value.destinations as Destination[];
  const outcome = value.outcome as ScanResult['outcome'];
  const rawOptions = isRecord(value.destination_options) ? value.destination_options : {};
  const options = (['sell', 'give', 'recycle'] as const).reduce((result, option) => {
    const rows = rawOptions[option];
    result[option] = Array.isArray(rows) && rows.every(validDestination)
      ? rows
      : outcome === option ? primary : [];
    return result;
  }, { sell: [], give: [], recycle: [] } as ScanResult['destination_options']);
  const marketplaceListings = Array.isArray(value.marketplace_listings)
    && value.marketplace_listings.every(validMarketplaceListing)
    ? value.marketplace_listings
    : (value.price as PriceVerdict).comparables.map(listing => ({
      ...listing,
      used_for_price: true,
      review_status: 'accepted' as const,
    }));
  return {
    ...value,
    item,
    destination_options: options,
    marketplace_listings: marketplaceListings,
    impact: validImpact(value.impact) ? value.impact : null,
    impact_kg: typeof value.impact_kg === 'number' ? value.impact_kg : 0,
  } as ScanResult;
}

async function responseJson(response: Response, requestTraceId?: string): Promise<unknown> {
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new PipelineRequestError(
      isRecord(data) && typeof data.message === 'string'
        ? data.message
        : 'Анализата не успеа. Пробај повторно.',
      isRecord(data) && typeof data.error === 'string' ? data.error : 'request_failed',
      response.status,
      requestTraceId,
    );
  }
  return data;
}

async function pollTrace(
  requestTraceId: string,
  signal: AbortSignal,
  onTrace: (trace: PipelineTrace) => void,
  finished: () => boolean,
) {
  let missing = 0;
  do {
    if (signal.aborted) return;
    try {
      const response = await fetch(apiUrl(`debug/traces/${encodeURIComponent(requestTraceId)}`), {
        headers: { 'Cache-Control': 'no-store' }, signal,
      });
      if (response.status === 403) return;
      if (response.status === 404) {
        missing += 1;
        if (missing >= 8) return;
      } else if (response.ok) {
        missing = 0;
        const trace = parseTrace(await response.json().catch(() => null));
        if (trace) onTrace(trace);
      }
    } catch {
      if (signal.aborted) return;
    }
    if (!finished()) await new Promise(resolve => setTimeout(resolve, 450));
  } while (!finished());

  if (signal.aborted) return;
  try {
    const response = await fetch(apiUrl(`debug/traces/${encodeURIComponent(requestTraceId)}`), {
      headers: { 'Cache-Control': 'no-store' }, signal,
    });
    if (response.ok) {
      const trace = parseTrace(await response.json().catch(() => null));
      if (trace) onTrace(trace);
    }
  } catch {
    // Diagnostics must never turn a successful scan into an app error.
  }
}

async function tracedRequest<T>(
  requestTraceId: string,
  signal: AbortSignal,
  onTrace: ((trace: PipelineTrace) => void) | undefined,
  request: () => Promise<T>,
): Promise<T> {
  let finished = false;
  const requestPromise = request();
  const polling = onTrace
    ? pollTrace(requestTraceId, signal, onTrace, () => finished)
    : Promise.resolve();
  try {
    return await requestPromise;
  } finally {
    finished = true;
    // A diagnostics connection must never hold up the actual scan result.
    await Promise.race([
      polling,
      new Promise(resolve => setTimeout(resolve, 1200)),
    ]);
  }
}

export function isScanQuestion(response: ScanResponse): response is ScanQuestion {
  return 'question' in response;
}

export async function scanPhoto(
  uri: string,
  signal: AbortSignal,
  language: Language,
  onTrace?: (trace: PipelineTrace) => void,
  selection?: SubjectSelection,
): Promise<ScanResponse> {
  const upload = await preparePhoto(uri, signal, { maxEdge: 1600, compress: 0.9 });
  if (signal.aborted) throw new Error('cancelled');
  const form = new FormData();
  form.append('photo', upload);
  if (selection) form.append('selection', JSON.stringify(selection));
  const requestTraceId = traceId();
  return tracedRequest(requestTraceId, signal, onTrace, async () => {
    const response = await fetch(apiUrl('scan'), {
      method: 'POST',
      body: form,
      signal,
      headers: {
        'X-Vredi-Lang': language,
        ...(onTrace ? {
          'X-Vredi-Debug': '1',
          'X-Vredi-Trace-Id': requestTraceId,
        } : {}),
      },
    });
    return parseResponse(await responseJson(response, requestTraceId));
  });
}

export async function answerScan(
  scanId: string,
  answer: string,
  signal: AbortSignal,
  language: Language,
  onTrace?: (trace: PipelineTrace) => void,
): Promise<ScanResponse> {
  const requestTraceId = traceId();
  return tracedRequest(requestTraceId, signal, onTrace, async () => {
    const response = await fetch(apiUrl('answer'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Vredi-Lang': language,
        ...(onTrace ? {
          'X-Vredi-Debug': '1',
          'X-Vredi-Trace-Id': requestTraceId,
        } : {}),
      },
      body: JSON.stringify({ scan_id: scanId, answer }),
      signal,
    });
    return parseResponse(await responseJson(response, requestTraceId));
  });
}

export async function answerScanWithPhoto(
  scanId: string,
  uri: string,
  signal: AbortSignal,
  language: Language,
  onTrace?: (trace: PipelineTrace) => void,
): Promise<ScanResponse> {
  const form = new FormData();
  form.append('scan_id', scanId);
  form.append('photo', await preparePhoto(uri, signal, { maxEdge: 2400, compress: 0.95 }));
  const requestTraceId = traceId();
  return tracedRequest(requestTraceId, signal, onTrace, async () => {
    const response = await fetch(apiUrl('answer/photo'), {
      method: 'POST',
      body: form,
      signal,
      headers: {
        'X-Vredi-Lang': language,
        ...(onTrace ? {
          'X-Vredi-Debug': '1',
          'X-Vredi-Trace-Id': requestTraceId,
        } : {}),
      },
    });
    return parseResponse(await responseJson(response, requestTraceId));
  });
}

async function preparePhoto(
  uri: string,
  signal: AbortSignal,
  options: { maxEdge: number; compress: number },
): Promise<File> {
  const size = await new Promise<{ width: number; height: number }>((resolveSize, reject) =>
    Image.getSize(uri, (width, height) => resolveSize({ width, height }), reject));
  if (Math.max(size.width, size.height) <= options.maxEdge
    && /\.jpe?g(?:[?#]|$)/i.test(uri)) {
    if (signal.aborted) throw new Error('cancelled');
    return new File(uri);
  }
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(size.width, size.height) > options.maxEdge) {
    context.resize(size.width >= size.height
      ? { width: options.maxEdge }
      : { height: options.maxEdge });
  }
  const image = await context.renderAsync();
  const upload = await image.saveAsync({ format: SaveFormat.JPEG, compress: options.compress });
  if (signal.aborted) throw new Error('cancelled');
  return new File(upload.uri);
}
