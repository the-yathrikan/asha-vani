import type { StorageAdapter } from '../adapters/storage';
import { loadConfig } from '../config';
import { createDeps } from '../container';
import type { Repo } from '../repo/types';

/** Deletes audio older than the retention period (30 days) from storage, then marks the rows. */
export async function purgeAudio(repo: Repo, storage: StorageAdapter, retentionDays: number, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000).toISOString();
  let total = 0;
  for (;;) {
    const batch = await repo.listAudioOlderThan(cutoff, 500);
    if (batch.length === 0) return total;
    const paths = batch.map((a) => a.path);
    await storage.remove(paths);
    await repo.markAudioDeleted(paths, now.toISOString());
    total += paths.length;
  }
}

// Run as a nightly job (Cloud Scheduler → Cloud Run job, or cron): node dist/purgeAudio.js
if (process.argv[1]?.endsWith('purgeAudio.js')) {
  const config = loadConfig();
  const deps = await createDeps(config);
  const n = await purgeAudio(deps.repo, deps.storage, config.AUDIO_RETENTION_DAYS);
  console.log(JSON.stringify({ msg: 'audio_purged', count: n }));
}
