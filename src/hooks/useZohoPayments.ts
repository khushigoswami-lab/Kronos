import { useState, useEffect } from "react";

export const ZPAYMENTS_SDK_URL = "https://static.zohocdn.com/zpay/zpay-js/v1/zpayments.js";

declare global {
  interface Window {
    ZPayments?: any;
  }
}

/**
 * Universal Dynamic Loader for Zoho Payments SDK (ZPayments.js)
 */
export function useZohoPayments() {
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (window.ZPayments || document.querySelector('script[data-zpayments="1"]')) {
      setIsLoaded(true);
      return;
    }

    const script = document.createElement("script");
    script.src = ZPAYMENTS_SDK_URL;
    script.dataset.zpayments = "1";
    script.async = true;

    script.onload = () => {
      setIsLoaded(true);
      setLoadError(null);
    };

    script.onerror = () => {
      setLoadError("Failed to load Zoho Payments SDK. Please check your internet or Content Security Policy.");
    };

    document.head.appendChild(script);
  }, []);

  return { isLoaded, loadError };
}
