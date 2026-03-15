export type StoredAccessKeyPair = {
  id: string
  accountAddress: string
  accessKeyAddress: string
  createdAt: string
  keyPair: unknown
}

const DB_NAME = process.env.NEXT_PUBLIC_ACCESS_KEY_DB_NAME || 'payrun-access-keys'
const DB_VERSION = 1
const STORE_NAME = 'access_key_pairs'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        store.createIndex('by_account_created', ['accountAddress', 'createdAt'], { unique: false })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('failed to open IndexedDB'))
  })
}

function putRecord(db: IDBDatabase, record: StoredAccessKeyPair): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    store.put(record)

    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('failed to write IndexedDB'))
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'))
  })
}

function deleteRecord(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    store.delete(id)

    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('failed to delete IndexedDB record'))
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'))
  })
}

function getLatestRecordByAccount(db: IDBDatabase, accountAddress: string): Promise<StoredAccessKeyPair | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const index = store.index('by_account_created')
    const normalized = accountAddress.toLowerCase()
    const range = IDBKeyRange.bound([normalized, ''], [normalized, '\uffff'])
    const request = index.openCursor(range, 'prev')

    request.onsuccess = () => {
      const cursor = request.result
      resolve(cursor ? (cursor.value as StoredAccessKeyPair) : null)
    }
    request.onerror = () => reject(request.error ?? new Error('failed to read IndexedDB'))
  })
}

export async function saveAccessKeyPairToIndexedDb(
  accountAddress: string,
  accessKeyAddress: string,
  keyPair: unknown,
): Promise<StoredAccessKeyPair> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    throw new Error('IndexedDB is not available in current environment')
  }

  const normalizedAddress = accountAddress.toLowerCase()
  const id = `ak_${normalizedAddress}_${Date.now()}`
  const createdAt = new Date().toISOString()

  const record: StoredAccessKeyPair = {
    id,
    accountAddress: normalizedAddress,
    accessKeyAddress: accessKeyAddress.toLowerCase(),
    createdAt,
    keyPair,
  }

  const db = await openDb()
  try {
    await putRecord(db, record)
  } finally {
    db.close()
  }

  return record
}

export async function getLatestAccessKeyByAccountAddress(accountAddress: string): Promise<StoredAccessKeyPair | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return null
  }

  const db = await openDb()
  try {
    return await getLatestRecordByAccount(db, accountAddress)
  } finally {
    db.close()
  }
}

export async function deleteAccessKeyPairFromIndexedDb(id: string): Promise<void> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return
  }

  const db = await openDb()
  try {
    await deleteRecord(db, id)
  } finally {
    db.close()
  }
}
