import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get the result of a poll
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const pollId = Number(id);

  if (isNaN(pollId)) {
    return NextResponse.json({ error: "Invalid poll ID" }, { status: 400 });
  }

  // Get authenticated user (optional)
  const authUserId = getUserId(req);
  let currentRole: Role = Role.USER;

  try {
    const poll = await prisma.poll.findUnique({
      where: { id: pollId },
      include: {
        post: true,
        options: { include: { votes: true } },
      },
    });

    if (!poll) {
      return NextResponse.json({ error: "Poll not found" }, { status: 404 });
    }

    // If there is an authenticated user, fetch role
    if (authUserId) {
      const user = await prisma.user.findUnique({
        where: { id: authUserId },
        select: { role: true },
      });

      if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }

      currentRole = user.role;
    }

    // If poll or its parent post is hidden, only admins can access
    if ((poll.isHidden || poll.post.isHidden) && currentRole !== Role.ADMIN) {
      return NextResponse.json({ error: "Poll not found" }, { status: 404 });
    }

    // Aggregate vote counts for each option
    const optionsWithVoteCounts = poll.options.map((opt) => ({
      id: opt.id,
      text: opt.text,
      voteCount: opt.votes.length,
    }));

    // Determine which option the authenticated user selected (if any)
    let userSelectedOptionId: number | null = null;
    if (authUserId) {
      const userVote = await prisma.vote.findFirst({
        where: {
          userId: authUserId,
          optionId: { in: poll.options.map((o) => o.id) },
        },
      });
      if (userVote) userSelectedOptionId = userVote.optionId;
    }

    // Compute whether poll is closed based on deadline
    const now = new Date();
    const isClosed = now > poll.deadline;

    return NextResponse.json(
      {
        id: poll.id,
        question: poll.question,
        deadline: poll.deadline,
        isClosed,
        options: optionsWithVoteCounts,
        userSelectedOptionId,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching poll results:", error);
    return NextResponse.json({ error: "Unable to fetch poll results" }, { status: 500 });
  }
}