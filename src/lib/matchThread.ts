import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function getSystemUser() {
  const user = await prisma.user.findUnique({
    where: { email: "system@sportsdeck.com" },
  });

  if (!user) {
    throw new Error("System user not found");
  }

  return user;
}

export async function createMatchThread(matchId: number) {
  // Check if thread already exists
  const existing = await prisma.thread.findFirst({
    where: { matchId },
  });

  if (existing) return existing;

  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { homeTeam: true, awayTeam: true },
  });

  if (!match) return null;

  const now = new Date();

  // Do NOT create thread for already finished matches
  if (match.endTime && match.endTime < now) {
    return null;
  }

  const opensAt = new Date(match.startTime);
  opensAt.setDate(opensAt.getDate() - 14);

  const closesAt = new Date(match.endTime ?? match.startTime);
  closesAt.setDate(closesAt.getDate() + 14);

  const systemUser = await getSystemUser();

  return prisma.thread.create({
    data: {
      title: `Discussion Thread for ${match.homeTeam.name} vs ${match.awayTeam.name}`,
      matchId: match.id,
      authorId: systemUser.id,
      opensAt,
      closesAt,
      posts: {
        create: [
          {
            authorId: systemUser.id,
            versions: {
              create: [{ content: "Welcome to the discussion!" }],
            },
          },
        ],
      },
    },
  });
}