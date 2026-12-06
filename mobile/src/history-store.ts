import type { ScanResult } from './pipeline';

export type HistoryStatus = 'pending' | 'sold' | 'given' | 'recycled';

export const historyStatusLabels: Record<HistoryStatus, string> = {
  pending: 'Без одлука', sold: 'Продадено', given: 'Подарено', recycled: 'Рециклирано',
};

export type HistoryEntry = {
  id: string;
  createdAt: string; // ISO timestamp records when this estimate was made.
  photoUri: string;
  result: ScanResult;
  status?: HistoryStatus; // User-reported action; separate from the AI recommendation.
};

// Keep storage independent of React so reloads and disk failures can be tested.
export interface HistoryStorage {
  ids(): Promise<string[]>;
  read(id: string): Promise<HistoryEntry>;
  write(entry: HistoryEntry): Promise<HistoryEntry>;
  setStatus(id: string, status: HistoryStatus): Promise<void>;
  remove(id: string): Promise<void>;
}

export function createHistoryStore(storage: HistoryStorage) {
  return {
    async load() {
      const entries: HistoryEntry[] = [];
      let unavailable = 0;
      // One damaged record should produce a warning, not hide healthy records.
      for (const id of await storage.ids()) {
        try { entries.push(await storage.read(id)); }
        catch { unavailable += 1; }
      }
      // ISO timestamps sort chronologically; IDs break ties consistently.
      entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
      return { entries, unavailable };
    },
    async setStatus(id: string, status: HistoryStatus) {
      if (!Object.hasOwn(historyStatusLabels, status)) throw new Error('Invalid history status');
      await storage.setStatus(id, status);
    },
    async remove(id: string) {
      await storage.remove(id);
    },
    // Each scan has its own files: a failed write cannot overwrite older scans.
    async save(photoUri: string, result: ScanResult): Promise<HistoryEntry> {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      return storage.write({ id, createdAt: new Date().toISOString(), photoUri, result });
    },
  };
}
