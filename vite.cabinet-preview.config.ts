import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {fileURLToPath} from 'node:url';
const src=(name:string)=>fileURLToPath(new URL('./src/cabinetPreview/'+name,import.meta.url));
// Build a standalone classic script. Opaque-origin iframe cannot use the app session.
export default defineConfig({
  plugins:[react(),tailwindcss()],
  resolve:{alias:[
    {find:/^(?:\.\.?\/)+api\.js$/,replacement:src('fixtures.ts')},
    {find:/^(?:\.\.?\/)+bogCheckout\.js$/,replacement:src('blockedBog.ts')},
    {find:/^(?:\.\.?\/)+top15Checkout\.js$/,replacement:src('blockedCheckout.ts')},
    {find:/^(?:\.\.?\/)+staffChatPush\.js$/,replacement:src('blockedPush.ts')},
  ]},
  define:{"process.env.NODE_ENV":JSON.stringify("production")},
  publicDir:false,
  build:{
    outDir:'dist/cabinet-preview',emptyOutDir:false,
    lib:{entry:src('frame.tsx'),name:'MasterBoyCabinetPreview',formats:['iife'],fileName:()=> 'cabinet-preview.js',cssFileName:'cabinet-preview'},
    cssCodeSplit:false,
  },
});
