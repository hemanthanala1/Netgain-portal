import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { authenticateClientRequest, supabaseAdmin } from '@/lib/ads/server-guard'

const bucket = 'project-files-private'
const limit = 3 * 1024 * 1024
const headers = { 'Cache-Control': 'private, no-store' }
const failure = (error: string, status = 503) => NextResponse.json({ error }, { status, headers })

async function avatar(request: NextRequest) {
  const { session, errorResponse } = await authenticateClientRequest(request)
  if (!session) return errorResponse!
  if (!supabaseAdmin || !session.clientAccountId) return failure('Profile storage unavailable')
  const key = 'client-avatars/account-' + encodeURIComponent(session.clientAccountId) + '.webp'
  try {
    const storage = supabaseAdmin.storage
    const { data: config, error } = await storage.getBucket(bucket)
    if (error || !config || config.public) return failure('Private storage unavailable')
    const files = storage.from(bucket)
    if (request.method === 'GET') {
      const result = await files.download(key)
      if (result.error) {
        if (Number(result.error.statusCode) === 404 || /not found/i.test(result.error.message)) {
          return new Response(null, { status: 204, headers })
        }
        return failure('Unable to retrieve profile photo')
      }
      return new Response(result.data, { headers: { ...headers, 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff' } })
    }
    if (request.method === 'DELETE') {
      const result = await files.remove([key])
      if (result.error) return failure('Unable to remove profile photo')
      return new Response(null, { status: 204, headers })
    }
    const size = Number(request.headers.get('content-length'))
    if (size > limit) return failure('Choose a photo up to 3 MB', 413)
    if (!size || !request.body) return failure('Select a photo', 400)
    const bytes = Buffer.from(await request.arrayBuffer())
    if (bytes.length > limit) return failure('Choose a photo up to 3 MB', 413)
    let photo: Buffer
    try {
      const image = sharp(bytes, { limitInputPixels: 25000000 })
      const { format } = await image.metadata()
      if (!['jpeg', 'png', 'webp'].includes(format)) return failure('Use JPEG, PNG or WebP', 415)
      photo = await image.rotate().resize(320, 320, { fit: 'cover' }).webp({ quality: 86 }).toBuffer()
    } catch {
      return failure('Choose a valid JPEG, PNG or WebP image up to 25 megapixels', 400)
    }
    const saved = await files.upload(key, photo, { upsert: true, contentType: 'image/webp', cacheControl: '0' })
    if (saved.error) return failure('Unable to save profile photo')
    return new Response(new Uint8Array(photo), { headers: { ...headers, 'Content-Type': 'image/webp' } })
  } catch {
    return failure('Profile storage unavailable')
  }
}

export { avatar as GET, avatar as POST, avatar as DELETE }
