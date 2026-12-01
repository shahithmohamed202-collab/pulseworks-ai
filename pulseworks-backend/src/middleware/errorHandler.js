import mongoose from 'mongoose'
import multer from 'multer'
import { ZodError } from 'zod'

function getErrorDetails(error) {
  if (error instanceof ZodError) {
    return {
      status: 400,
      message: 'Validation failed',
      errors: error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    }
  }

  if (error?.type === 'entity.parse.failed') {
    return { status: 400, message: 'Invalid JSON body.', errors: [] }
  }

  if (error?.type === 'entity.too.large') {
    return { status: 413, message: 'Request body is too large.', errors: [] }
  }

  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return { status: 413, message: 'Each image must be 5 MB or smaller.', errors: [] }
    }
    if (error.code === 'LIMIT_FILE_COUNT') {
      return { status: 400, message: 'A request can include at most 5 images.', errors: [] }
    }
    return { status: 400, message: 'Invalid multipart upload. Use the attachments field for images.', errors: [] }
  }

  if (error?.code === 11000) {
    return { status: 409, message: 'A record with that email already exists.', errors: [] }
  }

  if (error instanceof mongoose.Error.ValidationError) {
    return {
      status: 400,
      message: 'Validation failed',
      errors: Object.values(error.errors).map(({ path, message }) => ({ path, message })),
    }
  }

  if (error instanceof mongoose.Error.CastError) {
    return { status: 400, message: 'Invalid request value.', errors: [] }
  }

  if (error?.status === 403 || error?.code === 'CORS_ORIGIN_DENIED') {
    return { status: 403, message: 'Origin is not allowed.', errors: [] }
  }

  const isClientError = Number.isInteger(error?.status) &&
    error.status >= 400 &&
    error.status < 500
  const isExplicitServerError = Number.isInteger(error?.status) &&
    error.status >= 500 &&
    error.status <= 599
  return {
    status: isClientError || isExplicitServerError ? error.status : 500,
    message: isClientError || error?.safeMessage
      ? error.message
      : 'An unexpected server error occurred.',
    errors: error?.issues?.map?.((issue) => ({
      path: issue.path?.join?.('.') || '',
      message: issue.message,
    })) || [],
  }
}

export function errorHandler(error, req, res, _next) {
  const details = getErrorDetails(error)

  if (process.env.NODE_ENV !== 'production') {
    console.error('[api error]', {
      name: error.name || 'Error',
      code: error.code,
      method: req.method,
      path: req.path,
      status: details.status,
    })
  }

  res.status(details.status).json({
    success: false,
    message: details.message,
    errors: details.errors,
  })
}
