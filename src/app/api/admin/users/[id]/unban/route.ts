import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { enforceNotBanned } from "@/lib/checkBan";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Unban a user (admin only)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const userId = Number(id);

    if (isNaN(userId)) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // Get admin identity from JWT
    const adminId = getUserId(req);
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Ensure admin is not banned
    const banCheck = await enforceNotBanned(adminId);
    if (banCheck) return banCheck;

    // Fetch admin from DB and verify role
    const admin = await prisma.user.findUnique({ where: { id: adminId } });
    if (!admin || admin.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Unauthorized: not an admin" }, { status: 403 });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!user.isBanned) {
      return NextResponse.json(
        { error: "User is not currently banned" },
        { status: 400 }
      );
    }

    // Prevent admin from unbanning themselves
    if (userId === adminId) {
      return NextResponse.json(
        { error: "Admins cannot unban themselves" },
        { status: 400 }
      );
    }

    // Perform unban
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        isBanned: false,
        bannedAt: null,
        banReason: null,
      },
    });

    return NextResponse.json(
      { message: "User unbanned", updatedUser },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error unbanning user:", error);
    return NextResponse.json(
      { error: "Unable to unban user" },
      { status: 500 }
    );
  }
}