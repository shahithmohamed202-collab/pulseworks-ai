import { v2 as cloudinary } from 'cloudinary'

let configured = false

export function getCloudinary() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env
  const missing = [
    ['CLOUDINARY_CLOUD_NAME', CLOUDINARY_CLOUD_NAME],
    ['CLOUDINARY_API_KEY', CLOUDINARY_API_KEY],
    ['CLOUDINARY_API_SECRET', CLOUDINARY_API_SECRET],
  ].filter(([, value]) => !value)

  if (missing.length) {
    const error = new Error(`Missing Cloudinary configuration: ${missing.map(([key]) => key).join(', ')}.`)
    error.status = 503
    error.code = 'CLOUDINARY_NOT_CONFIGURED'
    throw error
  }

  if (!configured) {
    cloudinary.config({
      cloud_name: CLOUDINARY_CLOUD_NAME,
      api_key: CLOUDINARY_API_KEY,
      api_secret: CLOUDINARY_API_SECRET,
      secure: true,
    })
    configured = true
  }

  return cloudinary
}
