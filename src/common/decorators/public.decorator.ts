import { SetMetadata } from '@nestjs/common';

// Chave usada pelo SupabaseAuthGuard para identificar rotas públicas.
export const IS_PUBLIC_KEY = 'isPublic';

// Decorator @Public() — marca uma rota como pública, dispensando autenticação.
// Usar em endpoints que devem ser acessíveis sem token JWT.
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
