import 'reflect-metadata';
import { INestApplicationContext, Logger, LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { ServerOptions } from 'socket.io';
import { AppModule } from './app.module';
import { loadAppConfig } from './config/env.config';

class EnvCorsIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly corsOrigin: true | string[],
  ) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: {
        origin: this.corsOrigin,
        methods: ['GET', 'POST'],
        credentials: true,
      },
      transports: ['websocket', 'polling'],
    });
  }
}

function resolveLogLevels(level: string): LogLevel[] {
  switch (level) {
    case 'debug':
      return ['error', 'warn', 'log', 'debug'];
    case 'verbose':
      return ['error', 'warn', 'log', 'debug', 'verbose'];
    case 'warn':
      return ['error', 'warn'];
    case 'error':
      return ['error'];
    default:
      return ['error', 'warn', 'log'];
  }
}

async function bootstrap() {
  const initialConfig = loadAppConfig();
  const app = await NestFactory.create(AppModule, {
    logger: resolveLogLevels(initialConfig.logLevel),
  });

  // Re-read after ConfigModule loads .env files.
  const config = loadAppConfig();

  app.enableCors({
    origin: config.corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
    credentials: true,
  });

  app.useWebSocketAdapter(new EnvCorsIoAdapter(app, config.corsOrigin));

  await app.listen(config.port, config.host);

  const logger = new Logger('Bootstrap');
  logger.log(
    `Uno server listening on http://${config.host}:${config.port} (CORS: ${config.corsOriginRaw}, players: ${config.minPlayers}-${config.maxPlayers})`,
  );
}

bootstrap();
