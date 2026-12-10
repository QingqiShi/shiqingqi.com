"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { getQueryClient } from "./get-query-client.ts";

export function Providers({ children }: { children: React.ReactNode }) {
  // Do not create the query client with useState unless a Suspense boundary
  // sits between this component and the code that may suspend. Without one,
  // React discards the client when the first render suspends.
  const queryClient = getQueryClient();

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
