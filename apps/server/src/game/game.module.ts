import { Module } from '@nestjs/common';
import { GameGateway } from './game.gateway';
import { RoomManagerService } from './room-manager.service';

@Module({
  providers: [RoomManagerService, GameGateway],
  exports: [RoomManagerService],
})
export class GameModule {}
