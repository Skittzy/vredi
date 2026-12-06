import { Directory, File, Paths } from 'expo-file-system';
import { createHistoryStore, historyStatusLabels, type HistoryStatus } from './history-store';
import { isScanQuestion, parseResponse } from './pipeline';

// App documents survive restarts; camera/cache URIs alone are not durable history.
const root = () => new Directory(Paths.document, 'scan-history');

export const historyStore = createHistoryStore({
  async ids() {
    const directory = root();
    if (!directory.exists) return [];
    return directory.list().filter(item => item instanceof Directory).map(item => item.name);
  },
  async read(id) {
    const directory = new Directory(root(), id);
    const data = JSON.parse(await new File(directory, 'result.json').text());
    if (data.version !== 1 || data.id !== id || typeof data.createdAt !== 'string'
      || !Number.isFinite(Date.parse(data.createdAt))) throw new Error('Invalid history entry');
    // Saved JSON uses the same validation boundary as a fresh API response.
    const result = parseResponse(data.result);
    if (isScanQuestion(result)) throw new Error('Incomplete history entry');
    // Rebuild paths from the current sandbox; iOS may change its absolute path.
    const photo = new File(directory, 'photo.jpg');
    if (!photo.exists) throw new Error('History photo missing');
    // Old scans have no status file. A damaged status must not hide the photo.
    let status: HistoryStatus = 'pending';
    try {
      const saved = JSON.parse(await new File(directory, 'status.json').text());
      if (typeof saved === 'string' && Object.hasOwn(historyStatusLabels, saved)) status = saved as HistoryStatus;
    } catch { /* Keep the original scan available with an unset action. */ }
    return { id, createdAt: data.createdAt, photoUri: photo.uri, result, status };
  },
  async setStatus(id, status) {
    const directory = new Directory(root(), id);
    if (!new File(directory, 'result.json').exists) throw new Error('History entry missing');
    // Status is separate metadata: changing it never rewrites the result or photo.
    new File(directory, 'status.json').write(JSON.stringify(status));
  },
  async remove(id) {
    const directory = new Directory(root(), id);
    // Delete only this app-owned scan, including its copied photo and metadata.
    if (directory.exists) directory.delete();
  },
  async write(entry) {
    root().create({ intermediates: true, idempotent: true });
    const directory = new Directory(root(), entry.id);
    directory.create();
    try {
      const photo = new File(directory, 'photo.jpg');
      // Keep the source intact and finish the copy before publishing its result.
      await new File(entry.photoUri).copy(photo);
      const pending = new File(directory, 'pending.json');
      pending.write(JSON.stringify({ version: 1, id: entry.id, createdAt: entry.createdAt, result: entry.result }));
      // Publish metadata only after both files have been written successfully.
      await pending.move(new File(directory, 'result.json'));
      return { ...entry, photoUri: photo.uri };
    } catch (error) {
      try { directory.delete(); } catch { /* Preserve the original save failure. */ }
      throw error;
    }
  },
});
