import type { User } from "@/types/api";

// These only decide what the UI shows. The API checks every request again.
export const canManageModels = (user: User) => user.role !== "member";
export const isPlatformAdmin = (user: User) => user.role === "platform_admin";
