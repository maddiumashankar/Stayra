import { ConfigService } from '@nestjs/config';

const DEV_ACCESS_FALLBACK = 'stayra-local-dev-access-secret';
const DEV_REFRESH_FALLBACK = 'stayra-local-dev-refresh-secret';

/**
 * Resolves a JWT secret from ConfigService and fails closed in production
 * so default development keys can never be used outside local/test environments.
 */
export function resolveJwtSecret(
  configService: ConfigService,
  key: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET',
): string {
  const secret = configService.get<string>(key);
  if (secret && secret.trim().length > 0) {
    return secret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${key} environment variable is required in production.`);
  }

  return key === 'JWT_ACCESS_SECRET' ? DEV_ACCESS_FALLBACK : DEV_REFRESH_FALLBACK;
}
