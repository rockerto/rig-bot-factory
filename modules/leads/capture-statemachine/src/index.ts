export { offerCapture, step, isMidCapture } from './machine';
export type { MachineAction, StepResult } from './machine';

export {
  detectUrgency,
  detectWrongNumber,
  detectOutOfArea,
  extractRut,
  detectDecline,
  detectAffirmative,
  detectOptOut,
  detectPurchaseIntent,
} from './detectors';

export { DEFAULT_CAPTURE_COPY, interpolate } from './copy';
export type { CaptureCopy } from './copy';

export { toE164 } from './util';

export type {
  CaptureState,
  ConsentBlock,
  LeadData,
  CaptureSession,
  CaptureTenant,
  DetectorKind,
  DetectorResult,
} from './types';
