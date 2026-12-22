import { ClassType } from './container';

export interface RoutingControllersOptions {
  /**
   * List of controllers to register in the framework
   */
  controllers?: ClassType[];

  /**
   * Indicates if development mode is enabled.
   * By default its enabled if your NODE_ENV is not equal to "production".
   */
  development?: boolean;

  /**
   * Indicates if default routing-controller's error handler is enabled or not.
   * Enabled by default.
   */
  defaultErrorHandler?: boolean;

  /**
   * Limits for @UploadedFile requests, passed to multer. Files are kept in memory
   * and nothing is limited by default, so set at least `fileSize` on public endpoints.
   */
  uploadLimits?: {
    /** Max size of each file, in bytes */
    fileSize?: number;
    /** Max number of files */
    files?: number;
    /** Max number of non-file fields */
    fields?: number;
    /** Max size of each non-file field value, in bytes */
    fieldSize?: number;
    /** Max number of parts (fields + files) */
    parts?: number;
  };

  /**
   * Default settings
   */
  defaults?: {
    /**
     * If set, all null responses will return specified status code by default
     */
    nullResultCode?: number;

    /**
     * If set, all undefined responses will return specified status code by default
     */
    undefinedResultCode?: number;

    /**
     * Default param options
     */
    paramOptions?: {
      /**
       * If true, all non-set parameters will be required by default
       */
      required?: boolean;
    };
  };
}
