"use client";

import { SessionProvider } from "next-auth/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { ChapterProvider } from "@/contexts/ChapterContext";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Increase cache times for better performance
            staleTime: 5 * 60 * 1000, // 5 minutes - data won't refetch if accessed within this time
            gcTime: 30 * 60 * 1000,   // 30 minutes - keep unused data in cache
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
            retry: 1, // Only retry once on failure
          },
        },
      })
  );

  return (
    <SessionProvider refetchInterval={30} refetchOnWindowFocus>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <ChapterProvider>
            {children}
            <Toaster position="bottom-right" richColors />
          </ChapterProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </SessionProvider>
  );
}
