"use client";

import { useEffect } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error("Root layout error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 font-sans text-gray-900 dark:text-gray-100">
        <div className="max-w-md w-full text-center p-6 bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-800">
          <div className="mx-auto p-3 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-full w-fit mb-4">
            <AlertCircle className="h-10 w-10" />
          </div>

          <h1 className="text-xl font-bold mb-2">
            Critical Application Error
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
            A critical error occurred while loading the application shell. Please refresh or try again.
          </p>

          {error?.digest && (
            <p className="text-xs text-gray-400 font-mono mb-4">
              Error Digest: {error.digest}
            </p>
          )}

          <div className="flex justify-center gap-3">
            <button
              onClick={() => reset()}
              className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium transition-colors shadow-sm"
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              Reload Application
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
