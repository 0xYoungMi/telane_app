import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse, AxiosError } from 'axios'
import { getAccessToken } from '@/components/auth/auth-session'

// Error classes for different HTTP status codes
export class BadRequestError extends Error {
    constructor(
        public status: number,
        message: string,
        public body: unknown = undefined
    ) {
        super(message)
        this.name = 'BadRequestError'
    }
}

export class UnauthorizedError extends Error {
    constructor(
        public status: number,
        message: string,
        public body: unknown = undefined
    ) {
        super(message)
        this.name = 'UnauthorizedError'
    }
}

export class ForbiddenError extends Error {
    constructor(
        public status: number,
        message: string,
        public body: unknown = undefined
    ) {
        super(message)
        this.name = 'ForbiddenError'
    }
}

export class ConflictError extends Error {
    constructor(
        public status: number,
        message: string,
        public body: unknown = undefined
    ) {
        super(message)
        this.name = 'ConflictError'
    }
}

export class ServerError extends Error {
    constructor(
        public status: number,
        message: string,
        public body: unknown = undefined
    ) {
        super(message)
        this.name = 'ServerError'
    }
}

export class NetworkError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'NetworkError'
    }
}

export class GenericHttpError extends Error {
    constructor(
        public status: number,
        message: string,
        public body: unknown = undefined
    ) {
        super(message)
        this.name = 'GenericHttpError'
    }
}

// Create axios instance
const baseURL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:9000'

const axiosInstance: AxiosInstance = axios.create({
    baseURL,
    // Future extensibility
    timeout: 30000, // 30 seconds default
})

// Request interceptor for Authorization
axiosInstance.interceptors.request.use(
    (config) => {
        const accessToken = getAccessToken()
        if (accessToken) {
            config.headers.Authorization = `Bearer ${accessToken}`
        }
        // If no session, let the request proceed without Authorization
        return config
    },
    // Request configuration error
    () => {
        // This will be handled by the response interceptor
        return Promise.reject(new Error('Request configuration error'))
    }
)

// Response interceptor for error handling
axiosInstance.interceptors.response.use(
    (response: AxiosResponse) => {
        const config = response.config as RawResponseRequestOptions
        if (config.rawResponse === true) {
            return response
        }
        // Return response.data directly for successful responses
        return response.data
    },
    async (error: AxiosError) => {
        // Handle network errors (no response)
        if (!error.response) {
            throw new NetworkError(error.message || 'Network error occurred')
        }

        const { status, data } = error.response
        // Extract error message from response body if available
        const message = typeof data === 'object' && data !== null && 'message' in data && typeof data.message === 'string'
            ? data.message
            : `HTTP ${status} error`

        // Throw appropriate error based on status code
        switch (status) {
            case 400:
                throw new BadRequestError(status, message, data)
            case 401:
                throw new UnauthorizedError(status, message, data)
            case 403:
                throw new ForbiddenError(status, message, data)
            case 409:
                throw new ConflictError(status, message, data)
            case 500:
            case 502:
            case 503:
            case 504:
                throw new ServerError(status, message, data)
            default:
                // For other status codes, throw error with status
                throw new GenericHttpError(status, message, data)
        }
    }
)

// Unified request method with extensibility options
export interface RequestOptions extends Omit<AxiosRequestConfig, 'headers'> {
    // Future extensibility options
    signal?: AbortSignal
    timeout?: number
    headers?: Record<string, string>
}

interface RawResponseRequestOptions extends RequestOptions {
    rawResponse?: boolean
}

// Helper to merge headers with Authorization protection
const mergeHeaders = (customHeaders?: Record<string, string>): Record<string, string> => {
    const defaultHeaders = {
        'Content-Type': 'application/json',
    }

    if (!customHeaders) {
        return defaultHeaders
    }

    // Prevent overriding Authorization header (case-insensitive)
    const filteredHeaders: Record<string, string> = {}
    for (const [key, value] of Object.entries(customHeaders)) {
        if (key.toLowerCase() !== 'authorization') {
            filteredHeaders[key] = value
        }
    }

    return {
        ...defaultHeaders,
        ...filteredHeaders,
    }
}

export const apiClient = {
    get: <T = unknown>(url: string, options?: RequestOptions): Promise<T> =>
        axiosInstance.get(url, {
            ...options,
            headers: mergeHeaders(options?.headers),
        }),

    post: <T = unknown>(url: string, data?: unknown, options?: RequestOptions): Promise<T> =>
        axiosInstance.post(url, data, {
            ...options,
            headers: mergeHeaders(options?.headers),
        }),

    put: <T = unknown>(url: string, data?: unknown, options?: RequestOptions): Promise<T> =>
        axiosInstance.put(url, data, {
            ...options,
            headers: mergeHeaders(options?.headers),
        }),

    patch: <T = unknown>(url: string, data?: unknown, options?: RequestOptions): Promise<T> =>
        axiosInstance.patch(url, data, {
            ...options,
            headers: mergeHeaders(options?.headers),
        }),

    delete: <T = unknown>(url: string, options?: RequestOptions): Promise<T> =>
        axiosInstance.delete(url, {
            ...options,
            headers: mergeHeaders(options?.headers),
        }),

    getRaw: <T = unknown>(url: string, options?: RequestOptions): Promise<AxiosResponse<T>> =>
        axiosInstance.get(url, {
            ...options,
            rawResponse: true,
            headers: mergeHeaders(options?.headers),
        } as unknown as AxiosRequestConfig) as Promise<AxiosResponse<T>>,
}

// TODO: Future enhancements (not implemented now):
// - retry / backoff mechanism for failed requests
// - toast / notification integration for user feedback
// - automatic redirect to login page on 401 errors
// - global loading state management
// - request caching / react-query integration
// - tracing / log reporting for debugging
// - CSRF protection / refresh token rotation (handled by supabase)

export default apiClient
