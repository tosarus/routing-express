import { RoutingControllersOptions } from '../RoutingControllersOptions';
import { ClassType } from '../container';
import { getMetadataArgsStorage } from '../index';
import { ActionMetadata } from '../metadata/ActionMetadata';
import { ControllerMetadata } from '../metadata/ControllerMetadata';
import { MiddlewareMetadata } from '../metadata/MiddlewareMetadata';
import { ParamMetadata } from '../metadata/ParamMetadata';
import { ResponseHandlerMetadata } from '../metadata/ResponseHandleMetadata';
import { ActionMetadataArgs } from '../metadata/args/ActionMetadataArgs';
import { MiddlewareMetadataArgs } from '../metadata/args/MiddlewareMetadataArgs';
import { ParamMetadataArgs } from '../metadata/args/ParamMetadataArgs';

/**
 * Builds metadata from the given metadata arguments.
 */
export class MetadataBuilder {
  constructor(private options: RoutingControllersOptions) {}

  /**
   * Creates controller metadata from a registered controller metadata args.
   */
  createControllers(classes?: ClassType[]): ControllerMetadata[] {
    const controllers = !classes
      ? getMetadataArgsStorage().controllers
      : getMetadataArgsStorage().filterControllerMetadatasForClasses(classes);
    return controllers.map((controllerArgs) => {
      const controller = new ControllerMetadata(controllerArgs);
      controller.actions = this.createActions(controller);
      controller.middlewares = this.createControllerMiddlewares(controller);
      return controller;
    });
  }

  /**
   * Creates action metadatas.
   */
  private createActions(controller: ControllerMetadata): ActionMetadata[] {
    let target = controller.target;
    const actionsWithTarget: ActionMetadataArgs[] = [];
    while (target) {
      const actions = getMetadataArgsStorage()
        .filterActionsWithTarget(target)
        .filter((action) => {
          return actionsWithTarget.map((a) => a.method).indexOf(action.method) === -1;
        });

      // Push the args as-is without mutating the shared metadata storage.
      // Overwriting a.target corrupted the global storage for every other
      // controller that extends the same base class (and for repeated
      // useRoutingControllers() calls). Keeping the original declaration
      // target also lets inherited param / response-handler / middleware
      // lookups resolve against the class that actually declared them; the
      // derived controller instance is still used for invocation via
      // ActionMetadata.callMethod / ControllerMetadata.getInstance.
      actionsWithTarget.push(...actions);

      target = Object.getPrototypeOf(target);
    }

    return actionsWithTarget.map((actionArgs) => {
      const action = new ActionMetadata(controller, actionArgs, this.options);
      action.params = this.createParams(action);
      action.middlewares = this.createActionMiddlewares(action);
      action.build(this.createActionResponseHandlers(action));
      return action;
    });
  }

  /**
   * Creates param metadatas.
   */
  private createParams(action: ActionMetadata): ParamMetadata[] {
    return getMetadataArgsStorage()
      .filterParamsWithTargetAndMethod(action.target, action.method)
      .map((paramArgs) => new ParamMetadata(action, this.decorateDefaultParamOptions(paramArgs)));
  }

  /**
   * Creates response handler metadatas for action.
   */
  private createActionResponseHandlers(action: ActionMetadata): ResponseHandlerMetadata[] {
    return getMetadataArgsStorage()
      .filterResponseHandlersWithTargetAndMethod(action.target, action.method)
      .map((handlerArgs) => new ResponseHandlerMetadata(handlerArgs));
  }

  /**
   * Creates use metadatas for actions.
   */
  private createActionMiddlewares(action: ActionMetadata): MiddlewareMetadata[] {
    return getMetadataArgsStorage()
      .filterMiddlewaresWithTargetAndMethod(action.target, action.method)
      .map((middlewareArgs) => new MiddlewareMetadata(middlewareArgs));
  }

  /**
   * Creates use metadatas for controllers, including the ones inherited from base
   * controllers. Base middlewares run first; one listed at both levels runs once.
   */
  private createControllerMiddlewares(controller: ControllerMetadata): MiddlewareMetadata[] {
    const inherited: MiddlewareMetadataArgs[] = [];
    let target = Object.getPrototypeOf(controller.target);
    while (target) {
      inherited.unshift(...getMetadataArgsStorage().filterMiddlewaresWithTargetAndMethod(target));
      target = Object.getPrototypeOf(target);
    }

    const own = getMetadataArgsStorage()
      .filterMiddlewaresWithTargetAndMethod(controller.target)
      .filter((args) => !inherited.some((base) => base.middleware === args.middleware));

    return [...inherited, ...own].map((middlewareArgs) => new MiddlewareMetadata(middlewareArgs));
  }

  /**
   * Decorate paramArgs with default settings
   */
  private decorateDefaultParamOptions(paramArgs: ParamMetadataArgs): ParamMetadataArgs {
    const options = this.options.defaults?.paramOptions;
    // Only fill in the default when the decorator did not set `required`
    // explicitly. Return a copy rather than mutating the shared metadata args.
    if (!options || paramArgs.required !== undefined) {
      return paramArgs;
    }

    return { ...paramArgs, required: options.required ?? false };
  }
}
