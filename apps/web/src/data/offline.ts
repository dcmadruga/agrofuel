// Armazenamento local para o modo conectado: fila de abastecimentos feitos sem internet
// e a última cópia dos dados da empresa (para o app abrir e o formulário funcionar offline).
// Usa IndexedDB, que sobrevive a fechar o navegador e aguenta mais dados que o localStorage.

const DB = "agrofuel";
const VERSION = 1;

export interface QueuedRefueling {
  /** Também é a Idempotency-Key: reenviar o mesmo item nunca duplica no servidor. */
  id: string;
  companyId: string;
  userId: string;
  createdAt: string;
  payload: Record<string, unknown>;
  summary: { machine: string; liters: number; pump: string };
  status: "pendente" | "recusado";
  error?: string;
  fields?: Record<string, string>;
  attempts: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("IndexedDB indisponível")); return; }
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { keyPath: "id" });
      if (!db.objectStoreNames.contains("cache")) db.createObjectStore("cache");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => { resolve(r ? r.result : undefined); db.close(); };
    t.onerror = () => { reject(t.error); db.close(); };
  });
}

export const queueAll = async () => ((await tx<QueuedRefueling[]>("queue", "readonly", (s) => s.getAll())) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
export const queuePut = (item: QueuedRefueling) => tx("queue", "readwrite", (s) => { s.put(item); });
export const queueDelete = (id: string) => tx("queue", "readwrite", (s) => { s.delete(id); });
export const cacheGet = <T,>(key: string) => tx<T>("cache", "readonly", (s) => s.get(key));
export const cacheSet = (key: string, value: unknown) => tx("cache", "readwrite", (s) => { s.put(value, key); });
export const cacheDelete = (key: string) => tx("cache", "readwrite", (s) => { s.delete(key); });
