import { NextResponse } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { hidePostAndReplies } from "@/lib/hidePostAndReplies";
import { getUserId } from "@/lib/auth";
import { NextRequest } from "next/server";

const prisma = new PrismaClient();

// admin can approve a report and hide the associated content (post or thread)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

  const { id } = await params;
  const reportId = Number(id);

  if (isNaN(reportId)) {
    return NextResponse.json({ error: "Invalid report ID" }, { status: 400 });
  }

  try {
    // Fetch the report
    const report = await prisma.report.findUnique({
      where: { id: reportId },
    });

    if (!report) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    // Determine content type
    const contentWhere: any = {};
    if (report.postId) contentWhere.postId = report.postId;
    if (report.threadId) contentWhere.threadId = report.threadId;

    // Approve all reports for this content
    const updatedReports = await prisma.report.updateMany({
      where: { ...contentWhere, status: "PENDING" },
      data: { status: "APPROVED" },
    });

    // Soft-delete the content
    if (report.postId) {
      await hidePostAndReplies(report.postId);
    } else if (report.threadId) {
      const thread = await prisma.thread.findUnique({
        where: { id: report.threadId },
        include: { posts: { select: { id: true } } },
      });

      if (!thread) {
        return NextResponse.json({ error: "Thread not found" }, { status: 404 });
      }

      // Hide all posts and replies recursively
      for (const post of thread.posts) {
        await hidePostAndReplies(post.id);
      }

      // Hide the thread itself
      await prisma.thread.update({
        where: { id: report.threadId },
        data: { isHidden: true },
      });
    }

    return NextResponse.json({
      message: `Report approved. ${updatedReports.count} report(s) updated, content hidden.`,
    });
  } catch (error) {
    console.error("Error approving report:", error);
    return NextResponse.json(
      { error: "Failed to approve report" },
      { status: 500 }
    );
  }
}