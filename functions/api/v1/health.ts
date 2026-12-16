// GET /api/v1/health: every RPC probed (chainId + latest block), never cached at the edge for more than 10 s.
import { healthHandler } from '../../../src/api/handlers'
import { errorResponse, jsonResponse } from '../../../src/api/http'

export const onRequest = async ({ request }: { request: Request }) => {
  try {
    const { body, status, maxAge } = await healthHandler()
    return jsonResponse(request, JSON.stringify(body), status, status === 200 ? maxAge : 0)
  } catch (e) {
    return errorResponse(request, e)
  }
}
