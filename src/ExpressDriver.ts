import { NextFunction, Request, RequestHandler, Response, ErrorRequestHandler, Router } from 'express';
import multer from 'multer';
import { Action } from './Action';
import { ActionParameterHandler } from './ActionParameterHandler';
import { ErrorMiddleware } from './ErrorMiddleware';
import { Middleware } from './Middleware';
import { RoutingControllersOptions } from './RoutingControllersOptions';
import { ClassType, getFromContainer } from './container';
import { HttpError } from './http-error/HttpError';
import { InternalServerError } from './http-error/InternalServerError';
import { NotFoundError } from './http-error/NotFoundError';
import { ActionMetadata } from './metadata/ActionMetadata';
import { MiddlewareMetadata } from './metadata/MiddlewareMetadata';
import { ParamMetadata } from './metadata/ParamMetadata';
import { MetadataBuilder } from './metadata-builder/MetadataBuilder';
import { isPromiseLike } from './util/isPromiseLike';

/**
 * Integration with express framework.
 */
export class ExpressDriver {
  /**
   * Indicates if default routing-controllers error handler should be used or not.
   */
  isDefaultErrorHandlingEnabled: boolean;

  /**
   * Indicates if routing-controllers should operate in development mode.
   */
  developmentMode: boolean;

  // -------------------------------------------------------------------------
  // Constructor
  // -------------------------------------------------------------------------

  private metadataBuilder: MetadataBuilder;
  private parameterHandler: ActionParameterHandler;
  private uploadLimits: RoutingControllersOptions['uploadLimits'];

  /**
   * Requests whose error was handed over to the route's error middlewares.
   */
  private forwardedRequests = new WeakSet<Request>();

  constructor(options: RoutingControllersOptions) {
    this.metadataBuilder = new MetadataBuilder(options);
    this.parameterHandler = new ActionParameterHandler(this);

    this.developmentMode = options.development ?? process.env.NODE_ENV !== 'production';
    this.isDefaultErrorHandlingEnabled = options.defaultErrorHandler ?? true;
    this.uploadLimits = options.uploadLimits;
  }

  // -------------------------------------------------------------------------
  // Public Methods
  // -------------------------------------------------------------------------
  /**
   * Registers controller in the driver.
   */

  registerControllers(classes?: ClassType[]): Router {
    const rootRouter = Router();

    this.metadataBuilder.createControllers(classes).forEach((controller) => {
      const router = Router();

      controller.actions.forEach((actionMetadata) => {
        const middlewares = this.prepareMiddlewares(
          [...controller.middlewares, ...actionMetadata.middlewares],
          actionMetadata
        );

        // Express error handlers (4-arity) only catch errors from handlers
        // registered before them, so they must go *after* the route handler —
        // otherwise ErrorMiddleware classes can never see action errors.
        const beforeMiddlewares = middlewares.filter((mw) => mw.length !== 4) as RequestHandler[];
        const errorMiddlewares = middlewares.filter((mw) => mw.length === 4) as ErrorRequestHandler[];

        if (errorMiddlewares.length > 0) {
          actionMetadata.isErrorMiddlewareUsed = true;
          // default handling for errors that the error middlewares passed on
          errorMiddlewares.push((error: any, request: Request, response: Response, next: NextFunction) => {
            if (this.isDefaultErrorHandlingEnabled && this.forwardedRequests.has(request) && !response.headersSent) {
              this.sendError(error, actionMetadata, response);
            } else {
              next(error);
            }
          });
        }

        const actionMiddlewares = this.prepareActionMiddlewares(actionMetadata);

        const routeHandler = (request: Request, response: Response, next: NextFunction) => {
          return this.executeAction(actionMetadata, { request, response, next });
        };

        router[actionMetadata.type](
          actionMetadata.fullRoute!,
          ...beforeMiddlewares,
          ...actionMiddlewares,
          routeHandler,
          ...errorMiddlewares
        );
      });

      rootRouter.use(router);
    });

    return rootRouter;
  }

  private prepareActionMiddlewares(actionMetadata: ActionMetadata) {
    const middlewares = [] as RequestHandler[];

    if (actionMetadata.isFileUsed) {
      const fileParams = actionMetadata.params.filter((param) => param.type === 'file');
      const upload = multer({ storage: multer.memoryStorage(), limits: this.uploadLimits });
      if (fileParams.length === 1) {
        middlewares.push(this.handleUploadErrors(upload.single(fileParams[0].name) as RequestHandler, actionMetadata));
      } else if (fileParams.length > 1) {
        // A single multer parser must consume the multipart stream; pushing one
        // .single() per param made the second parser fail ("Unexpected end of
        // form"). .fields() parses every named file in one pass.
        const fields = fileParams.map((param) => ({ name: param.name, maxCount: 1 }));
        middlewares.push(this.handleUploadErrors(upload.fields(fields) as RequestHandler, actionMetadata));
      }
    }

    return middlewares;
  }

  /**
   * Reports upload parsing errors as client errors instead of a generic 500.
   */
  private handleUploadErrors(upload: RequestHandler, actionMetadata: ActionMetadata): RequestHandler {
    return (request, response, next) => {
      upload(request, response, (error?: any) => {
        if (!error) {
          return next();
        }

        // files are kept in memory, so a failure here means a bad request.
        // The original error is kept: app error handlers may check its `code`.
        if (typeof error === 'object' && !error.httpCode) {
          Object.defineProperty(error, 'httpCode', { value: error.code === 'LIMIT_FILE_SIZE' ? 413 : 400 });
        }
        this.handleError(error, actionMetadata, { request, response, next });
      });
    };
  }

  /**
   * Executes given controller action.
   */
  private executeAction(actionMetadata: ActionMetadata, action: Action) {
    // compute all parameters (already sorted by index at build time)
    const paramsPromises = actionMetadata.params.map((param) => this.parameterHandler.handle(action, param));

    // after all parameters are computed
    return Promise.all(paramsPromises)
      .then((params) => {
        // execute action and handle result
        const result = actionMetadata.callMethod(params);
        return this.handleCallMethodResult(result, actionMetadata, action);
      })
      .catch((error) => {
        // otherwise simply handle error without action execution
        return this.handleError(error, actionMetadata, action);
      });
  }

  /**
   * Handles result of the action method execution.
   */
  private handleCallMethodResult(result: any, action: ActionMetadata, options: Action): any {
    if (isPromiseLike(result)) {
      return result
        .then((data: any) => {
          return this.handleCallMethodResult(data, action, options);
        })
        .catch((error: any) => {
          return this.handleError(error, action, options);
        });
    } else {
      return this.handleSuccess(result, action, options);
    }
  }

  /**
   * Gets param from the request.
   */
  getParamFromRequest(action: Action, param: ParamMetadata): any {
    const request = action.request;
    switch (param.type) {
      case 'body':
        return request.body;

      case 'param':
        return request.params[param.name];

      case 'header':
        return request.headers[param.name.toLowerCase()];

      case 'file': {
        // .fields() populates request.files keyed by field name; return the
        // file matching this param. .single() populates request.file.
        const files = request.files;
        if (files && !Array.isArray(files) && files[param.name]) {
          return files[param.name][0];
        }
        return request.file;
      }
    }
  }

  /**
   * Handles result of successfully executed controller action.
   */
  handleSuccess(result: any, action: ActionMetadata, options: Action): void {
    // if the action returned the response object itself, short-circuits
    if (result && result === options.response) {
      return;
    }

    // set http status code
    if (result === undefined && action.undefinedResultCode) {
      if (action.undefinedResultCode instanceof Function) {
        throw new action.undefinedResultCode(options);
      }
      options.response.status(action.undefinedResultCode);
    } else if (result === null) {
      if (action.nullResultCode) {
        if (action.nullResultCode instanceof Function) {
          throw new action.nullResultCode(options);
        }
        options.response.status(action.nullResultCode);
      } else {
        options.response.status(204);
      }
    } else if (action.successHttpCode) {
      options.response.status(action.successHttpCode);
    }

    // apply http headers
    Object.keys(action.headers).forEach((name) => {
      options.response.header(name, action.headers[name]);
    });

    if (result === undefined) {
      // throw NotFoundError on undefined response

      if (action.undefinedResultCode) {
        if (action.isJsonTyped) {
          options.response.json();
        } else {
          options.response.send();
        }
      } else {
        throw new NotFoundError();
      }
    } else if (result === null) {
      // send null response
      if (action.isJsonTyped) {
        options.response.json(null);
      } else {
        options.response.send(null);
      }
    } else if (result instanceof Buffer) {
      // check if it's binary data (Buffer)
      options.response.end(result, 'binary');
    } else if (result instanceof Uint8Array) {
      // check if it's binary data (typed array)
      options.response.end(Buffer.from(result as any), 'binary');
    } else if (typeof result.pipe === 'function') {
      // duck-type streams with typeof (realm-safe) rather than `instanceof
      // Function`, which fails for streams created in another context/realm.
      this.pipeStream(result, action, options);
    } else {
      // send regular result
      if (action.isJsonTyped) {
        options.response.json(result);
      } else {
        options.response.send(result);
      }
    }
  }

  /**
   * Pipes a stream into the response.
   */
  private pipeStream(stream: any, action: ActionMetadata, options: Action): void {
    // pipe() does not forward source errors, and a stream 'error' event without
    // a listener crashes the process
    if (typeof stream.on === 'function') {
      stream.on('error', (error: any) => this.handleError(error, action, options));
    }

    // release the source (e.g. a file descriptor) when the client disconnects
    options.response.on('close', () => {
      if (typeof stream.destroy === 'function') {
        stream.destroy();
      }
    });

    stream.pipe(options.response);
  }

  /**
   * Handles result of failed executed controller action.
   */
  handleError(error: any, action: ActionMetadata | undefined, options: Action): any {
    // Forward to Express when the app handles errors itself, when the route has
    // error middlewares, or when it is too late to send an error response (then
    // Express closes the connection).
    if (!this.isDefaultErrorHandlingEnabled || action?.isErrorMiddlewareUsed || options.response.headersSent) {
      this.forwardedRequests.add(options.request);
      // next() with a nullish error means "no error" to Express
      options.next(error ?? new InternalServerError('Unknown error'));
      return;
    }

    this.sendError(error, action, options.response);
  }

  /**
   * Sends the default error response.
   */
  private sendError(error: any, action: ActionMetadata | undefined, response: Response): void {
    if (this.developmentMode) {
      console.log(error);
    }

    // set http code
    // note that we can't use error instanceof HttpError properly anymore because of new typescript emit process
    // guard the deref: `throw null` / `Promise.reject()` yields a nullish error here
    if (error && error.httpCode) {
      response.status(error.httpCode);
    } else {
      response.status(500);
    }

    // apply http headers
    if (action) {
      Object.keys(action.headers).forEach((name) => {
        response.header(name, action.headers[name]);
      });
    }

    // send error content
    // error content often echoes user input, so it must never be served with the
    // action's own content type or Express's default of text/html
    if (action && action.isJsonTyped) {
      if (!/json/.test(String(response.getHeader('Content-Type')))) {
        response.type('json');
      }
      response.json(this.processJsonError(error));
    } else {
      const content = this.processTextError(error);
      if (typeof content === 'string') {
        response.type('text/plain');
      } else {
        response.removeHeader('Content-Type');
      }
      response.send(content);
    }
  }

  // -------------------------------------------------------------------------
  // Protected Methods
  // -------------------------------------------------------------------------

  private processJsonError(error: any) {
    if (!this.isDefaultErrorHandlingEnabled) {
      return error;
    }

    if (error && typeof error.toJSON === 'function') {
      return error.toJSON();
    }

    if (error instanceof Error) {
      const processedError: any = {};

      const name = error.name && error.name !== 'Error' ? error.name : error.constructor.name;
      processedError.name = name;

      if (error.message) {
        processedError.message = error.message;
      }
      if (this.developmentMode && error.stack) {
        processedError.stack = error.stack;
      }

      Object.keys(error)
        .filter(
          (key) =>
            key !== 'stack' && key !== 'name' && key !== 'message' && (!(error instanceof HttpError) || key !== 'httpCode')
        )
        .forEach((key) => (processedError[key] = (error as any)[key]));

      return Object.keys(processedError).length > 0 ? processedError : undefined;
    }

    return error;
  }

  private processTextError(error: any) {
    if (!this.isDefaultErrorHandlingEnabled) {
      return error;
    }

    if (error instanceof Error) {
      if (this.developmentMode && error.stack) {
        // the stack is captured before HttpError subclasses set their message
        return error.stack.includes(error.message) ? error.stack : `${error.name}: ${error.message}\n${error.stack}`;
      } else if (error.message) {
        return error.message;
      }
    }
    return error;
  }

  /**
   * Creates middlewares from the given "use"-s.
   */
  private prepareMiddlewares(middlwares: MiddlewareMetadata[], actionMetadata: ActionMetadata) {
    const middlewareFunctions = [] as (RequestHandler | ErrorRequestHandler)[];
    middlwares.forEach((metadata: MiddlewareMetadata) => {
      if (metadata.middleware.prototype && metadata.middleware.prototype.use) {
        // if this is function instance of MiddlewareInterface
        middlewareFunctions.push((request: Request, response: Response, next: NextFunction) => {
          try {
            const useResult = getFromContainer<Middleware>(metadata.middleware).use(request, response, next);
            if (isPromiseLike(useResult)) {
              // return the handled chain, otherwise express also sees the
              // rejection and forwards the already-handled error to next()
              return useResult.catch((error: Error) => {
                this.handleError(error, actionMetadata, { request, response, next });
              });
            }

            return useResult;
          } catch (error) {
            this.handleError(error, actionMetadata, { request, response, next });
          }
        });
      } else if (metadata.middleware.prototype && metadata.middleware.prototype.error) {
        // if this is function instance of ErrorMiddlewareInterface
        middlewareFunctions.push((error: Error, request: Request, response: Response, next: NextFunction) => {
          return getFromContainer<ErrorMiddleware>(metadata.middleware).error(error, request, response, next);
        });
      } else {
        middlewareFunctions.push(metadata.middleware as RequestHandler | ErrorRequestHandler);
      }
    });
    return middlewareFunctions;
  }
}
