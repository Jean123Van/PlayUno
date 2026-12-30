"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const platform_socket_io_1 = require("@nestjs/platform-socket.io");
const app_module_1 = require("./app.module");
const env_config_1 = require("./config/env.config");
class EnvCorsIoAdapter extends platform_socket_io_1.IoAdapter {
    corsOrigin;
    constructor(app, corsOrigin) {
        super(app);
        this.corsOrigin = corsOrigin;
    }
    createIOServer(port, options) {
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
function resolveLogLevels(level) {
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
    const initialConfig = (0, env_config_1.loadAppConfig)();
    const app = await core_1.NestFactory.create(app_module_1.AppModule, {
        logger: resolveLogLevels(initialConfig.logLevel),
    });
    // Re-read after ConfigModule loads .env files.
    const config = (0, env_config_1.loadAppConfig)();
    app.enableCors({
        origin: config.corsOrigin,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
        credentials: true,
    });
    app.useWebSocketAdapter(new EnvCorsIoAdapter(app, config.corsOrigin));
    await app.listen(config.port, config.host);
    const logger = new common_1.Logger('Bootstrap');
    logger.log(`Uno server listening on http://${config.host}:${config.port} (CORS: ${config.corsOriginRaw}, players: ${config.minPlayers}-${config.maxPlayers})`);
}
bootstrap();
//# sourceMappingURL=main.js.map