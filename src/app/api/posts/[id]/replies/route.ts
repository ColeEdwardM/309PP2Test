import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { hiddenFilter } from "@/lib/filters"; 
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get all direct replies to a specific post, including authors, content, and polls
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const postId = Number(id);

  if (isNaN(postId)) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  // Determine role based on optional auth
  let currentRole: Role = Role.USER;
  const authUserId = getUserId(req);
  if (authUserId) {
    const user = await prisma.user.findUnique({ where: { id: authUserId } });
    if (user?.role === Role.ADMIN) {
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
      where: { parentId: postId, ...hiddenFilter(currentRole) },
      include: {
        author: true,
        versions: { orderBy: { createdAt: "desc" }, take: 1 },
        polls: { where: hiddenFilter(currentRole), include: { options: true } },
        replies: {
          where: hiddenFilter(currentRole),
          include: {
            author: true,
            versions: { orderBy: { createdAt: "desc" }, take: 1 },
            polls: { where: hiddenFilter(currentRole), include: { options: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
      skip,
      take: limit,
    });

    const response = replies.map((reply) => ({
      id: reply.id,
      threadId: reply.threadId,
      parentId: reply.parentId,
      authorId: reply.authorId,
      author: reply.author.email,
      createdAt: reply.createdAt,
      isHidden: reply.isHidden,
      content: reply.versions[0]?.content ?? "",
      polls: reply.polls.map((poll) => ({
        id: poll.id,
        question: poll.question,
        deadline: poll.deadline,
        options: poll.options.map((opt) => ({ id: opt.id, text: opt.text })),
      })),
      replies: reply.replies.map((r) => ({
        id: r.id,
        parentId: r.parentId,
        authorId: r.authorId,
        author: r.author.email,
        createdAt: r.createdAt,
        isHidden: r.isHidden,
        content: r.versions[0]?.content ?? "",
        polls: r.polls.map((poll) => ({
          id: poll.id,
          question: poll.question,
          deadline: poll.deadline,
          options: poll.options.map((opt) => ({ id: opt.id, text: opt.text })),
        })),
      })),
    }));

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("Error fetching replies:", error);
    return NextResponse.json({ error: "Unable to fetch replies" }, { status: 500 });
  }
}