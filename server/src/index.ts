import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { getDb, PROJECT_ROOT } from './db/index.js';
import { ensureSeeded } from './db/seed.js';
import { ensureDemoUser } from './services/auth.js';
import { startOrderSimulator } from './services/simulator.js';
import { createApiRouter } from './routes/api.js';
import { handleMcpHttpRequest } from './mcp/server.js';

export function createApp() {
  getDb();
  ensureSeeded();
  ensureDemoUser();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Remote Streamable HTTP MCP endpoint (authenticated per user via Bearer token)
  app.all('/mcp', (req, res) => {
    void handleMcpHttpRequest(req, res);
  });

  // REST + SSE API
  app.use('/api', createApiRouter());

  // Serve built React frontend in production / single-service deployments
  const webDist = path.resolve(PROJECT_ROOT, 'web', 'dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get(/^(?!\/api|\/mcp).*/, (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        name: 'Twiggy Genie API & MCP Server',
        status: 'running',
        mcp_endpoint: '/mcp',
        health_endpoint: '/api/health',
        eval_token_endpoint: 'POST /api/eval/token',
      });
    });
  }

  return app;
}

const isMain = process.argv[1]?.includes('index.');
if (isMain || process.env.START_SERVER === 'true') {
  const port = Number(process.env.PORT ?? 3000);
  const app = createApp();
  startOrderSimulator();
  app.listen(port, '0.0.0.0', () => {
    console.log(`\n🍛 Twiggy Genie server listening on http://localhost:${port}`);
    console.log(`   • MCP endpoint (Streamable HTTP): http://localhost:${port}/mcp`);
    console.log(`   • Eval token endpoint:            POST http://localhost:${port}/api/eval/token`);
    console.log(`   • Health check:                   GET  http://localhost:${port}/api/health\n`);
  });
}
