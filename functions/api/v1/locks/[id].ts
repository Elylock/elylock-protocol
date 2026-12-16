// GET /api/v1/locks/:id : one lock (404 LOCK_NOT_FOUND when the id was never created).
import { lockHandler } from '../../../../src/api/handlers'
import { endpoint, param } from '../../../../src/api/http'

export const onRequest = endpoint<{ id?: string | string[] }>((ctx, url) => lockHandler(ctx, url, param(ctx.params.id)))
