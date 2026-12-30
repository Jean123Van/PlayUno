import { Controller, Get } from '@nestjs/common';
import { RoomManagerService } from '../game/room-manager.service';

@Controller('health')
export class HealthController {
  constructor(private readonly roomManager: RoomManagerService) {}

  @Get()
  getHealth() {
    return {
      status: 'ok',
      ...this.roomManager.getStats(),
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
