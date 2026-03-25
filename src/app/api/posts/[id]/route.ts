import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { hidePostAndReplies } from "@/lib/hidePostAndReplies";
import { enforceNotBanned } from "@/lib/checkBan";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Edit a post and create a new version
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const resolvedParams = await params;
  const postId = parseInt(resolvedParams.id, 10);

  if (isNaN(postId)) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  const body = await req.json();
  const { content } = body;

  if (!content || content.trim() === "") {
    return NextResponse.json({ error: "Content is required" }, { status: 400 });
  }

  // Optional auth
  const userId = getUserId(req);
  let user: { id: number; role: Role } | null = null;
  if (userId) {
    user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Ban check
    const banCheck = await enforceNotBanned(userId);
    if (banCheck) return banCheck;
  }

  try {
    // Fetch post with its thread
    const post = await prisma.post.findUnique({
      where: { id: postId },
      include: { thread: true },
    });
    if (!post) {
      return NextResponse.json({ error: "Post not found or deleted" }, { status: 404 });
    }

    // If post is hidden, only admins can edit
    if (post.isHidden && (!user || user.role !== Role.ADMIN)) {
      return NextResponse.json({ error: "Cannot edit a hidden post" }, { status: 403 });
    }

    // If user is logged in, ensure they are owner or admin
    if (user && post.authorId !== user.id && user.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Unauthorized: not the owner of this post" }, { status: 403 });
    }

    // If no user is logged in (visitor), they cannot edit
    if (!user) {
      return NextResponse.json({ error: "Authentication required to edit post" }, { status: 401 });
    }

    // Check if thread is closed
    if (post.thread?.closesAt && new Date() > post.thread.closesAt) {
      return NextResponse.json({ error: "Thread is closed. Posts cannot be edited." }, { status: 400 });
    }

    // Create new post version
    const version = await prisma.postVersion.create({
      data: {
        postId,
        content,
      },
    });

    return NextResponse.json(
      {
        postId,
        versionId: version.id,
        content: version.content,
        createdAt: version.createdAt,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error editing post:", error);
    return NextResponse.json({ error: "Unable to edit post" }, { status: 500 });
  }
}


// Soft-delete a post endpoint
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const postId = Number(id);

  if (isNaN(postId)) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  // Get authenticated user ID
  const authUserId = getUserId(req);
  if (!authUserId) {
    return NextResponse.json({ error: "Unauthorized: missing auth" }, { status: 401 });
  }

  try {
    const post = await prisma.post.findUnique({ where: { id: postId } });
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    // Fetch the authenticated user
    const user = await prisma.user.findUnique({ where: { id: authUserId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Only allow soft delete by admin
    if (user.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (post.isHidden) {
      return NextResponse.json(
        { id: postId, message: "Post and all replies already deleted" },
        { status: 200 }
      );
    }

    // Hide post and all replies/polls
    await hidePostAndReplies(postId);

    return NextResponse.json(
      { id: postId, message: "Post, polls, and all replies deleted successfully" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error deleting post:", error);
    return NextResponse.json({ error: "Unable to delete post" }, { status: 500 });
  }
}