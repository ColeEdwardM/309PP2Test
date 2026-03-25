import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { hiddenFilter } from "@/lib/filters";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get all replies by a specific user
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const userId = Number(id);

  if (isNaN(userId)) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  // Determine current role from optional auth
  let currentRole: Role = Role.USER;
  const authUserId = getUserId(req);
  if (authUserId) {
    const authUser = await prisma.user.findUnique({ where: { id: authUserId } });
    if (authUser?.role === Role.ADMIN) {
      currentRole = Role.ADMIN;
    }
  }

  const url = new URL(req.url);
  const pageParam = url.searchParams.get("page");
  const limitParam = url.searchParams.get("limit");
  const page = pageParam ? parseInt(pageParam, 10) : 1;
  const limit = limitParam ? parseInt(limitParam, 10) : 20;
  const skip = (page - 1) * limit;

  try {
    const replies = await prisma.post.findMany({
      where: {
        authorId: userId,
        parentId: { not: null }, // Replies only
        ...hiddenFilter(currentRole),
      },
      include: {
        thread: {
          select: { id: true, title: true, closesAt: true },
        },
        parent: {
          select: { id: true, versions: { orderBy: { createdAt: "desc" }, take: 1 } },
        },
        versions: { orderBy: { createdAt: "desc" }, take: 1 },
        polls: {
          where: hiddenFilter(currentRole),
          include: { options: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });

    const response = replies.map((reply) => ({
      id: reply.id,
      threadId: reply.threadId,
      threadTitle: reply.thread?.title ?? null,
      parentPostId: reply.parentId,
      parentContent: reply.parent?.versions[0]?.content ?? null,
      createdAt: reply.createdAt,
      isHidden: reply.isHidden,
      content: reply.versions[0]?.content ?? "",
      polls: reply.polls.map((poll) => ({
        id: poll.id,
        question: poll.question,
        createdAt: poll.createdAt,
        options: poll.options.map((opt) => ({ id: opt.id, text: opt.text })),
      })),
    }));

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("Error fetching user replies:", error);
    return NextResponse.json({ error: "Unable to fetch replies" }, { status: 500 });
  }
}