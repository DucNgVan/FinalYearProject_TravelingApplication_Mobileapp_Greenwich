import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';

export default {
  targets: [
    {
      name: 'web',
      engine: web(),
      app: {
        url: 'http://localhost:5001',
        readyUrl: 'http://localhost:5001/health',
        command: {
          executable: 'node',
          args: ['src/server.js'],
          cwd: '../server',
          reuseExisting: true,
        },
      },
    },
  ],
  workers: 1,
} satisfies E2EConfig;
