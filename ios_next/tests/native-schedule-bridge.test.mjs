import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('the production WebKit loader survives a cold document, delayed bridge and navigation',
  { skip: process.platform !== 'darwin', timeout: 60000 }, async () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const directory = await mkdtemp(join(tmpdir(), 'cpu-schedule-bridge-'));
    const binary = join(directory, 'checks');
    try {
      execFileSync('xcrun', ['swiftc', '-swift-version', '5',
        'ios_next/CpuTime/CpuTime/NativeScheduleStore.swift',
        'ios_next/tests/NativeScheduleBridgeChecks.swift', '-o', binary],
      { cwd: root, timeout: 30000, stdio: 'pipe' });
      const result = execFileSync(binary, [], { timeout: 25000, encoding: 'utf8', stdio: 'pipe' });
      assert.match(result, /Native WebKit bridge checks passed/);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
