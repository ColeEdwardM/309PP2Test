import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Recursive function to hard-delete a post, its polls, and its replies
export async function hardDeletePostAndReplies(postId: number) {
  // Fetch the post along with polls
  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: { polls: true },
  });

  if (!post) return;

  await prisma.report.deleteMany({
    where: { postId },
  });

  for (const poll of post.polls) {
    // Delete all votes for poll options first
    await prisma.vote.deleteMany({
      where: { option: { pollId: poll.id } },
    });

    // Delete all poll options
    await prisma.pollOption.deleteMany({
      where: { pollId: poll.id },
    });

    // Delete the poll itself
    await prisma.poll.delete({ where: { id: poll.id } });
  }

  // Recursively delete all replies to this post
  const replies = await prisma.post.findMany({
    where: { parentId: postId },
    select: { id: true },
  });
  for (const reply of replies) {
    await hardDeletePostAndReplies(reply.id);
  }

  // Delete all post versions
  await prisma.postVersion.deleteMany({ where: { postId } });

  // Delete the post itself
  await prisma.post.delete({ where: { id: postId } });
}