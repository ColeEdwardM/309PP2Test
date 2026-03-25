import { NextResponse } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { hardDeletePostAndReplies } from "@/lib/hardDeletePostAndReplies";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Hard-delete a thread and all posts/replies/polls
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const resolvedParams = await params;
  const threadId = Number(resolvedParams.id);

  if (isNaN(threadId)) {
    return NextResponse.json({ error: "Invalid thread ID" }, { status: 400 });
  }

  // --- AUTH ---
  const userId = getUserId(req as any); // cast to NextRequest temporarily
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Fetch the user
    const deleter = await prisma.user.findUnique({ where: { id: userId } });
    if (!deleter) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Fetch the thread
    const thread = await prisma.thread.findUnique({ where: { id: threadId } });
    if (!thread) {
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }

    // Only allow deletion if user is the author OR an admin
    if (thread.authorId !== userId && deleter.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // Fetch all top-level posts
    const posts = await prisma.post.findMany({ where: { threadId }, select: { id: true } });

    // Delete associated reports
    await prisma.report.deleteMany({ where: { threadId } });

    // Hard-delete each post and its replies/polls
    for (const post of posts) {
      await hardDeletePostAndReplies(post.id);
    }

    // Finally, delete the thread itself
    await prisma.thread.delete({ where: { id: threadId } });

    return NextResponse.json(
      { id: threadId, message: "Thread and all posts/polls deleted permanently" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error hard-deleting thread:", error);
    return NextResponse.json({ error: "Unable to hard-delete thread" }, { status: 500 });
  }
}