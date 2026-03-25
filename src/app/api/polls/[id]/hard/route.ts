import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Hard delete a poll and its associated options and votes
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const pollId = Number(id);

  if (isNaN(pollId)) {
    return NextResponse.json({ error: "Invalid poll ID" }, { status: 400 });
  }

  // Get authenticated user from JWT
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    // Fetch poll and ensure it exists
    const poll = await prisma.poll.findUnique({
      where: { id: pollId },
      include: {
        post: { select: { authorId: true, isHidden: true } }, // poll creator and post status
      },
    });

    if (!poll) {
      return NextResponse.json({ error: "Poll not found" }, { status: 404 });
    }

    if (!poll.post) {
      return NextResponse.json({ error: "Parent post not found" }, { status: 404 });
    }

    // Fetch the user attempting deletion
    const deleter = await prisma.user.findUnique({ where: { id: userId } });
    if (!deleter) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Only allow deletion if user is the post author or an admin
    if (poll.post.authorId !== userId && deleter.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // Delete associated votes and poll options
    await prisma.vote.deleteMany({ where: { option: { pollId } } });
    await prisma.pollOption.deleteMany({ where: { pollId } });

    // Delete the poll itself
    await prisma.poll.delete({ where: { id: pollId } });

    return NextResponse.json(
      { id: pollId, message: "Poll hard-deleted successfully" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error hard deleting poll:", error);
    return NextResponse.json({ error: "Unable to hard delete poll" }, { status: 500 });
  }
}