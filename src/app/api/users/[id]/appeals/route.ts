import { NextResponse, NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// User submits a ban appeal
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const resolvedParams = await params;
    const targetUserId = Number(resolvedParams.id);

    if (isNaN(targetUserId) || targetUserId <= 0) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // ✅ Get logged-in user ID from auth
    const loggedInUserId = getUserId(req);
    if (!loggedInUserId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // ✅ Ensure users can only submit appeals for themselves
    if (loggedInUserId !== targetUserId) {
      return NextResponse.json(
        { error: "You can only submit an appeal for yourself" },
        { status: 403 }
      );
    }

    const body = await req.json();
    if (!body || typeof body.reason !== "string" || body.reason.trim().length === 0) {
      return NextResponse.json({ error: "Appeal reason must be a non-empty string" }, { status: 400 });
    }

    const reason = body.reason.trim();

    // Fetch the user
    const user = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!user.isBanned) {
      return NextResponse.json({ error: "User is not banned, no appeal needed" }, { status: 400 });
    }

    // Check for existing pending appeal
    const existingAppeal = await prisma.appeal.findFirst({
      where: { userId: targetUserId, status: "PENDING" },
    });

    if (existingAppeal) {
      return NextResponse.json({ error: "You already have a pending appeal" }, { status: 400 });
    }

    // Create new appeal
    const appeal = await prisma.appeal.create({
      data: {
        userId: targetUserId,
        reason,
        status: "PENDING",
      },
    });

    return NextResponse.json({ message: "Appeal submitted successfully", appeal }, { status: 201 });
  } catch (error) {
    console.error("Error submitting appeal:", error);
    return NextResponse.json({ error: "Unable to submit appeal" }, { status: 500 });
  }
}