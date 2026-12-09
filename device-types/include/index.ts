// Public interface of the device-types component. Other components import only from here.
export {
  checkDeviceType, checkOutputValue, DEFAULT_DEVICE_TYPE, findOutput, getDeviceType, isOutput, outputForCommand, outputs,
  type Channel, type ChannelKind, type DeviceType, type OutputChannel, type ValueCheck,
} from '../src/catalog.js';
