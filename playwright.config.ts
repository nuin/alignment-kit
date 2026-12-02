import { defineConfig } from '@playwright/test';
const port=process.env.AK_PORT||'4173';
export default defineConfig({testDir:'tests',testMatch:'**/*.spec.ts',workers:1,timeout:30000,
 forbidOnly:!!process.env.CI,globalTimeout:600000,
 reporter:[['list'],['html',{open:'never'}]],
 use:{baseURL:`http://127.0.0.1:${port}`,viewport:{width:1440,height:1000},screenshot:'only-on-failure',trace:'retain-on-failure'},
 webServer:process.env.AK_STATIC_PREVIEW?undefined:{command:'npm run dev',env:{AK_PORT:port},url:`http://127.0.0.1:${port}`,reuseExistingServer:!process.env.CI,timeout:30000},
 projects:[{name:'chromium',use:{browserName:'chromium'}},{name:'webkit',use:{browserName:'webkit'}}]
});
