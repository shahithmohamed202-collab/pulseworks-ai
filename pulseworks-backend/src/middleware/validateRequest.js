import { ZodError } from 'zod'
import { sanitizeInput } from '../utils/sanitize.js'

export function validateRequest(schemas) {
  return (req, _res, next) => {
    try {
      const body = req.body === undefined ? undefined : sanitizeInput(req.body, 'body')
      const query = sanitizeInput(req.query, 'query')
      const params = sanitizeInput(req.params, 'params')
      const validated = {}

      if (schemas.body) validated.body = schemas.body.parse(body)
      if (schemas.query) validated.query = schemas.query.parse(query)
      if (schemas.params) validated.params = schemas.params.parse(params)

      req.validated = validated
      next()
    } catch (error) {
      if (error instanceof ZodError) {
        error.status = 400
        error.code = 'VALIDATION_ERROR'
      }
      next(error)
    }
  }
}
