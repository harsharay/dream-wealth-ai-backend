import { env } from "./src/config/env.js";
import { logger } from "./src/utils/logger.js";
import app from "./src/app.js";

logger.info("startup_init", { message: "Starting WealthPilot backend..." });

// Only listen on port if running directly in local dev environment
if (process.env.NODE_ENV !== "production") {
  app.listen(env.PORT || 3000, () => {
    logger.info("server_listening", { port: env.PORT || 3000 });
  });
}

// CRITICAL FOR VERCEL: Export the app instance
export default app;
