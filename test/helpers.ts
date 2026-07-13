import express, { ErrorRequestHandler, Express } from 'express';
import { RoutingControllersOptions, useRoutingControllers } from '../src';

interface AppOptions {
  /** Mount express.json() (default true). */
  json?: boolean;
  /** express.json strict mode (default true — only arrays/objects). */
  jsonStrict?: boolean;
  /** Terminal Express error middleware, mounted after the controllers. */
  errorHandler?: ErrorRequestHandler;
}

/**
 * Builds an Express app around a routing-express router for a test.
 * `development: false` keeps the driver from console.log-ing handled errors.
 */
export function createApp(options: RoutingControllersOptions, appOptions: AppOptions = {}): Express {
  const app = express();
  if (appOptions.json !== false) {
    app.use(express.json({ strict: appOptions.jsonStrict ?? true }));
  }
  app.use(useRoutingControllers({ development: false, ...options }));
  if (appOptions.errorHandler) {
    app.use(appOptions.errorHandler);
  }
  return app;
}
