
export interface StoredDocument {
  id: string
  filename: string
  blob: Blob
  originalText: string | null
  createdAt: string
  source: 'demo-pdf' | 'pdf'
}

const DB_NAME = 'cutting-diagnostics-documents'
const STORE_NAME = 'documents'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)

    request.onupgradeneeded = () => {
      const db = request.result

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, {
          keyPath: 'id',
        })
      }
    }

    request.onsuccess = () => {
      resolve(request.result)
    }

    request.onerror = () => {
      reject(request.error)
    }
  })
}

async function saveDocument(
  document: StoredDocument,
): Promise<void> {
  const db = await openDatabase()

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        'readwrite',
      )

      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)

      transaction
        .objectStore(STORE_NAME)
        .add(document)
    })
  } finally {
    db.close()
  }
}

async function getDocument(
  id: string,
): Promise<StoredDocument | null> {
  const db = await openDatabase()

  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        'readonly',
      )

      const request = transaction
        .objectStore(STORE_NAME)
        .get(id)

      request.onsuccess = () => {
        resolve(request.result ?? null)
      }

      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

async function removeDocument(
  id: string,
): Promise<void> {
  const db = await openDatabase()

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        'readwrite',
      )

      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)

      transaction
        .objectStore(STORE_NAME)
        .delete(id)
    })
  } finally {
    db.close()
  }
}

export const documentRepository = {
  save: saveDocument,
  get: getDocument,
  remove: removeDocument,
}
