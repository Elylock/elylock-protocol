// GET /api/v1/tokens/:address : token metadata, locked / burned share of supply, and its locks.
import { tokenHandler } from '../../../../src/api/handlers'
import { endpoint, param } from '../../../../src/api/http'

export const onRequest = endpoint<{ address?: string | string[] }>((ctx, url) => tokenHandler(ctx, url, param(ctx.params.address)))
