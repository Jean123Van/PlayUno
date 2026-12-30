import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { resolve } from 'path';
import { GameModule } from './game/game.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(__dirname, '..', '.env'),
        resolve(process.cwd(), '.env'),
        resolve(process.cwd(), 'apps/server/.env'),
      ],
    }),
    GameModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
