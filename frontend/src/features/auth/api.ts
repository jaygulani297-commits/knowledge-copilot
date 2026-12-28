import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/lib/http";
import type { User } from "@/types/api";

export function useCurrentUser() {
  return useQuery({ queryKey: ["me"], queryFn: () => http<User>("/me"), staleTime: 60_000 });
}

export function useDemoUsers() {
  // The server answers 404 when password-free demo accounts are switched off.
  return useQuery({ queryKey: ["demo-users"], queryFn: () => http<User[]>("/demo-users"), retry: false });
}

function useSession<T>(body: (input: T) => object) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => http<User>("/session", { method: "POST", body: body(input) }),
    onSuccess: (user) => {
      // Drop everything cached for the previous user before the next one looks.
      client.clear();
      client.setQueryData(["me"], user);
    },
  });
}

export const useSignIn = () => useSession((user_id: string) => ({ user_id }));

export const usePasswordSignIn = () => useSession((input: { email: string; password: string }) => input);

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { current: string; next: string }) =>
      http<void>("/session/password", { method: "POST", body: input }),
  });
}

export function useSignOut() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => http<void>("/session", { method: "DELETE" }),
    onSuccess: () => client.clear(),
  });
}
