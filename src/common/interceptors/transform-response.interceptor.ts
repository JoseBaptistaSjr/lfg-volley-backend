import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

// Formato de resposta paginada — detectado pela presença da chave 'meta'.
interface PaginatedResponse<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
  };
}

// Interceptor global que wrapa todas as respostas de sucesso no envelope
// padrão da API: { data: ... }.
// Respostas de erro (exceções HTTP) NÃO são afetadas por este interceptor.
// Respostas paginadas (com chave 'meta') são wrapadas como { data: [...], meta: {...} }.
@Injectable()
export class TransformResponseInterceptor<T> implements NestInterceptor<
  T,
  { data: T } | { data: T[]; meta: unknown }
> {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<{ data: T } | { data: T[]; meta: unknown }> {
    return next.handle().pipe(
      map((response: T | PaginatedResponse<T>) => {
        // Verificar se é uma resposta paginada (tem chave 'meta')
        if (
          response !== null &&
          typeof response === 'object' &&
          'meta' in response &&
          'data' in response
        ) {
          const paginated = response as PaginatedResponse<any>;
          return { data: paginated.data as T[], meta: paginated.meta };
        }

        return { data: response };
      }),
    );
  }
}
