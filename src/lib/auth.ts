import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

 // Extract user ID from the Authorization header token.
 // Returns null if missing or invalid.
export function getUserId(request: NextRequest): number | null {
  const authHeader = request.headers.get("authorization");
  const token = authHeader?.split(" ")[1];
  if (!token) return null;

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!) as { userId: number };
    return payload.userId;
  } catch {
    return null;
  }
}

 // Throws if user is not authenticated.
 // Returns the user ID otherwise.
export async function requireUserId(request: NextRequest): Promise<number> {
  const userId = getUserId(request);
  if (!userId) throw new Error("Unauthorized");
  return userId;
}

 // Fetches full user record for the authenticated request.
 // Throws if user is missing or unauthorized.
export async function getUser(request: NextRequest) {
  const userId = await requireUserId(request);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("Unauthorized");
  return user;
}


 // Checks if the authenticated user has a specific role.
 // i.e. await requireRole(request, "ADMIN")
export async function requireRole(request: NextRequest, role: string) {
  const user = await getUser(request);
  if (user.role !== role) throw new Error("Forbidden");
  return user;
}