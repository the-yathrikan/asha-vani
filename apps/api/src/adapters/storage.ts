import type { SupabaseClient } from '@supabase/supabase-js';

export interface StorageAdapter {
  createUploadUrl(path: string): Promise<{ uploadUrl: string }>;
  createSignedReadUrl(path: string, expiresInSeconds: number): Promise<string>;
  remove(paths: string[]): Promise<void>;
}

/** Private Supabase Storage bucket (Mumbai region project). */
export class SupabaseStorage implements StorageAdapter {
  constructor(private readonly client: SupabaseClient, private readonly bucket: string) {}
  async createUploadUrl(path: string) {
    const { data, error } = await this.client.storage.from(this.bucket).createSignedUploadUrl(path);
    if (error || !data) throw new Error(`storage upload url: ${error?.message}`);
    return { uploadUrl: data.signedUrl };
  }
  async createSignedReadUrl(path: string, expiresInSeconds: number) {
    const { data, error } = await this.client.storage.from(this.bucket).createSignedUrl(path, expiresInSeconds);
    if (error || !data) throw new Error(`storage signed url: ${error?.message}`);
    return data.signedUrl;
  }
  async remove(paths: string[]) {
    if (paths.length === 0) return;
    const { error } = await this.client.storage.from(this.bucket).remove(paths);
    if (error) throw new Error(`storage remove: ${error.message}`);
  }
}

/** In-process storage for development: uploads go to PUT /dev/storage/* on this API. */
export class MemoryStorage implements StorageAdapter {
  readonly objects = new Map<string, Buffer>();
  constructor(private readonly publicBaseUrl: string) {}
  async createUploadUrl(path: string) {
    return { uploadUrl: `${this.publicBaseUrl}/dev/storage/${path}` };
  }
  async createSignedReadUrl(path: string, expiresInSeconds: number) {
    const exp = Date.now() + expiresInSeconds * 1000;
    return `${this.publicBaseUrl}/dev/storage/${path}?exp=${exp}`;
  }
  async remove(paths: string[]) {
    for (const p of paths) this.objects.delete(p);
  }
}
