#!/usr/bin/env node
const fs = require('fs/promises');
const path = require('path');

async function main() {
  const storageRoot = path.resolve(
    process.env.ASSET_STORAGE_PATH ?? path.join(process.cwd(), 'storage')
  );

  const retentionArg = process.argv.slice(2).find((arg) => /^\d+$/.test(arg));
  const retentionDays = Number(
    retentionArg ?? process.env.STORAGE_RETENTION_DAYS ?? 7
  );

  if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
    console.error(
      'Invalid retention period. Provide positive number via STORAGE_RETENTION_DAYS or CLI argument.'
    );
    process.exit(1);
  }

  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const targets = [path.join(storageRoot, 'builds'), path.join(storageRoot, 'simulations')];

  let removedCount = 0;
  let skippedCount = 0;

  for (const target of targets) {
    await pruneDirectory(target, cutoffMs, {
      onRemoved: (dir) => {
        removedCount += 1;
        console.log(`Removed ${dir}`);
      },
      onSkipped: () => {
        skippedCount += 1;
      },
    }).catch((error) => {
      if (error?.code === 'ENOENT') {
        return;
      }
      console.error(`Failed to prune ${target}:`, error);
    });
  }

  console.log(
    `Cleanup completed. Removed ${removedCount} directories, skipped ${skippedCount}. Retention ${retentionDays} day(s).`
  );
}

async function pruneDirectory(baseDir, cutoffMs, hooks) {
  if (!baseDir) {
    return;
  }

  try {
    const entries = await fs.readdir(baseDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const entryPath = path.join(baseDir, entry.name);
      const stats = await fs.stat(entryPath);
      if (stats.mtimeMs < cutoffMs) {
        await fs.rm(entryPath, { recursive: true, force: true });
        hooks?.onRemoved?.(entryPath);
      } else {
        hooks?.onSkipped?.();
      }
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw error;
    }
  }
}

main().catch((error) => {
  console.error('cleanup-storage.js failed:', error);
  process.exit(1);
});
