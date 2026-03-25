import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { hiddenFilter } from "@/lib/filters";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get all top-level posts by a specific user, including thread info, latest version, and polls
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
    const posts = await prisma.post.findMany({
      where: {
        authorId: userId,
        parentId: null, // Only top-level posts
        ...hiddenFilter(currentRole),
      },
      include: {
        thread: {
          select: {
            id: true,
            title: true,
            closesAt: true,
          },
        },
        versions: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        polls: {
          where: hiddenFilter(currentRole),
          include: { options: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });

    const response = posts.map((post) => ({
      id: post.id,
      threadId: post.threadId,
      threadTitle: post.thread?.title ?? null,
      threadClosesAt: post.thread?.closesAt ?? null,
      createdAt: post.createdAt,
      isHidden: post.isHidden,
      content: post.versions[0]?.content ?? "",
      polls: post.polls.map((poll) => ({
        id: poll.id,
        question: poll.question,
        deadline: poll.deadline,
        options: poll.options.map((opt) => ({ id: opt.id, text: opt.text })),
      })),
    }));

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("Error fetching user posts:", error);
    return NextResponse.json({ error: "Unable to fetch posts" }, { status: 500 });
  }
}