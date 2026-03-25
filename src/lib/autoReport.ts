import { PrismaClient } from "@prisma/client";
import { postVerdict, threadVerdict } from './verdict';

const prisma = new PrismaClient();

// Cache system user id to avoid repeated DB lookups
let systemUserId: number | null = null;

async function getSystemUserId() {
  if (systemUserId !== null) return systemUserId;

  const systemUser = await prisma.user.findUnique({
    where: { email: "system@sportsdeck.com" }
  });

  if (!systemUser) {
    throw new Error("System user not found");
  }

  systemUserId = systemUser.id;
  return systemUserId;
}

// Checks a post or thread for AI-flagged content and creates a report if necessary.
export async function autoReportContent({
  postId,
  threadId,
  content,
}: {
  postId?: number;
  threadId?: number;
  content: string;
}) {
  const postOrThreadId = postId || threadId;// need this to avoid typescript error
  if (!postOrThreadId || !content) {
    throw new Error("Must provide either postId or threadId, and content");
  }

  const predictedVerdict = await (postOrThreadId === postId ? postVerdict : threadVerdict)(postOrThreadId);
  // Only create a report if AI flagged something
  if (predictedVerdict.aiVerdict !== 'FLAGGED')
    return null;


  const reporterId = await getSystemUserId();


  const report = await prisma.report.create({
    data: {
      reporterId, // system-generated report
      postId: postId ?? undefined,
      threadId: threadId ?? undefined,
      reason: "Automatically flagged by system",
      aiVerdict: predictedVerdict.aiVerdict,
      aiScore: predictedVerdict.aiScore,
      aiExplanation: predictedVerdict.aiExplanation,
      status: "PENDING",
    },
  });

  return report;
}