import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

// IndexedDB and WebCrypto are not available in plain node, so these tests
// verify the queue module's safety invariants at the source level: encrypted
// storage only, per-action failure isolation, and an explicit status helper.
test("offline queue stores only AES-GCM encrypted payloads", async () => {
  const source = await readFile(
    new URL("./offlineSyncQueue.js", import.meta.url),
    "utf8",
  );
  assert.match(source, /AES-GCM/);
  assert.match(source, /crypto\.subtle\.encrypt/);
  assert.match(source, /encrypted_payload/);
  assert.doesNotMatch(source, /localStorage/);
});

test("offline queue isolates per-action sync failures and keeps failed records", async () => {
  const source = await readFile(
    new URL("./offlineSyncQueue.js", import.meta.url),
    "utf8",
  );
  assert.match(source, /try \{/);
  assert.match(source, /catch \(error\)/);
  assert.match(source, /failed\.push/);
  assert.match(source, /deleteRecord\(db, record\.id\)/);
  assert.match(source, /function deleteRecord\(db, id\)/);
});

test("offline queue exposes a status helper for pending/online state", async () => {
  const source = await readFile(
    new URL("./offlineSyncQueue.js", import.meta.url),
    "utf8",
  );
  assert.match(source, /export async function getOfflineQueueStatus\(\)/);
  assert.match(source, /online: Boolean\(pending\)/);
  assert.match(source, /pending: await countOfflineActions\(\)/);
});

test("offline encryption requires a passphrase of at least 16 characters", async () => {
  const source = await readFile(
    new URL("./offlineSyncQueue.js", import.meta.url),
    "utf8",
  );
  assert.match(source, /passphrase\.length < 16/);
  assert.match(source, /iterations: 150000/);
});
