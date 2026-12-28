/** A single transaction keeps the file catalog and its separately loaded bytes in sync. */
export function assetStore(database: string, catalog: string, files: string) {
  function openLibrary() {
    return new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(catalog, { keyPath: 'id' });
        request.result.createObjectStore(files);
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }
  return async function transaction<T>(
    mode: IDBTransactionMode,
    run: (tx: IDBTransaction) => IDBRequest<T>,
  ) {
    const db = await openLibrary();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction([catalog, files], mode);
        tx.onabort = () => reject(tx.error ?? new Error('本机存储不可用'));
        try {
          const req = run(tx);
          tx.oncomplete = () => resolve(req.result);
        } catch (error) {
          tx.abort();
          reject(error);
        }
      });
    } finally {
      db.close();
    }
  };
}

export function readEmbeddedGlb(bytes: ArrayBuffer, invalid: Error) {
  const view = new DataView(bytes);
  if (
    bytes.byteLength < 20 ||
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== bytes.byteLength ||
    view.getUint32(16, true) !== 0x4e4f534a
  )
    throw invalid;
  const length = view.getUint32(12, true);
  if (length > bytes.byteLength - 20) throw invalid;
  let json;
  try {
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length)));
  } catch {
    throw invalid;
  }

  for (const resources of [json.images, json.buffers]) {
    if (resources == null) continue;
    if (!Array.isArray(resources)) throw invalid;
    if (resources.some((item) => item?.uri != null && !/^data:/i.test(item.uri))) {
      throw new Error('文件引用了外部资源，请将数据嵌入文件后再导入');
    }
  }

  return json;
}

export async function assetKey(bytes: ArrayBuffer) {
  // Web Crypto is unavailable on a phone opening the development server over LAN HTTP.
  if (!globalThis.crypto?.subtle) {
    const { v5 } = await import('uuid');
    return v5(new Uint8Array(bytes), v5.URL);
  }
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
}
