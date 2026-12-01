import { randomUUID } from 'node:crypto'
import { getCloudinary } from '../config/cloudinary.js'

const cloudinaryFolder = 'pulseworks-ai/task-attachments'
const allowedFormats = new Set(['jpg', 'png', 'webp'])

function serviceError(message, status = 502, code = 'CLOUDINARY_ERROR') {
  const error = new Error(message)
  error.status = status
  error.code = code
  error.safeMessage = true
  return error
}

function callUploadStream(cloudinary, buffer, options) {
  return new Promise((resolve, reject) => {
    try {
      const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
        if (error) {
          const providerMessage = [
            error.message,
            error.error?.message,
          ].filter((message) => typeof message === 'string').join(' ').toLowerCase()
          const invalidImageStatus = [400, 422].includes(Number(error.http_code))
          const invalidImage = invalidImageStatus &&
            /invalid image(?: file)?|unsupported image|unable to decode image|could not decode image|not a valid image/.test(providerMessage)
          reject(serviceError(
            invalidImage
              ? 'The uploaded file could not be decoded as a valid image.'
              : 'Cloudinary could not upload the attachment.',
            invalidImage ? 400 : 502,
            invalidImage ? 'INVALID_IMAGE_CONTENT' : 'CLOUDINARY_ERROR',
          ))
          return
        }
        resolve(result)
      })
      stream.end(buffer)
    } catch {
      reject(serviceError('Cloudinary could not upload the attachment.'))
    }
  })
}

function logCleanupFailures(failures, context) {
  console.error('[cloudinary cleanup] attachment asset deletion failed', {
    context,
    assets: failures.map(({ publicId, error }) => ({
      publicId: typeof publicId === 'string' ? publicId : 'unknown',
      code: error?.code === 'CLOUDINARY_ERROR' ? error.code : 'CLEANUP_FAILED',
    })),
  })
}

async function cleanupInvalidUpload(publicId, context) {
  if (typeof publicId !== 'string' || !publicId) return true
  try {
    await deleteTaskAttachment(publicId, { context, logFailure: false })
    return true
  } catch (error) {
    logCleanupFailures([{ publicId, error }], context)
    return false
  }
}

export async function uploadTaskAttachment(file) {
  const cloudinary = getCloudinary()
  const result = await callUploadStream(
    cloudinary,
    file.buffer,
    {
      folder: cloudinaryFolder,
      public_id: randomUUID(),
      resource_type: 'image',
      overwrite: false,
      unique_filename: true,
      use_filename: false,
      allowed_formats: ['jpg', 'png', 'webp'],
      type: 'upload',
    },
  )

  let secureUrl
  try {
    if (typeof result?.secure_url !== 'string') throw new Error('Missing secure URL')
    secureUrl = new URL(result.secure_url)
  } catch {
    const cleaned = await cleanupInvalidUpload(result?.public_id, 'invalid_upload_url')
    if (!cleaned) {
      throw serviceError(
        'Cloudinary returned an invalid URL and cleanup was incomplete.',
        500,
        'ATTACHMENT_CLEANUP_FAILED',
      )
    }
    throw serviceError('Cloudinary returned an invalid attachment URL.')
  }

  if (
    !result ||
    secureUrl.protocol !== 'https:' ||
    typeof result.public_id !== 'string' ||
    !result.public_id ||
    !allowedFormats.has(String(result.format).toLowerCase()) ||
    !Number.isSafeInteger(result.bytes) ||
    result.bytes < 1 ||
    result.bytes > 5 * 1024 * 1024
  ) {
    const cleaned = await cleanupInvalidUpload(result.public_id, 'invalid_upload_metadata')
    if (!cleaned) {
      throw serviceError(
        'Cloudinary returned invalid metadata and cleanup was incomplete.',
        500,
        'ATTACHMENT_CLEANUP_FAILED',
      )
    }
    throw serviceError('Cloudinary returned invalid attachment metadata.')
  }

  return {
    url: secureUrl.toString(),
    publicId: result.public_id,
    originalName: file.originalName,
    format: String(result.format).toLowerCase(),
    bytes: result.bytes,
    uploadedAt: new Date(),
  }
}

export async function deleteTaskAttachment(publicId, {
  context = 'attachment_delete',
  logFailure = true,
} = {}) {
  const cloudinary = getCloudinary()
  let result
  try {
    result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      type: 'upload',
      invalidate: true,
    })
  } catch (error) {
    if (logFailure) logCleanupFailures([{ publicId, error }], context)
    throw serviceError('Cloudinary could not delete the attachment.')
  }

  if (result?.result !== 'ok' && result?.result !== 'not found') {
    if (logFailure) logCleanupFailures(
      [{ publicId, error: serviceError('Unconfirmed deletion result.') }],
      context,
    )
    throw serviceError('Cloudinary could not confirm attachment deletion.')
  }
  return result
}

export async function deleteUploadedAttachments(attachments) {
  const outcomes = await Promise.allSettled(
    attachments.map((attachment) => deleteTaskAttachment(
      attachment.publicId,
      { context: 'upload_rollback', logFailure: false },
    )),
  )
  const failures = outcomes.flatMap((outcome, index) => (
    outcome.status === 'rejected'
      ? [{ publicId: attachments[index]?.publicId, error: outcome.reason }]
      : []
  ))
  if (failures.length) {
    logCleanupFailures(failures, 'upload_rollback')
    return false
  }
  return true
}
