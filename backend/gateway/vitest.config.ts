import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 30_000,
    hookTimeout: 600_000, // first run downloads the mongod binary for the Mongo store tests
  },
});
