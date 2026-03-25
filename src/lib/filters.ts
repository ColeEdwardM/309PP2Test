import { Role } from "@prisma/client";

// This helper was written using ChatGPT with a prompt about making it easier to filter out hidden posts for regular users while allowing admins to see all posts. It returns an empty filter for admins and a filter that excludes hidden posts for regular users.
export function hiddenFilter(role?: Role | string) {
  if (role === "ADMIN" || role === Role.ADMIN) {
    return {}; // no filter, admin sees all
  }
  return { isHidden: false };
}