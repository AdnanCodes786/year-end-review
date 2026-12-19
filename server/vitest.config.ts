import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Blank values stop dotenv loading the real ones, so tests never call Gemini or touch the real database
    env: { GEMINI_API_KEY: "", MONGODB_URI: "" },
    testTimeout: 30_000, // the database test talks to a remote cluster
    hookTimeout: 30_000,
  },
});
