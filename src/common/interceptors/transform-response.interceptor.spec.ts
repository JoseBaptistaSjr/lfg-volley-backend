import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { TransformResponseInterceptor } from './transform-response.interceptor';

describe('TransformResponseInterceptor', () => {
  const interceptor = new TransformResponseInterceptor<unknown>();
  const run = (value: unknown) =>
    lastValueFrom(
      interceptor.intercept(
        {} as ExecutionContext,
        {
          handle: () => of(value),
        } as CallHandler,
      ),
    );

  it('envolve objetos em { data }', async () => {
    await expect(run({ id: 1 })).resolves.toEqual({ data: { id: 1 } });
  });

  it('envolve arrays em { data }', async () => {
    await expect(run([1, 2])).resolves.toEqual({ data: [1, 2] });
  });

  it('mantém meta em respostas paginadas', async () => {
    const paginated = { data: [1], meta: { page: 1, limit: 20, total: 1 } };
    await expect(run(paginated)).resolves.toEqual(paginated);
  });

  it('envolve respostas vazias', async () => {
    await expect(run(undefined)).resolves.toEqual({ data: undefined });
  });
});
