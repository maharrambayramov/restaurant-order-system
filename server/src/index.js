import { config } from './config.js';
import { createServer } from './server.js';

const { httpServer } = createServer(config);

httpServer.listen(config.port, () => {
  console.log(`API and Socket.IO running on http://localhost:${config.port}`);
});
