import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { NamespacedS3CompatiblePrivateObjectStorageProvider } from '../modules/object-storage/index.js';

const requiredEnv = (name: string, env: NodeJS.ProcessEnv): string => {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
};

export const runPrivateObjectStorageSmoke = async (
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> => {
  if (env.PRIVATE_OBJECT_STORAGE_PROVIDER !== 's3_compatible') {
    throw new Error(
      'PRIVATE_OBJECT_STORAGE_PROVIDER must be s3_compatible for the storage smoke probe',
    );
  }

  const endpointUrl = requiredEnv('PRIVATE_OBJECT_STORAGE_ENDPOINT_URL', env);
  const region = requiredEnv('PRIVATE_OBJECT_STORAGE_REGION', env);
  const bucket = requiredEnv('PRIVATE_OBJECT_STORAGE_BUCKET', env);
  const accessKeyId = requiredEnv('PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID', env);
  const secretAccessKey = requiredEnv(
    'PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY',
    env,
  );
  const timeoutMs = Number(env.PRIVATE_OBJECT_STORAGE_TIMEOUT_MS ?? '10000');

  const provider = new NamespacedS3CompatiblePrivateObjectStorageProvider({
    endpointUrl,
    region,
    bucket,
    credentials: { accessKeyId, secretAccessKey },
    timeoutMs,
  });

  const smokeId = randomUUID();
  const objectKey = `private/labs/v1/storage-smoke/${smokeId}/source.pdf`;
  const body = Buffer.from(
    `%PDF-1.4\n% Smart Fitness private object storage smoke ${smokeId}\n`,
    'utf8',
  );
  let uploaded = false;

  try {
    const signedUpload = await provider.createSignedPrivateUpload({
      objectKey,
      contentType: 'application/pdf',
      contentLength: body.length,
      expiresAt: new Date(Date.now() + 5 * 60_000),
    });

    const uploadResponse = await fetch(signedUpload.url, {
      method: signedUpload.method,
      headers: signedUpload.headers,
      body,
    });
    if (!uploadResponse.ok) {
      throw new Error(
        `Private object storage presigned upload returned HTTP ${uploadResponse.status}`,
      );
    }
    uploaded = true;

    const metadata = await provider.headPrivateObject(objectKey);
    if (!metadata || metadata.contentLength !== body.length) {
      throw new Error('Private object storage HEAD verification failed');
    }

    const stored = await provider.getPrivateObject(
      objectKey,
      body.length + 1024,
    );
    if (!stored || !stored.body.equals(body)) {
      throw new Error('Private object storage GET verification failed');
    }

    process.stdout.write(
      `${JSON.stringify({
        outcome: 'passed',
        endpointHost: new URL(endpointUrl).host,
        bucket,
        region,
        operations: ['presigned_put', 'head', 'get', 'delete'],
      })}\n`,
    );
  } finally {
    if (uploaded) {
      await provider.deletePrivateObject(objectKey);
    }
  }
};

const main = async (): Promise<void> => {
  try {
    await runPrivateObjectStorageSmoke();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'storage smoke failed';
    process.stderr.write(`${JSON.stringify({ outcome: 'failed', message })}\n`);
    process.exitCode = 1;
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
