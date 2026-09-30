export interface ZohoTokenResponse {
  access_token: string;
  refresh_token?: string;
  api_domain: string;
  token_type: string;
  expires_in: number;
  error?: string;
}

export interface ZohoHostedCheckoutParameters {
  email?: string;
  name?: string;
  phone?: string;
  phone_country_code?: string;
  description: string;
  success_url: string;
  failure_url: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
}

export interface ZohoPaymentSessionPayload {
  amount: number;
  currency: string;
  description: string;
  reference_number: string;
  invoice_number?: string;
  max_retry_count?: number;
  meta_data?: Array<{ key: string; value: string }>;
  configurations?: {
    allowed_payment_methods?: Array<"card" | "upi" | "net_banking" | "wallet" | "bank_transfer">;
    hosted_checkout_parameters?: ZohoHostedCheckoutParameters;
  };
}

export interface ZohoPaymentSessionResponse {
  payments_session?: {
    payments_session_id: string;
    access_key?: string;
    amount?: string | number;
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
