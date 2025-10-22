import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { randomUUID } from "crypto";

const REGION = process.env.AWS_REGION;
const BUCKET = process.env.S3_BUCKET;

const s3 = new S3Client({
  region: REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
  },
});

export async function uploadBufferToS3(buffer: Buffer, originalName: string, mimetype: string) {
  const key = `client-logos/${Date.now()}-${randomUUID()}-${originalName.replace(/\s+/g, "_")}`;
  const cmd = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: buffer,
    ContentType: mimetype,
    ACL: "public-read",
  });
  await s3.send(cmd);

  const base = process.env.S3_BASE_URL?.replace(/\/$/, "") || `https://${BUCKET}.s3.${REGION}.amazonaws.com`;
  return `${base}/${key}`;
}
