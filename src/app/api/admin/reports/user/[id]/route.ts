import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Admin API route to fetch all reports related to a specific user (by their ID).
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const requesterId = getUserId(req);

  // Must be logged in
  if (!requesterId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Must be admin
  const requester = await prisma.user.findUnique({
    where: { id: requesterId },
    select: { role: true },
  });

  if (!requester || requester.role !== Role.ADMIN) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const userId = Number(id);

    const url = new URL(req.url);
    const pageParam = url.searchParams.get("page");
    const limitParam = url.searchParams.get("limit");

    const page = pageParam ? parseInt(pageParam, 10) : 1;
    const limit = limitParam ? parseInt(limitParam, 10) : 20;
    const skip = (page - 1) * limit;

    if (isNaN(userId)) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Fetch all reports for this user's posts or threads
    const reports = await prisma.report.findMany({
      where: {
        OR: [
          { post: { authorId: userId } },
          { thread: { authorId: userId } },
        ],
      },
      include: {
        post: { include: { versions: true } },
        thread: { include: { posts: { include: { versions: true } } } },
        reporter: true,
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });

    // Format response
    const formattedReports = reports.map((r) => {
      const content = r.post
        ? r.post.versions[0]?.content ?? ""
        : r.thread?.posts?.[0]?.versions?.[0]?.content ?? "";

      return {
        id: r.id,
        type: r.post ? "post" : "thread",
        reason: r.reason,
        status: r.status,
        aiVerdict: r.aiVerdict,
        aiScore: r.aiScore,
        aiExplanation: r.aiExplanation,
        reportedAt: r.createdAt,
        reporter: r.reporter
          ? { id: r.reporter.id, username: r.reporter.username }
          : null,
        content,
      };
    });

    return NextResponse.json({ reports: formattedReports }, { status: 200 });
  } catch (error) {
    console.error("Error fetching user reports:", error);
    return NextResponse.json(
      { error: "Unable to fetch reports for user" },
      { status: 500 }
    );
  }
}