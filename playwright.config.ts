import { defineConfig, devices } from '@playwright/test';

const api = 'python backend/tests/run_test_server.py';
const local = {reuseExistingServer:false,timeout:60000};

export default defineConfig({
  testDir:'./tests', fullyParallel:false, workers:2,
  webServer:[
    {...local, command:'npm run dev', url:'http://127.0.0.1:5173'},
    {...local, command:api, url:'http://127.0.0.1:8011/health/live'},
    ...(process.env.DEFTER_E2E_DATABASE_URL ? [{
      ...local, command:api+' --pwa', url:'https://127.0.0.1:8012/health/live', ignoreHTTPSErrors:true
    }] : [])
  ],
  use:{
    baseURL:'http://127.0.0.1:5173', ...devices['Desktop Chrome'],
    channel:process.platform==='win32'?'msedge':undefined,
    ignoreHTTPSErrors:!!process.env.DEFTER_E2E_DATABASE_URL
  },
  reporter:'list'
});
