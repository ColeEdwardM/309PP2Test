import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Dismiss all pending reports for a specific post or thread
export async function PATCH(req: NextRequest) {
  const userId = getUserId(req);

  // Must be logged in
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Fetch user and verify admin role
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (!user || user.role !== Role.ADMIN) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const url = new URL(req.url);
    const postId = url.searchParams.get("postId");
    const threadId = url.searchParams.get("threadId");

    if (!postId && !threadId) {
      return NextResponse.json(
        { error: "Must provide postId or threadId" },
        { status: 400 }
      );
    }

    if (postId && threadId) {
      return NextResponse.json(
        { error: "Must provide only postId OR threadId (not both)" },
        { status: 400 }
      );
    }

    const whereClause: any = { status: "PENDING" };
    if (postId) whereClause.postId = Number(postId);
    if (threadId) whereClause.threadId = Number(threadId);

    const updatedReports = await prisma.report.updateMany({
      where: whereClause,
      data: { status: "DISMISSED" },
    });

    if (updatedReports.count === 0) {
      return NextResponse.json(
        { message: "No pending reports found for the given postId or threadId" },
        { status: 202 }
      );
    }

    return NextResponse.json({
      message: `${updatedReports.count} report(s) dismissed successfully`,
    });
  } catch (error) {
    console.error("Error dismissing reports:", error);
    return NextResponse.json(
      { error: "Failed to dismiss reports" },
      { status: 500 }
    );
  }
}