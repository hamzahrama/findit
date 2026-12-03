import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    InternalServerErrorException,
} from '@nestjs/common';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
]);

export const MAX_IMAGE_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXT: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
};

@Injectable()
export class StorageService {
    private client: SupabaseClient | null = null;

    private get bucket(): string {
        return process.env.SUPABASE_STORAGE_BUCKET ?? 'report-images';
    }

    private getClient(): SupabaseClient {
        if (this.client) return this.client;

        const url = process.env.SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!url || !key) {
            throw new InternalServerErrorException(
                'Supabase Storage is not configured',
            );
        }

        this.client = createClient(url, key, {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
            },
        });

        return this.client;
    }

    async createSignedUploadUrl(
        userId: string,
        fileName: string,
        mimeType: string,
        fileSize: number,
    ) {
        if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
            throw new BadRequestException(
                'Unsupported file type. Allowed: image/jpeg, image/png, image/webp',
            );
        }

        if (fileSize <= 0 || fileSize > MAX_IMAGE_FILE_SIZE_BYTES) {
            throw new BadRequestException(
                'File size must be between 1 byte and 5 MB',
            );
        }

        const safeExt =
            MIME_TO_EXT[mimeType] ?? (extname(fileName).toLowerCase() || '.jpg');
        const storagePath = `reports/${userId}/${randomUUID()}${safeExt}`;
        const supabase = this.getClient();

        const { data, error } = await supabase.storage
            .from(this.bucket)
            .createSignedUploadUrl(storagePath, { upsert: false });

        if (error || !data) {
            throw new InternalServerErrorException(
                error?.message ?? 'Failed to create signed upload URL',
            );
        }

        const publicUrl = this.getPublicUrl(storagePath);

        return {
            signedUrl: data.signedUrl,
            token: data.token,
            storagePath,
            publicUrl,
        };
    }

    getPublicUrl(storagePath: string): string {
        const supabase = this.getClient();
        const {
            data: { publicUrl },
        } = supabase.storage.from(this.bucket).getPublicUrl(storagePath);
        return publicUrl;
    }

    async verifyUploadedReportImage(
        userId: string,
        storagePath: string,
        imageUrl: string,
    ): Promise<void> {
        const expectedPrefix = `reports/${userId}/`;
        if (
            !storagePath.startsWith(expectedPrefix) ||
            storagePath.includes('..')
        ) {
            throw new ForbiddenException(
                'Invalid storagePath: image does not belong to current user',
            );
        }

        const expectedPublicUrl = this.getPublicUrl(storagePath);
        if (imageUrl !== expectedPublicUrl) {
            throw new BadRequestException(
                'imageUrl does not match expected storagePath URL',
            );
        }

        const supabase = this.getClient();
        const { data, error } = await supabase.storage
            .from(this.bucket)
            .info(storagePath);

        if (error || !data) {
            throw new BadRequestException(
                'Uploaded image not found in storage',
            );
        }

        const actualSize = data.size ?? 0;
        if (actualSize <= 0 || actualSize > MAX_IMAGE_FILE_SIZE_BYTES) {
            throw new BadRequestException(
                'Uploaded image exceeds maximum allowed size of 5 MB',
            );
        }

        if (
            !data.contentType ||
            !ALLOWED_IMAGE_MIME_TYPES.has(data.contentType)
        ) {
            throw new BadRequestException(
                'Uploaded image has unsupported MIME type',
            );
        }
    }
}
