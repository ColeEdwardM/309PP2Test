import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Edit a poll (only the author of the parent post can edit) 
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const resolvedParams = await params;
  const pollId = parseInt(resolvedParams.id, 10);

  if (isNaN(pollId)) {
    return NextResponse.json({ error: "Invalid poll ID" }, { status: 400 });
  }

  const body = await req.json();
  const { question, deadline } = body;

  if (!question && !deadline) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  // Optional auth
  const userId = getUserId(req);
  let user: { id: number; role: Role } | null = null;
  if (userId) {
    user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
  }

  try {
    const poll = await prisma.poll.findUnique({
      where: { id: pollId },
      include: {
        post: { select: { id: true, authorId: true, isHidden: true } },
      },
    });

    if (!poll) return NextResponse.json({ error: "Poll not found" }, { status: 404 });
    if (!poll.post) return NextResponse.json({ error: "Parent post not found" }, { status: 404 });

    // Visitors cannot edit polls
    if (!user) {
      return NextResponse.json({ error: "Authentication required to edit poll hidden poll" }, { status: 401 });
    }

    // Admins can edit hidden polls or polls attached to hidden posts
    if (poll.post.isHidden && user.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Cannot edit poll attached to a deleted post" }, { status: 403 });
    }
    if (poll.isHidden && user.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Cannot edit a deleted poll" }, { status: 403 });
    }

    // Normal users can only edit polls attached to their own posts
    if (poll.post.authorId !== user.id && user.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const updatedPoll = await prisma.poll.update({
      where: { id: pollId },
      data: {
        ...(question && { question }),
        ...(deadline && { deadline: new Date(deadline) }),
      },
    });

    return NextResponse.json(updatedPoll, { status: 200 });
  } catch (error) {
    console.error("Error editing poll:", error);
    return NextResponse.json({ error: "Unable to edit poll" }, { status: 500 });
  }
}


// Soft-delete a poll by marking it as hidden
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const resolvedParams = await params;
  const pollId = Number(resolvedParams.id);

  if (isNaN(pollId)) {
    return NextResponse.json({ error: "Invalid poll ID" }, { status: 400 });
  }

  // Get authenticated user ID
  const authUserId = getUserId(req);
  if (!authUserId) {
    return NextResponse.json({ error: "Unauthorized: missing auth" }, { status: 401 });
  }

  try {
    // Fetch the poll with the associated post
    const poll = await prisma.poll.findUnique({
      where: { id: pollId },
      include: {
        post: {
          select: { id: true, isHidden: true },
        },
      },
    });

    if (!poll) {
      return NextResponse.json({ error: "Poll not found" }, { status: 404 });
    }

    // Cannot delete poll if post is hidden
    if (poll.post.isHidden) {
      return NextResponse.json(
        { error: "Cannot delete poll attached to a deleted post" },
        { status: 403 }
      );
    }

    // Cannot delete poll if it is already hidden
    if (poll.isHidden) {
      return NextResponse.json(
        { error: "Cannot delete an already hidden poll" },
        { status: 403 }
      );
    }

    // Fetch authenticated user
    const user = await prisma.user.findUnique({ where: { id: authUserId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Only admins can delete polls
    if (user.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // Soft-delete the poll
    await prisma.poll.update({
      where: { id: pollId },
      data: { isHidden: true },
    });

    return NextResponse.json(
      { pollId, message: "Poll soft-deleted successfully" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error deleting poll:", error);
    return NextResponse.json({ error: "Unable to delete poll" }, { status: 500 });
  }
}