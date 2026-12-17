import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Matches the Convex runtime closely (Web Crypto, fetch, no Node APIs).
    environment: "edge-runtime",
    server: { deps: { inline: ["convex-test"] } },
    include: ["convex/**/*.test.ts", "lib/**/*.test.ts", "scripts/**/*.test.ts"],
  },
});
