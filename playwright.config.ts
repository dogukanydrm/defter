import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'./tests',
  webServer:{command:'npm run preview -- --port 5199 --strictPort',url:'http://127.0.0.1:5199'},
  use:{baseURL:'http://127.0.0.1:5199',channel:process.platform==='win32'?'msedge':undefined}
});
