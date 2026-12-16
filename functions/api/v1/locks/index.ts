// GET /api/v1/locks?status=&token=&owner=&page=&limit= : newest first, limit ≤ 100.
import { locksHandler } from '../../../../src/api/handlers'
import { endpoint } from '../../../../src/api/http'

export const onRequest = endpoint((ctx, url) => locksHandler(ctx, url))
