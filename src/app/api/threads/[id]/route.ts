import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { hidePostAndReplies } from "@/lib/hidePostAndReplies";
import { enforceNotBanned } from "@/lib/checkBan";
import { hiddenFilter } from "@/lib/filters";
import { computeSentiment } from "@/lib/computeSentiment";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get a thread by ID, including its posts and related match/team info
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> } 
) {
  const resolvedParams = await params;
  const threadId = parseInt(resolvedParams.id, 10);

  if (isNaN(threadId)) {
    return NextResponse.json({ error: "Invalid thread ID" }, { status: 400 });
  }

  // Determine current role based on optional auth
  let currentRole: Role = Role.USER;
  const userId = getUserId(req);

  if (userId) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (user?.role === Role.ADMIN) {
      currentRole = Role.ADMIN;
    }
  }

  try {
    const thread = await prisma.thread.findUnique({
      where: { id: threadId, ...hiddenFilter(currentRole) },
      include: {
        team: true,
        match: {
          include: { homeTeam: true, awayTeam: true },
        },
        posts: {
          where: { parentId: null, ...hiddenFilter(currentRole) },
          include: {
            versions: { orderBy: { createdAt: "desc" }, take: 1 },
            replies: {
              include: {
                versions: { orderBy: { createdAt: "desc" }, take: 1 },
                polls: { where: hiddenFilter(currentRole), include: { options: true } },
              },
            },
            polls: { where: hiddenFilter(currentRole), include: { options: true } },
          },
        },
        tags: true,
      },
    });

    if (!thread) {
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }

    const { homeSentiment, awaySentiment, totalSentiment } = computeSentiment(thread);

    const response = {
      id: thread.id,
      title: thread.title,
      authorId: thread.authorId,
      createdAt: thread.createdAt,
      opensAt: thread.opensAt,
      closesAt: thread.closesAt,
      isHidden: thread.isHidden,
      teamId: thread.teamId,
      team: thread.team?.name ?? null,
      matchId: thread.matchId,
      homeSentiment,
      awaySentiment,
      totalSentiment,
      match: thread.match
        ? {
            id: thread.match.id,
            homeTeam: thread.match.homeTeam?.name ?? null,
            awayTeam: thread.match.awayTeam?.name ?? null,
            startTime: thread.match.startTime,
            endTime: thread.match.endTime,
          }
        : null,
      tags: thread.tags.map((t) => t.name),
      posts: thread.posts.map((post) => ({
        id: post.id,
        authorId: post.authorId,
        threadId: post.threadId,
        createdAt: post.createdAt,
        isHidden: post.isHidden,
        content: post.versions[0]?.content ?? "",
        polls: post.polls.map((poll) => ({
          id: poll.id,
          question: poll.question,
          deadline: poll.deadline,
          options: poll.options.map((opt) => ({ id: opt.id, text: opt.text })),
        })),
        replies: post.replies.map((reply) => ({
          id: reply.id,
          authorId: reply.authorId,
          threadId: reply.threadId,
          parentId: reply.parentId,
          createdAt: reply.createdAt,
          isHidden: reply.isHidden,
          content: reply.versions[0]?.content ?? "",
          polls: reply.polls.map((poll) => ({
            id: poll.id,
            question: poll.question,
            deadline: poll.deadline,
            options: poll.options.map((opt) => ({ id: opt.id, text: opt.text })),
          })),
        })),
      })),
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("Error fetching thread:", error);
    return NextResponse.json({ error: "Unable to fetch thread" }, { status: 500 });
  }
}


// Edit a thread's title (only if the user is the author and the thread is open)
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const threadId = Number(id);

  if (isNaN(threadId)) {
    return NextResponse.json({ error: "Invalid thread ID" }, { status: 400 });
  }

  // Get authenticated user
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const body = await req.json();
  const { title } = body;
  if (!title || title.trim() === "") {
    return NextResponse.json({ error: "Title is required" }, { status: 400 });
  }

  // Check if user is banned
  const banCheck = await enforceNotBanned(userId);
  if (banCheck) return banCheck;

  const thread = await prisma.thread.findUnique({ where: { id: threadId } });
  if (!thread) {
    return NextResponse.json({ error: "Thread not found" }, { status: 404 });
  }

  if (thread.isHidden && user.role !== Role.ADMIN) {
    return NextResponse.json({ error: "Cannot edit a hidden thread" }, { status: 403 });
  }

  if (thread.authorId !== userId && user.role !== Role.ADMIN) {
    return NextResponse.json({ error: "Forbidden from editing other's threads" }, { status: 403 });
  }

  if (thread.closesAt && new Date() > thread.closesAt) {
    return NextResponse.json({ error: "Thread is closed and cannot be edited" }, { status: 400 });
  }

  const updatedThread = await prisma.thread.update({
    where: { id: threadId },
    data: { title },
  });

  return NextResponse.json(updatedThread, { status: 200 });
}



// Soft-delete a thread and all posts within it
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const threadId = Number(id);

  if (isNaN(threadId)) {
    return NextResponse.json({ error: "Invalid thread ID" }, { status: 400 });
  }

  // Get authenticated user
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Only allow soft-delete by admin
  if (user.role !== Role.ADMIN) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const thread = await prisma.thread.findUnique({
      where: { id: threadId },
      include: { posts: { select: { id: true } } },
    });

    if (!thread) {
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }

    if (thread.isHidden) {
      return NextResponse.json(
        { id: threadId, message: "Thread already deleted" },
        { status: 200 }
      );
    }

    // Hide all posts and replies recursively
    for (const post of thread.posts) {
      await hidePostAndReplies(post.id);
    }

    // Hide the thread itself
    await prisma.thread.update({
      where: { id: threadId },
      data: { isHidden: true },
    });

    return NextResponse.json(
      { id: threadId, message: "Thread and all posts deleted successfully" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error deleting thread:", error);
    return NextResponse.json(
      { error: "Unable to delete thread" },
      { status: 500 }
    );
  }
}