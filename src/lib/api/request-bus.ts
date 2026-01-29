// request-bus.ts
// API 层的 inflight 请求合并（request coalescing）
// 语义：同一个 key 在请求未完成前只会执行一次，其余调用复用同一个 Promise

const inflight = new Map<string, Promise<unknown>>()

export function requestOnce<T>(
    key: string,
    factory: () => Promise<T>,
): Promise<T> {
    const existing = inflight.get(key)

    if (existing) {
        return existing as Promise<T>
    }

    const promise = factory()
        .finally(() => {
            inflight.delete(key)
        })

    inflight.set(key, promise)

    return promise
}