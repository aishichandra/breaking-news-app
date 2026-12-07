// Screenshot storage. With S3_BUCKET set, new screenshots go to that private
// S3 bucket; without it they stay in GridFS as before. Reads try S3 first and
// then GridFS, so screenshots not yet moved keep loading. The id stored on an
// answer (screenshot_id) is the same either way.
import { GridFSBucket, ObjectId } from 'mongodb'

export const screenshotKey = (id) => `screenshots/${id}.png`

export async function s3FromEnv(env = process.env) {
  if (!env.S3_BUCKET) return null
  const { S3Client, PutObjectCommand, GetObjectCommand } = await import('@aws-sdk/client-s3')
  // Region and credentials come from the standard AWS_* variables.
  const client = new S3Client({ region: env.AWS_REGION || 'us-east-1' })
  const Bucket = env.S3_BUCKET
  return {
    put: (id, body) =>
      client.send(new PutObjectCommand({ Bucket, Key: screenshotKey(id), Body: body, ContentType: 'image/png' })),
    // A readable stream, or null if there is no such object.
    async get(id) {
      try {
        return (await client.send(new GetObjectCommand({ Bucket, Key: screenshotKey(id) }))).Body
      } catch (err) {
        if (err.name === 'NoSuchKey') return null
        throw err
      }
    }
  }
}

export function createScreenshotStore(db, s3, { gridfs = new GridFSBucket(db, { bucketName: 'screenshots' }) } = {}) {
  function saveToGridfs(id, buffer) {
    return new Promise((resolve, reject) => {
      const stream = gridfs.openUploadStreamWithId(id, 'screenshot.png', { contentType: 'image/png' })
      stream.on('finish', resolve)
      stream.on('error', reject)
      stream.end(buffer)
    })
  }

  return {
    async save(buffer) {
      const id = new ObjectId()
      if (s3) {
        try {
          await s3.put(String(id), buffer)
          return String(id)
        } catch (err) {
          // The screenshot is evidence and is only sent once: keep it in the
          // database rather than lose it.
          console.error('S3 upload failed, storing in MongoDB instead:', err.name, err.message)
        }
      }
      await saveToGridfs(id, buffer)
      return String(id)
    },

    async send(id, res) {
      const headers = () => {
        res.set('Content-Type', 'image/png')
        // Content-addressed by id -- an id's bytes never change once uploaded.
        res.set('Cache-Control', 'private, max-age=31536000, immutable')
      }
      let s3Failed = false
      if (s3) {
        try {
          const body = await s3.get(id)
          if (body) {
            headers()
            body.on('error', (err) => res.destroy(err))
            body.pipe(res)
            return
          }
        } catch (err) {
          s3Failed = true
          console.error('S3 read failed:', err.name, err.message)
        }
      }
      const stream = gridfs.openDownloadStream(new ObjectId(id))
      stream.on('file', headers)
      stream.on('error', () => {
        if (res.headersSent) return
        if (s3Failed) res.status(502).json({ error: 'Screenshot storage is unavailable' })
        else res.status(404).json({ error: 'Screenshot not found' })
      })
      stream.pipe(res)
    }
  }
}
