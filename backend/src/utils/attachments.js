import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { env } from '../config/env.js'

const backendRoot = fileURLToPath(new URL('../../', import.meta.url))
export const uploadDirectory = path.resolve(backendRoot, env.UPLOAD_DIR)
const r2Client = env.UPLOAD_STORAGE === 'r2'
  ? new S3Client({
    region: 'auto',
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  })
  : null

async function putStoredFile(storageKey, file) {
  if (r2Client) {
    await r2Client.send(new PutObjectCommand({
      Bucket: env.R2_BUCKET,
      Key: storageKey,
      Body: file.buffer,
      ContentType: file.mimetype,
    }))
    return
  }

  await mkdir(uploadDirectory, { recursive: true })
  await writeFile(path.join(uploadDirectory, storageKey), file.buffer, { flag: 'wx', mode: 0o600 })
}

export async function persistFiles(files = []) {
  const persisted = []
  try {
    for (const file of files) {
      const extension = file.mimetype === 'image/jpeg' ? '.jpg'
        : file.mimetype === 'image/png' ? '.png'
          : file.mimetype === 'image/webp' ? '.webp' : '.pdf'
      const storageKey = `${randomUUID()}${extension}`
      await putStoredFile(storageKey, file)
      const safeOriginalName = path.basename(file.originalname.replaceAll('\\', '/'))
      const originalName = Array.from(safeOriginalName)
        .filter((character) => {
          const code = character.charCodeAt(0)
          return code > 31 && (code < 127 || code > 159)
        })
        .join('')
        .slice(0, 255) || 'upload'
      persisted.push({
        storageKey,
        originalName,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        purpose: file.fieldname.slice(0, 40),
      })
    }
    return persisted
  } catch (error) {
    await Promise.all(persisted.map((file) => rm(path.join(uploadDirectory, file.storageKey), { force: true })))
    throw error
  }
}

export async function readStoredFile(storageKey) {
  const safeStorageKey = path.basename(storageKey)
  if (r2Client) {
    const result = await r2Client.send(new GetObjectCommand({
      Bucket: env.R2_BUCKET,
      Key: safeStorageKey,
    }))
    if (!result.Body) throw new Error('Stored attachment response did not include a body.')
    return Buffer.from(await result.Body.transformToByteArray())
  }

  return readFile(path.join(uploadDirectory, safeStorageKey))
}

export async function removeFiles(files = []) {
  if (r2Client) {
    await Promise.all(files.map((file) => r2Client.send(new DeleteObjectCommand({
      Bucket: env.R2_BUCKET,
      Key: path.basename(file.storageKey),
    }))))
    return
  }

  await Promise.all(files.map((file) => rm(path.join(uploadDirectory, path.basename(file.storageKey)), { force: true })))
}
