import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir:'./tests', testMatch:'recovery.spec.ts', workers:1, timeout:120000,
  reporter:'list',
  webServer:[
    {command:'backend\\.venv\\Scripts\\python.exe backend/tests/run_test_server.py',
      url:'http://127.0.0.1:8011/health/live', reuseExistingServer:false},
    {command:'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort',
      url:'http://127.0.0.1:5173', reuseExistingServer:true},
  ],
  use:{baseURL:'http://127.0.0.1:5173',channel:'msedge'},
});
