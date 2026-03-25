import { NextResponse, NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { postVerdict, threadVerdict } from "../../../lib/verdict";
import { getUserId } from "@/lib/auth";
import { enforceNotBanned } from "@/lib/checkBan";

const prisma = new PrismaClient();

// Allow users to report inappropriate content in threads or posts. Reports will be reviewed by admins.
export async function POST(req: NextRequest) {
  try {
    // Get authenticated user
    const reporterId = getUserId(req);
    if (!reporterId) {
      return NextResponse.json(
        { error: "Unauthorized: must be logged in to report" },
        { status: 401 }
      );
    }

    // Check if user is banned
    const banCheck = await enforceNotBanned(reporterId);
    if (banCheck) return banCheck;

    const body = await req.json();
    const { postId, threadId, reason } = body;

    // Basic validation
    if (!reason || (!postId && !threadId) || (postId && threadId)) {
      return NextResponse.json(
        { error: "Provide reason and either postId or threadId" },
        { status: 400 }
      );
    }

    // Check target exists and is not already hidden
    let predictedVerdict: any;
    if (postId) {
      const post = await prisma.post.findUnique({ where: { id: postId } });
      if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });
      if (post.isHidden) return NextResponse.json({ error: "Post is already hidden" }, { status: 400 });
      predictedVerdict = await postVerdict(postId);
    }

    if (threadId) {
      const thread = await prisma.thread.findUnique({ where: { id: threadId } });
      if (!thread) return NextResponse.json({ error: "Thread not found" }, { status: 404 });
      if (thread.isHidden) return NextResponse.json({ error: "Thread is already hidden" }, { status: 400 });
      predictedVerdict = await threadVerdict(threadId);
    }

    // Prevent duplicate report by same user for same content
    const existingReport = await prisma.report.findFirst({
      where: {
        reporterId,
        postId: postId ?? undefined,
        threadId: threadId ?? undefined,
      },
    });

    if (existingReport) {
      return NextResponse.json({ message: "You have already reported this content" }, { status: 200 });
    }

    // Create the report
    const reportData = { reporterId, postId, threadId, reason };
    Object.assign(reportData, predictedVerdict);

    const report = await prisma.report.create({ data: reportData });

    return NextResponse.json(report, { status: 201 });
  } catch (error) {
    console.error("Error creating report:", error);
    return NextResponse.json({ error: "Unable to create report" }, { status: 500 });
  }
}