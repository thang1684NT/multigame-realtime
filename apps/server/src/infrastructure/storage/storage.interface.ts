// Extension boundary for future avatar uploads; the current product accepts an HTTPS URL.
export interface ObjectStorage { put(key: string, body: Uint8Array, contentType: string): Promise<{ url: string }>; remove(key: string): Promise<void> }
