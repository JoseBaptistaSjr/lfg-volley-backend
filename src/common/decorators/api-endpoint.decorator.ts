import { applyDecorators, Type } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiResponseSchemaHost,
  getSchemaPath,
} from '@nestjs/swagger';

// SchemaObject não é exportado na raiz do pacote — derivado do tipo público
type SchemaObject = ApiResponseSchemaHost['schema'];

interface ApiEndpointOptions {
  summary: string;
  description?: string;
  // DTO devolvido dentro de `data`. Omitir em endpoints sem corpo de resposta.
  type?: Type<unknown>;
  isArray?: boolean;
  // Listagem paginada: `data` é array e há `meta` { page, limit, total }
  paginated?: boolean;
  status?: number;
}

// Documenta um endpoint no Swagger refletindo o envelope real da API
// ({ data, meta? }) aplicado pelo TransformResponseInterceptor.
export function ApiEndpoint(options: ApiEndpointOptions): MethodDecorator {
  const { summary, description, type, isArray, paginated } = options;
  const status = options.status ?? 200;

  if (!type) {
    return applyDecorators(
      ApiOperation({ summary, description }),
      ApiResponse({ status, description: 'Operação concluída' }),
    );
  }

  const ref = { $ref: getSchemaPath(type) };
  const properties: Record<string, SchemaObject> = {
    data: isArray || paginated ? { type: 'array', items: ref } : ref,
  };

  if (paginated) {
    properties.meta = {
      type: 'object',
      properties: {
        page: { type: 'integer', example: 1 },
        limit: { type: 'integer', example: 20 },
        total: { type: 'integer', example: 58 },
      },
    };
  }

  return applyDecorators(
    ApiOperation({ summary, description }),
    ApiExtraModels(type),
    ApiResponse({
      status,
      schema: {
        type: 'object',
        required: Object.keys(properties),
        properties,
      },
    }),
  );
}
