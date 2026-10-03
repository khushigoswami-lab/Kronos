"use client";

import { SessionProvider, useSession } from "next-auth/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useEffect, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { ChapterProvider, useChapterContext } from "@/contexts/ChapterContext";
import { actorCacheScope } from "@/lib/authorization/cache-scope";

function newQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: 1,
      },
    },
  });
}

function ActorQueryClient({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const { selectedChapterId } = useChapterContext();
  const scope = actorCacheScope(
    status === "authenticated" ? session?.user : null,
    selectedChapterId,
  );

  return (
    <ScopedQueryClient key={scope}>{children}</ScopedQueryClient>
  );
}

function ScopedQueryClient({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(newQueryClient);

  useEffect(() => () => {
    void queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider refetchInterval={30} refetchOnWindowFocus>
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange
      >
        <ChapterProvider>
          <ActorQueryClient>
            {children}
            <Toaster position="bottom-right" richColors />
          </ActorQueryClient>
        </ChapterProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
