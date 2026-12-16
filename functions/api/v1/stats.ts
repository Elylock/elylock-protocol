// GET /api/v1/stats: protocol totals (locks by status, unique tokens, fee, contract, chainId).
import { statsHandler } from '../../../src/api/handlers'
import { endpoint } from '../../../src/api/http'

export const onRequest = endpoint((ctx) => statsHandler(ctx))
