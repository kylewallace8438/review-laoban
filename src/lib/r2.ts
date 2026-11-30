import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";

// Cloudflare R2 through its S3-compatible API. Public review photos go to a bucket
// served on a custom domain (R2_PUBLIC_URL); egress from R2 is free.
const accountId = process.env.R2_ACCOUNT_ID;
const bucket = process.env.R2_BUCKET;
const publicUrl = process.env.R2_PUBLIC_URL;

export const uploadsEnabled = Boolean(
  accountId && bucket && publicUrl && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY,
);

const s3 = uploadsEnabled
  ? new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    })
  : null;

export const MAX_IMAGES_PER_POST = 6;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Resizes to at most 1600px wide, converts to WebP and uploads. */
export async function uploadReviewImage(file: File, postId: number, position: number) {
  if (!s3) throw new Error("Image uploads are not configured");
  const input = Buffer.from(await file.arrayBuffer());
  const { data, info } = await sharp(input)
    .rotate()
    .resize({ width: 1600, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });
  const key = `posts/${postId}/${position}-${crypto.randomUUID().slice(0, 8)}.webp`;
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: data,
      ContentType: "image/webp",
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  return { key, width: info.width, height: info.height };
}

export function imageUrl(key: string) {
  return `${publicUrl}/${key}`;
}
