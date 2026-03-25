import { NextResponse } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";
import { enforceNotBanned } from "@/lib/checkBan";

const prisma = new PrismaClient();

// Create a new poll for a given post
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> } // postId
) {
  const resolvedParams = await params;
  const postId = Number(resolvedParams.id);

  // --- AUTH ---
  const userId = getUserId(req as any); // cast temporarily
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userBanCheck = await enforceNotBanned(userId);
    if (userBanCheck) return userBanCheck;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const currentRole = user.role;

    // --- VALIDATION ---
    if (isNaN(postId)) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const body = await req.json();
    const { question, options, deadline } = body;

    if (!question || !options || !Array.isArray(options) || options.length < 2 || !deadline) {
      return NextResponse.json(
        { error: "question, at least 2 options, and a deadline are required" },
        { status: 400 }
      );
    }

    // --- POST CHECK ---
    const post = await prisma.post.findUnique({
      where: { id: postId },
      include: { thread: true },
    });
    if (!post || (post.isHidden && currentRole !== Role.ADMIN)) {
      return NextResponse.json({ error: "Post not found or deleted" }, { status: 404 });
    }

    if (post.thread?.closesAt && new Date() > post.thread.closesAt) {
      return NextResponse.json({ error: "Cannot create poll: thread is closed" }, { status: 403 });
    }

    if (post.authorId !== userId) {
      return NextResponse.json({ error: "Unauthorized: only the post author can create a poll" }, { status: 403 });
    }

    const deadlineDate = new Date(deadline);
    if (isNaN(deadlineDate.getTime())) {
      return NextResponse.json({ error: "Invalid deadline date" }, { status: 400 });
    }

    // --- CREATE POLL ---
    const poll = await prisma.poll.create({
      data: {
        postId,
        question,
        deadline: deadlineDate,
        options: {
          create: options.map((text: string) => ({ text })),
        },
      },
      include: { options: true },
    });

    return NextResponse.json(poll, { status: 201 });
  } catch (error) {
    console.error("Error creating poll:", error);
    return NextResponse.json({ error: "Unable to create poll" }, { status: 500 });
  }
}