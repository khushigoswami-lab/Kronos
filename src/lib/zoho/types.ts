export interface ZohoTokenResponse {
  access_token: string;
  refresh_token?: string;
  api_domain: string;
  token_type: string;
  expires_in: number;
  error?: string;
}

export interface ZohoPaymentSessionPayload {
  amount: number;
  currency: string;
  description: string;
  reference_number: string;
  max_retry_count?: number;
  meta_data?: Array<{ key: string; value: string }>;
}

export interface ZohoPaymentSessionResponse {
  payments_session?: {
    payments_session_id: string;
    amount?: number;
    currency?: string;
    status?: string;
  };
  // Fallback if legacy response format
  payment_session_id?: string;
  id?: string;
  code?: string;
  message?: string;
  error?: string;
}

export interface ZohoVerificationInput {
  payment_id: string;
  signature: string;
  payments_session_id: string;
  reference_id: string;
}
