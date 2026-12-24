import { defineConfig } from 'vite';
import path, { resolve } from 'path';
import pkg from './package.json';

export default defineConfig({
    define: {
        '__APP_VERSION__': JSON.stringify(pkg.version)
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, './src'),          // 🎯 @를 src 경로로 절대 경로 설정
            '@nopeer': path.resolve(__dirname, './src/external/NoPeer.js')
        }
    },
    esbuild: {
        keepNames: true,
    },
    build: {
        lib: {
            entry: resolve(__dirname, 'src/index.js'),
            name: 'NineTable',
            fileName: (format) => `nine-table.${format === 'es' ? 'js' : 'umd.js'}`,
            formats: ['es', 'umd']
        },
        rollupOptions: {
          external: ['@ninebone/core', 'exceljs', 'html2canvas', 'jspdf'],
          output: {
            globals: {
              '@ninebone/core': 'NineCore',
              exceljs: 'ExcelJS',
              html2canvas: 'html2canvas',
              jspdf: 'jspdf',
            },
          },
        },
        sourcemap: true,
        emptyOutDir: true
    },
    minify: 'terser',
});