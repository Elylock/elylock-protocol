// GET /api/v1/owners/:address/locks : every lock created by a wallet, newest first.
import { ownerLocksHandler } from '../../../../../src/api/handlers'
import { endpoint, param } from '../../../../../src/api/http'

export const onRequest = endpoint<{ address?: string | string[] }>((ctx, url) => ownerLocksHandler(ctx, url, param(ctx.params.address)))
