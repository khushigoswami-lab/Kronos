export type BniOperatorErrorCode =
  | "CREDENTIAL_VALIDATION_FAILED"
  | "FETCH_JOB_ERROR"
  | "FETCH_FAILED";

export type BniOperatorError = {
  hasError: boolean;
  errorCode: BniOperatorErrorCode | null;
  operatorDescription: string | null;
};

const NO_ERROR: BniOperatorError = {
  hasError: false,
  errorCode: null,
  operatorDescription: null,
};

export function credentialValidationError(rawError: string | null): BniOperatorError {
  if (!rawError) return NO_ERROR;
  return {
    hasError: true,
    errorCode: "CREDENTIAL_VALIDATION_FAILED",
    operatorDescription: "Credential validation failed. Update the credentials and validate again.",
  };
}

export function activeFetchJobError(rawError: string | null): BniOperatorError {
  if (!rawError) return NO_ERROR;
  return {
    hasError: true,
    errorCode: "FETCH_JOB_ERROR",
    operatorDescription: "The active fetch reported an error. Review its status before retrying.",
  };
}

export function fetchAttemptError(success: boolean, rawError: string | null): BniOperatorError {
  if (success && !rawError) return NO_ERROR;
  return {
    hasError: true,
    errorCode: "FETCH_FAILED",
    operatorDescription: "This fetch did not complete. Retry it from the automation controls.",
  };
}
