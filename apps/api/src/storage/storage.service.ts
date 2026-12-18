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

export function detectImageMimeType(bytes: Uint8Array): string | null {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return 'image/jpeg';
    }
    if (
        bytes.length >= 8 &&
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
        bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a &&
        bytes[6] === 0x1a && bytes[7] === 0x0a
    ) {
        return 'image/png';
    }
    if (
        bytes.length >= 12 &&
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 &&
        bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 &&
        bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
        return 'image/webp';
    }
    return null;
}

function isSafeStoragePath(storagePath: string): boolean {
    return storagePath.split('/').length === 3 &&
        storagePath.split('/').every((segment) => /^[a-zA-Z0-9._-]+$/.test(segment));
}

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
            !isSafeStoragePath(storagePath)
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

        const { data: file, error: downloadError } = await supabase.storage
            .from(this.bucket)
            .download(storagePath);
        if (downloadError || !file) {
            throw new BadRequestException('Uploaded image could not be read');
        }

        const detectedMimeType = detectImageMimeType(
            new Uint8Array(await file.arrayBuffer()),
        );
        if (detectedMimeType !== data.contentType) {
            throw new BadRequestException(
                'Uploaded image content does not match its MIME type',
            );
        }
    }
}
