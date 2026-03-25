import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { enforceNotBanned } from "@/lib/checkBan";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Cast a vote in a poll
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const resolvedParams = await params;
  const pollId = Number(resolvedParams.id);

  if (isNaN(pollId)) {
    return NextResponse.json({ error: "Invalid poll ID" }, { status: 400 });
  }

  const body = await req.json();
  const { optionId } = body;

  if (!optionId) {
    return NextResponse.json(
      { error: "optionId is required" },
      { status: 400 }
    );
  }

  // Get authenticated user
  const authUserId = getUserId(req);
  if (!authUserId) {
    return NextResponse.json(
      { error: "Unauthorized: user must be logged in to vote" },
      { status: 401 }
    );
  }

  const banCheck = await enforceNotBanned(authUserId);
  if (banCheck) return banCheck;

  try {
    // Fetch user
    const user = await prisma.user.findUnique({ where: { id: authUserId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Fetch poll and its parent post
    const poll = await prisma.poll.findUnique({
      where: { id: pollId },
      include: { post: true },
    });

    if (!poll || (poll.post?.isHidden && user.role !== Role.ADMIN)) {
      return NextResponse.json({ error: "Poll not found or deleted" }, { status: 404 });
    }

    const now = new Date();
    if (poll.deadline < now) {
      return NextResponse.json({ error: "Poll has ended" }, { status: 403 });
    }

    // Check if option belongs to the poll
    const option = await prisma.pollOption.findUnique({ where: { id: optionId } });
    if (!option || option.pollId !== pollId) {
      return NextResponse.json({ error: "Invalid poll option" }, { status: 400 });
    }

    // Check if user already voted
    const existingVote = await prisma.vote.findFirst({
      where: { userId: authUserId, option: { pollId } },
    });

    if (existingVote) {
      // Update vote
      await prisma.vote.update({
        where: { id: existingVote.id },
        data: { optionId },
      });
      return NextResponse.json({ message: "Vote updated successfully" }, { status: 200 });
    } else {
      // Create new vote
      await prisma.vote.create({
        data: { userId: authUserId, pollId, optionId },
      });
      return NextResponse.json({ message: "Vote cast successfully" }, { status: 201 });
    }
  } catch (error) {
    console.error("Error voting in poll:", error);
    return NextResponse.json({ error: "Unable to vote" }, { status: 500 });
  }
}