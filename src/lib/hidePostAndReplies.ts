import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Recursive function to soft-delete a post, its polls, and its replies
export async function hidePostAndReplies(postId: number) {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: { polls: true },
  });

  // Skip if post doesn't exist or is already hidden
  if (!post || post.isHidden) return;

  // Hide polls attached to this post
  if (post.polls.length > 0) {
    await prisma.poll.updateMany({
      where: { postId, isHidden: false },
      data: { isHidden: true },
    });
  }

  // Soft-delete the post itself safely
  await prisma.post.updateMany({
    where: { id: postId, isHidden: false },
    data: { isHidden: true },
  });

  // Fetch replies to this post
  const replies = await prisma.post.findMany({
    where: { parentId: postId, isHidden: false },
    select: { id: true },
  });

  // Recursively soft-delete all replies
  for (const reply of replies) {
    await hidePostAndReplies(reply.id);
  }
}