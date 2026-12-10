import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import taskRoutes from './routes/taskRoutes.js'
import userRoutes from './routes/userRoutes.js'
import authRoutes from './routes/authRoutes.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './middleware/notFound.js'
import { getAllowedOrigins } from './config/cors.js'

export { getAllowedOrigins } from './config/cors.js'

export function createApp() {
  const app = express()
  const allowedOrigins = new Set(getAllowedOrigins())

  if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1)
  }

  app.disable('x-powered-by')
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    referrerPolicy: { policy: 'no-referrer' },
  }))
  app.use(cors({
    credentials: true,
    optionsSuccessStatus: 204,
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true)
      } else {
        const error = new Error('Origin is not allowed.')
        error.status = 403
        error.code = 'CORS_ORIGIN_DENIED'
        callback(error)
      }
    },
  }))
  app.use(express.json({ limit: '32kb', strict: true }))

  app.get('/api/health', (_req, res) => {
    res.json({ success: true, data: { status: 'ok' } })
  })
  app.use('/api/auth', authRoutes)
  app.use('/api/tasks', taskRoutes)
  app.use('/api/users', userRoutes)
  app.use(notFound)
  app.use(errorHandler)

  return app
}

export default createApp
