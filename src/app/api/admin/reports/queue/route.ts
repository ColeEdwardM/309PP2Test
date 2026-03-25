import { NextRequest, NextResponse } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get a queue of reported content for admins to review
export async function GET(req: NextRequest) {
  const url = new URL(req.url);

  const pageParam = url.searchParams.get("page");
  const limitParam = url.searchParams.get("limit");

  const page = pageParam ? parseInt(pageParam, 10) : 1;
  const limit = limitParam ? parseInt(limitParam, 10) : 20;
  const skip = (page - 1) * limit;

  //Require logged-in user
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized: login required" },
      { status: 401 }
    );
  }

  // Check user role
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (user.role !== Role.ADMIN) {
    return NextResponse.json(
      { error: "Forbidden: admin access required" },
      { status: 403 }
    );
  }

  try {
    const reports = await prisma.report.findMany({
      where: { status: "PENDING" },
      select: {
        id: true,
        postId: true,
        reason: true,
        reporterId: true,
        threadId: true,
        aiVerdict: true,
        aiScore: true,
      },
    });

    // Group reports by content
    const grouped = new Map();

    for (const report of reports) {
      const key = report.postId
        ? `POST-${report.postId}`
        : `THREAD-${report.threadId}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          contentType: report.postId ? "POST" : "THREAD",
          contentId: report.postId ?? report.threadId,
          aiVerdict: report.aiVerdict,
          aiScore: report.aiScore,
          reportCount: 0,
          reasons: [],
          reporterIds: [],
          reportIds: [],
        });
      }

      const item = grouped.get(key);

      item.reportCount += 1;
      item.reasons.push(report.reason);
      item.reporterIds.push(report.reporterId);
      item.reportIds.push(report.id);
    }

    const queue = Array.from(grouped.values());

    // Custom verdict priority
    const verdictPriority: Record<string, number> = {
      FLAGGED: 1,
      REVIEW: 2,
      SAFE: 3,
    };

    //unknown verdicts treated as high severity
    function getVerdictPriority(verdict: string | null) {
      if (!verdict) return 2;
      if (verdictPriority[verdict] !== undefined) {
        return verdictPriority[verdict];
      }
      return 1;
    }

    queue.sort((a, b) => {
      const verdictDiff =
        getVerdictPriority(a.aiVerdict) -
        getVerdictPriority(b.aiVerdict);

      if (verdictDiff !== 0) return verdictDiff;
      return b.reportCount - a.reportCount;
    });

    const paginatedQueue = queue.slice(skip, skip + limit);

    return NextResponse.json(paginatedQueue);
  } catch (error) {
    console.error("Error fetching moderation queue:", error);
    return NextResponse.json(
      { error: "Failed to fetch moderation queue" },
      { status: 500 }
    );
  }
}