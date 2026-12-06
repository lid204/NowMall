import { config } from 'dotenv';
import { resolve } from 'node:path';

// Load backend/.env (and fall back to project-root .env) before NestJS bootstraps.
config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), '../.env'), override: false });

const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('./app.module.js');
const { ValidationPipe } = await import('@nestjs/common');
const { resolveCorsOrigins } = await import('./config/cors-origin.js');

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: resolveCorsOrigins(),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port, '0.0.0.0');
  console.log(`NowMall backend listening on http://localhost:${port}`);
}
await bootstrap();
