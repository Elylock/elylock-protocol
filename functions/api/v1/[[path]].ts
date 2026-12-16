// Any other /api/v1/* path: JSON 404 (instead of the SPA's index.html).
import { ApiError } from '../../../src/api/format'
import { errorResponse } from '../../../src/api/http'

export const onRequest = ({ request }: { request: Request }) =>
  errorResponse(request, new ApiError(404, 'NOT_FOUND', 'Unknown endpoint. See /developers or /api/v1/openapi.json'))
