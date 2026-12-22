import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/lib/http";
import type { User } from "@/types/api";

export function useCurrentUser() {
  return useQuery({ queryKey: ["me"], queryFn: () => http<User>("/me"), staleTime: 60_000 });
}

export function useDemoUsers() {
  return useQuery({ queryKey: ["demo-users"], queryFn: () => http<User[]>("/demo-users") });
}

export function useSignIn() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (user_id: string) => http<User>("/session", { method: "POST", body: { user_id } }),
    onSuccess: (user) => {
      // Drop everything cached for the previous user before the next one looks.
      client.clear();
      client.setQueryData(["me"], user);
    },
  });
}

export function useSignOut() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => http<void>("/session", { method: "DELETE" }),
    onSuccess: () => client.clear(),
  });
}
