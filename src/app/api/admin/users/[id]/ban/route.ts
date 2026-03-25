import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Admin API route to ban a user by their ID.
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

    // Get admin from JWT
    const adminId = getUserId(req);
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Fetch admin from DB
    const admin = await prisma.user.findUnique({ where: { id: adminId } });
    if (!admin || admin.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Unauthorized: not an admin" }, { status: 403 });
    }

    const body = await req.json();
    const { reason } = body;

    if (!reason || typeof reason !== "string" || reason.trim().length === 0) {
      return NextResponse.json(
        { error: "Ban reason must be a non-empty string" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (user.isBanned) {
      return NextResponse.json({ message: "User is already banned" }, { status: 202 });
    }

    // Perform ban
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        isBanned: true,
        bannedAt: new Date(),
        banReason: reason,
        // banned admins are demoted
        role: user.role === Role.ADMIN ? Role.USER : user.role,
      },
    });

    return NextResponse.json(
      { message: "User banned", updatedUser },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error banning user:", error);
    return NextResponse.json(
      { error: "Unable to ban user" },
      { status: 500 }
    );
  }
}