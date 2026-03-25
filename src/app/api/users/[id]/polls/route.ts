import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { hiddenFilter } from "@/lib/filters";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get all polls created by a specific user, excluding hidden posts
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
    const polls = await prisma.poll.findMany({
      where: {
        ...hiddenFilter(currentRole),
        post: {
          authorId: userId,
          ...hiddenFilter(currentRole),
        },
      },
      include: {
        post: {
          select: {
            id: true,
            threadId: true,
            parentId: true,
            createdAt: true,
          },
        },
        options: true,
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });

    const response = polls.map((poll) => ({
      id: poll.id,
      question: poll.question,
      createdAt: poll.createdAt,
      postId: poll.post.id,
      threadId: poll.post.threadId,
      parentPostId: poll.post.parentId,
      options: poll.options,
    }));

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("Error fetching user polls:", error);
    return NextResponse.json({ error: "Unable to fetch polls" }, { status: 500 });
  }
}