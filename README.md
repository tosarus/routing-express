# routing-express

Decorator-based routing for Express 5: controllers are classes, routes are methods.

## Install

```sh
yarn add @tosarus/routing-express multer
```

`multer` is a required peer dependency, even if you don't use file uploads.

Enable decorators in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

`emitDecoratorMetadata` is what lets parameters be converted to their declared type
(for example `id: number` below).

## Usage

```ts
import express from 'express';
import { Body, Controller, Get, NotFoundError, Param, Post, useRoutingControllers } from '@tosarus/routing-express';

@Controller('/users')
class UserController {
  @Get('/:id')
  async byId(@Param('id') id: number) {
    const user = await findUser(id);
    if (!user) {
      throw new NotFoundError('No such user');
    }
    return user;
  }

  @Post()
  create(@Body({ required: true }) user: User) {
    return saveUser(user);
  }
}

const app = express();
app.use(express.json()); // needed for @Body
app.use(useRoutingControllers({ controllers: [UserController] }));
app.listen(3000);
```

- `@Controller` sends results as JSON, `@TextController` as text.
- An action can return a value, a promise, a `Buffer` or a stream.
- Returning `null` sends 204 and returning `undefined` sends 404, unless `@OnNull` or `@OnUndefined` says otherwise.
- If an action writes to `@Res()` itself, it must return the response object.

## Middlewares

Pass Express functions, or classes with a `use` method, to a controller or an action:

```ts
@Controller('/admin', [CheckToken])
class AdminController {
  @Get('/stats', [Cache])
  stats() {}
}
```

A controller that extends another one inherits its actions and its middlewares. Inherited middlewares run first.

## Errors

Errors thrown by an action are sent with their `httpCode`, or 500 if they have none.
Error messages are included in the response, and stack traces too unless `NODE_ENV` is
`production` or `development: false` is set.

To handle errors yourself, either:

- add a class with an `error(error, request, response, next)` method (`ErrorMiddleware`) to a controller or action.
  Call `next(error)` to fall back to the default handling;
- or set `defaultErrorHandler: false` to forward every error to your app's Express error handler.

## File uploads

`@UploadedFile('name')` gives you a multer file. Files are kept in memory and **their size is not limited by
default**, so set a limit:

```ts
useRoutingControllers({ controllers, uploadLimits: { fileSize: 5 * 1024 * 1024 } });
```

Files over the limit are rejected with 413, other upload errors with 400.

## Options

| Option                           | Default                     | Description                                        |
| -------------------------------- | --------------------------- | -------------------------------------------------- |
| `controllers`                    | all decorated classes       | Controllers to register                            |
| `development`                    | `NODE_ENV !== 'production'` | Log errors and include stack traces in responses   |
| `defaultErrorHandler`            | `true`                      | Send error responses, or forward errors to Express |
| `uploadLimits`                   | none                        | Limits for `@UploadedFile` requests                |
| `defaults.nullResultCode`        | 204                         | Status for `null` results                          |
| `defaults.undefinedResultCode`   | none (404 error)            | Status for `undefined` results                     |
| `defaults.paramOptions.required` | `false`                     | Make parameters required unless they say otherwise |

Use `useContainer(container)` to create controllers and middlewares with your own dependency injection container.

## Credits

- [routing-controllers](https://github.com/typestack/routing-controllers) by TypeStack
