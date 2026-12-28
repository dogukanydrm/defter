import {cpSync,mkdirSync} from 'node:fs';
mkdirSync('public/pdf-assets',{recursive:true});
for(const part of ['wasm','standard_fonts','cmaps'])cpSync('node_modules/pdfjs-dist/'+part,'public/pdf-assets/'+part,{recursive:true});
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()],
  // Stable editor dependencies can be reused across application-only releases.
  build:{rollupOptions:{output:{onlyExplicitManualChunks:true,manualChunks(id){if(id.includes('/node_modules/')&&(/\/@tiptap\//.test(id)||/\/prosemirror-/.test(id)))return 'editor-vendor';}}}},
  // Prebundle lazy editor dependencies so opening the first note never triggers a dev reload.
  optimizeDeps:{include:['@tiptap/react','@tiptap/starter-kit','@tiptap/extension-text-style','@tiptap/extension-highlight','@tiptap/extension-list','@tiptap/pm/state','@tiptap/pm/history','@tiptap/pm/view']},
  server:{proxy:{'/api':'http://127.0.0.1:8000','/health':'http://127.0.0.1:8000'}} });
