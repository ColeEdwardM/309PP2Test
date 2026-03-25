import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { hardDeletePostAndReplies } from "@/lib/hardDeletePostAndReplies";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// hard delete a post, its polls, and all replies (admin or author only)
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const postId = Number(id);

  if (isNaN(postId)) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  // Get authenticated user from JWT
  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const post = await prisma.post.findUnique({ where: { id: postId } });
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    // Fetch the user attempting deletion
    const deleter = await prisma.user.findUnique({ where: { id: userId } });
    if (!deleter) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Only allow deletion if user is the author OR an admin
    if (post.authorId !== userId && deleter.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    await hardDeletePostAndReplies(postId);

    return NextResponse.json(
      { id: postId, message: "Post, polls, and all replies permanently deleted" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error hard deleting post:", error);
    return NextResponse.json({ error: "Unable to hard delete post" }, { status: 500 });
  }
}