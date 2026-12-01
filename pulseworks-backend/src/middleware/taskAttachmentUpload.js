import path from 'node:path'
import { inflateSync } from 'node:zlib'
import multer from 'multer'

const maxFileSize = 5 * 1024 * 1024
const supportedFormats = {
  jpg: { mime: 'image/jpeg', format: 'jpg' },
  jpeg: { mime: 'image/jpeg', format: 'jpg' },
  png: { mime: 'image/png', format: 'png' },
  webp: { mime: 'image/webp', format: 'webp' },
}

function badRequest(message, code = 'INVALID_UPLOAD') {
  const error = new Error(message)
  error.status = 400
  error.code = code
  return error
}

function stripControlCharacters(value) {
  return Array.from(value)
    .filter((character) => {
      const codePoint = character.codePointAt(0)
      return codePoint > 0x1f && codePoint !== 0x7f
    })
    .join('')
}

export function sanitizeFilename(filename) {
  const basename = path.posix.basename(String(filename || '').replace(/\\/g, '/'))
  const sanitized = stripControlCharacters(basename.normalize('NFKC'))
    .replace(/[^\p{L}\p{N}._ -]/gu, '_')
    .trim()
    .slice(0, 160)

  if (!sanitized || sanitized === '.' || sanitized === '..') {
    throw badRequest('Each attachment must have a valid image filename.')
  }
  return sanitized
}

function identifyImage(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg'
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png'
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp'
  }
  return null
}

function hasValidJpegContent(buffer) {
  const startOfFrameMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
    0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ])
  let hasFrame = false
  let hasScan = false
  let offset = 2

  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) return false
    while (buffer[offset] === 0xff) offset += 1
    if (offset >= buffer.length) return false

    const marker = buffer[offset]
    offset += 1

    if (marker === 0xd9) return hasFrame && hasScan
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (offset + 2 > buffer.length) return false

    const segmentLength = buffer.readUInt16BE(offset)
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return false
    const segmentEnd = offset + segmentLength

    if (startOfFrameMarkers.has(marker)) {
      if (segmentLength < 8) return false
      const height = buffer.readUInt16BE(offset + 3)
      const width = buffer.readUInt16BE(offset + 5)
      const components = buffer[offset + 7]
      if (!width || !height || !components || segmentLength !== 8 + components * 3) return false
      hasFrame = true
    }

    if (marker === 0xda) {
      if (!hasFrame || segmentLength < 6) return false
      hasScan = true
      offset = segmentEnd

      while (offset < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset += 1
          continue
        }

        let markerOffset = offset + 1
        while (buffer[markerOffset] === 0xff) markerOffset += 1
        const scanMarker = buffer[markerOffset]
        if (scanMarker === 0x00 || (scanMarker >= 0xd0 && scanMarker <= 0xd7)) {
          offset = markerOffset + 1
          continue
        }
        break
      }

      if (offset >= buffer.length) return false
      continue
    }

    offset = segmentEnd
  }

  return false
}

function crc32(buffer, start, end) {
  let crc = 0xffffffff
  for (let index = start; index < end; index += 1) {
    crc ^= buffer[index]
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function hasValidPngContent(buffer) {
  const validDepths = {
    0: [1, 2, 4, 8, 16],
    2: [8, 16],
    3: [1, 2, 4, 8],
    4: [8, 16],
    6: [8, 16],
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }
  const passes = [
    [0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8],
    [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2],
  ]
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = -1
  let interlace = -1
  let hasHeader = false
  let hasPalette = false
  let hasImageData = false
  let hasEnd = false
  const imageData = []

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const chunkEnd = offset + 8 + length
    if (chunkEnd + 4 > buffer.length) return false

    const type = buffer.toString('ascii', offset + 4, offset + 8)
    const expectedCrc = buffer.readUInt32BE(chunkEnd)
    if (crc32(buffer, offset + 4, chunkEnd) !== expectedCrc) return false

    if (!hasHeader && type !== 'IHDR') return false
    if (type === 'IHDR') {
      if (hasHeader || length !== 13) return false
      width = buffer.readUInt32BE(offset + 8)
      height = buffer.readUInt32BE(offset + 12)
      bitDepth = buffer[offset + 16]
      colorType = buffer[offset + 17]
      interlace = buffer[offset + 20]
      if (
        !width ||
        !height ||
        !validDepths[colorType]?.includes(bitDepth) ||
        buffer[offset + 18] !== 0 ||
        buffer[offset + 19] !== 0 ||
        (interlace !== 0 && interlace !== 1)
      ) {
        return false
      }
      hasHeader = true
    } else if (type === 'PLTE') {
      if (hasImageData || !length || length > 768 || length % 3 !== 0) return false
      hasPalette = true
    } else if (type === 'IDAT') {
      if (hasEnd || (colorType === 3 && !hasPalette)) return false
      hasImageData = true
      imageData.push(buffer.subarray(offset + 8, chunkEnd))
    } else if (type === 'IEND') {
      if (length !== 0 || !hasImageData || chunkEnd + 4 !== buffer.length) return false
      hasEnd = true
      break
    }

    offset = chunkEnd + 4
  }

  if (!hasHeader || !hasImageData || !hasEnd) return false

  const imageChannels = channels[colorType]
  const imagePasses = interlace === 0 ? [[0, 0, 1, 1]] : passes
  let expectedLength = 0
  const rowLengths = []
  for (const [startX, startY, stepX, stepY] of imagePasses) {
    const passWidth = Math.max(0, Math.ceil((width - startX) / stepX))
    const passHeight = Math.max(0, Math.ceil((height - startY) / stepY))
    if (!passWidth || !passHeight) continue
    const rowLength = Math.ceil((passWidth * imageChannels * bitDepth) / 8)
    expectedLength += passHeight * (rowLength + 1)
    if (!Number.isSafeInteger(expectedLength) || expectedLength > 64 * 1024 * 1024) return false
    rowLengths.push({ rowLength, passHeight })
  }

  let decoded
  try {
    decoded = inflateSync(Buffer.concat(imageData), { maxOutputLength: expectedLength + 1 })
  } catch {
    return false
  }
  if (decoded.length !== expectedLength) return false

  let decodedOffset = 0
  for (const { rowLength, passHeight } of rowLengths) {
    for (let row = 0; row < passHeight; row += 1) {
      if (decoded[decodedOffset] > 4) return false
      decodedOffset += rowLength + 1
    }
  }
  return true
}

function hasValidWebpContent(buffer) {
  if (
    buffer.length < 20 ||
    buffer.readUInt32LE(4) !== buffer.length - 8 ||
    buffer.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    return false
  }

  let offset = 12
  let hasImageChunk = false
  while (offset + 8 <= buffer.length) {
    const type = buffer.toString('ascii', offset, offset + 4)
    const length = buffer.readUInt32LE(offset + 4)
    const chunkEnd = offset + 8 + length
    const paddedEnd = chunkEnd + (length % 2)
    if (chunkEnd > buffer.length || paddedEnd > buffer.length) return false

    if (type === 'VP8 ') {
      if (
        length < 10 ||
        buffer[offset + 11] !== 0x9d ||
        buffer[offset + 12] !== 0x01 ||
        buffer[offset + 13] !== 0x2a
      ) {
        return false
      }
      hasImageChunk = true
    } else if (type === 'VP8L') {
      if (length < 5 || buffer[offset + 8] !== 0x2f || (buffer[offset + 12] & 0xe0) !== 0) {
        return false
      }
      hasImageChunk = true
    } else if (type === 'VP8X') {
      if (length !== 10 || buffer[offset + 8] & 0xc1) return false
    }

    offset = paddedEnd
  }

  return offset === buffer.length && hasImageChunk
}

function hasValidImageContent(buffer, format) {
  if (format === 'jpg') return hasValidJpegContent(buffer)
  if (format === 'png') return hasValidPngContent(buffer)
  if (format === 'webp') return hasValidWebpContent(buffer)
  return false
}

export function validateImageFile(file) {
  const originalName = sanitizeFilename(file.originalname)
  const extension = path.posix.extname(originalName).slice(1).toLowerCase()
  const expected = supportedFormats[extension]

  if (!expected || file.mimetype.toLowerCase() !== expected.mime) {
    throw badRequest('Only JPEG, PNG, and WebP image files are supported.')
  }

  const actualFormat = identifyImage(file.buffer)
  if (!actualFormat || actualFormat !== expected.format) {
    throw badRequest('The uploaded file content does not match its image type.')
  }
  if (!hasValidImageContent(file.buffer, actualFormat)) {
    throw badRequest('The uploaded file is not a valid, complete image.')
  }

  return { originalName, format: actualFormat }
}

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxFileSize,
    files: 5,
    fields: 0,
    parts: 5,
  },
  fileFilter(_req, file, callback) {
    let originalName
    try {
      originalName = sanitizeFilename(file.originalname)
    } catch (error) {
      callback(error)
      return
    }

    const extension = path.posix.extname(originalName).slice(1).toLowerCase()
    const expected = supportedFormats[extension]
    if (!expected || file.mimetype.toLowerCase() !== expected.mime) {
      callback(badRequest('Only JPEG, PNG, and WebP image files are supported.'))
      return
    }

    callback(null, true)
  },
})

export function uploadTaskAttachmentFiles(req, res, next) {
  multerUpload.array('attachments', 5)(req, res, (error) => {
    if (error) return next(error)

    if (req.body && Object.keys(req.body).length) {
      return next(badRequest('Unexpected multipart form fields are not allowed.'))
    }

    if (!req.files?.length) {
      return next(badRequest('Choose at least one image attachment.'))
    }

    try {
      req.validatedAttachmentFiles = req.files.map((file) => ({
        ...validateImageFile(file),
        buffer: file.buffer,
        bytes: file.size,
      }))
      return next()
    } catch (validationError) {
      return next(validationError)
    }
  })
}
