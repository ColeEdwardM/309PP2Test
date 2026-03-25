import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Handle an appeal with specific id (approve or reject)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = getUserId(req);

  // Must be logged in
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Must be admin
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (!user || user.role !== Role.ADMIN) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const resolvedParams = await params;
    const appealId = Number(resolvedParams.id);

    if (isNaN(appealId) || appealId <= 0) {
      return NextResponse.json({ error: "Invalid appeal ID" }, { status: 400 });
    }

    const body = await req.json();
    const action = body?.action?.toLowerCase();

    if (!["approve", "reject"].includes(action)) {
      return NextResponse.json(
        { error: "Action must be 'approve' or 'reject'" },
        { status: 400 }
      );
    }

    // Fetch the appeal
    const appeal = await prisma.appeal.findUnique({
      where: { id: appealId },
      include: { user: true },
    });

    if (!appeal) {
      return NextResponse.json({ error: "Appeal not found" }, { status: 404 });
    }

    if (appeal.status !== "PENDING") {
      return NextResponse.json(
        { error: "Appeal is no longer pending" },
        { status: 400 }
      );
    }

    // Update appeal status
    const updatedAppeal = await prisma.appeal.update({
      where: { id: appealId },
      data: {
        status: action === "approve" ? "APPROVED" : "REJECTED",
      },
    });

    // If approved, lift the user's ban
    if (action === "approve") {
      await prisma.user.update({
        where: { id: appeal.userId },
        data: {
          isBanned: false,
          bannedAt: null,
          banReason: null,
        },
      });
    }

    return NextResponse.json(
      {
        message: `Appeal ${action}d successfully`,
        appeal: updatedAppeal,
        userId: appeal.userId,
        banLifted: action === "approve",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error reviewing appeal:", error);
    return NextResponse.json(
      { error: "Unable to process appeal" },
      { status: 500 }
    );
  }
}