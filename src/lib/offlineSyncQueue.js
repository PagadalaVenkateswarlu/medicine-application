const DB_NAME = "medv-offline-clinical";
const STORE_NAME = "sync_queue";

let keyPromise;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function deriveKey(passphrase) {
  const encoder = new TextEncoder();
  const salt = encoder.encode("medv-offline-sync-v1");
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function configureOfflineEncryption(passphrase) {
  if (!passphrase || passphrase.length < 16) {
    throw new Error("Offline encryption passphrase must contain at least 16 characters.");
  }
  keyPromise = deriveKey(passphrase);
}

async function getKey() {
  if (!keyPromise) {
    throw new Error("Configure offline encryption before queueing clinical data.");
  }
  return keyPromise;
}

export async function enqueueOfflineClinicalAction(action, passphrase) {
  if (passphrase) configureOfflineEncryption(passphrase);
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(action));
  const cipherText = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const record = {
    id: action.id || crypto.randomUUID(),
    created_at: new Date().toISOString(),
    iv: Array.from(iv),
    encrypted_payload: Array.from(new Uint8Array(cipherText)),
  };
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(record);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
  return record.id;
}

export async function flushOfflineClinicalQueue(syncAction, passphrase) {
  if (passphrase) configureOfflineEncryption(passphrase);
  if (!navigator.onLine) return { synced: 0, remaining: await countOfflineActions() };
  const key = await getKey();
  const db = await openDatabase();
  const records = await new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  let synced = 0;
  const failed = [];
  for (const record of records) {
    try {
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: new Uint8Array(record.iv) },
        key,
        new Uint8Array(record.encrypted_payload),
      );
      const action = JSON.parse(new TextDecoder().decode(plain));
      await syncAction(action);
      await deleteRecord(db, record.id);
      synced += 1;
    } catch (error) {
      // Keep the record queued and continue with the next action so one
      // rejected action cannot block the rest of the queue. A later flush can
      // retry the same idempotent action.
      failed.push({ id: record.id, message: error instanceof Error ? error.message : String(error) });
    }
  }
  db.close();
  return { synced, failed, remaining: await countOfflineActions() };
}

async function deleteRecord(db, id) {
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function getOfflineQueueStatus() {
  const pending = typeof navigator !== "undefined" ? navigator.onLine : true;
  try {
    return { online: Boolean(pending), pending: await countOfflineActions() };
  } catch {
    return { online: Boolean(pending), pending: 0, unavailable: true };
  }
}

export async function countOfflineActions() {
  const db = await openDatabase();
  const count = await new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).count();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return count;
}
