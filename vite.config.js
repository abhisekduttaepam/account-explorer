import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173, open: true },
  test: {
    environment: 'happy-dom',
    include: ['test/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/mock-api.js'], // provided by the exercise, not our code
      reporter: ['text', 'html'],
    },
  },
});
