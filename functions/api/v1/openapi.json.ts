// GET /api/v1/openapi.json : the OpenAPI 3.1 spec (source of truth: docs/openapi.json).
import spec from '../../../docs/openapi.json'
import { jsonResponse } from '../../../src/api/http'

export const onRequest = ({ request }: { request: Request }) => jsonResponse(request, JSON.stringify(spec), 200, 3600)
