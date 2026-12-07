import { BaseSequencer } from 'vitest/node';

// Test files share one database. Run them in a fixed order: the seed and RLS checks first,
// while the data is exactly as seeded, then pure unit tests, then API and AI tests (which change data).
const GROUP_ORDER = ['/tests/db/', '/tests/unit/', '/tests/api/', '/tests/ai/'];
const groupOf = (path) => {
  const i = GROUP_ORDER.findIndex((g) => path.replaceAll('\\', '/').includes(g));
  return i === -1 ? GROUP_ORDER.length : i;
};

export default class FixedOrderSequencer extends BaseSequencer {
  async sort(files) {
    const path = (f) => (Array.isArray(f) ? f[1] : (f.moduleId ?? f.filepath ?? String(f)));
    return [...files].sort(
      (a, b) => groupOf(path(a)) - groupOf(path(b)) || path(a).localeCompare(path(b)),
    );
  }

  async shard(files) {
    return files;
  }
}
