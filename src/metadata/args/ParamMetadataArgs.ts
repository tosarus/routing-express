import { Action } from '../../Action';
import { ParamType } from '../types/ParamType';

/**
 * Controller metadata used to storage information about registered parameters.
 */
export interface ParamMetadataArgs {
  /**
   * Parameter object.
   */
  object: any;

  /**
   * Method on which's parameter is attached.
   */
  method: string;

  /**
   * Index (# number) of the parameter in the method signature.
   */
  index: number;

  /**
   * Parameter type.
   */
  type: ParamType;

  /**
   * Parameter name.
   */
  name?: string;

  /**
   * Indicates if this parameter is required or not.
   * `undefined` means "not explicitly set" — MetadataBuilder may fill it from
   * defaults.paramOptions.required, otherwise it defaults to false.
   */
  required?: boolean;

  /**
   * Transforms the value.
   */
  transform?: (action: Action, value?: any) => Promise<any> | any;
}
