import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { autoReportContent } from "@/lib/autoReport";
import { enforceNotBanned } from "@/lib/checkBan";
import { hiddenFilter } from "@/lib/filters";
import { computeSentiment } from "@/lib/computeSentiment";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get a list of threads with their latest post content (filtering by title, authorId, tag, or team)
export async function GET(req: NextRequest) {
  const url = new URL(req.url);

  // Attempt to get user ID from optional auth header
  const userId = getUserId(req);
  let currentRole: Role = Role.USER;

  if (userId) {
    // Fetch user role
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (user?.role === Role.ADMIN) {
      currentRole = Role.ADMIN;
    }
  }

  // Query parameters
  const title = url.searchParams.get("title") || undefined;
  const authorIdParam = url.searchParams.get("authorId");
  const tag = url.searchParams.get("tag") || undefined;
  const teamIdParam = url.searchParams.get("teamId");

  const pageParam = url.searchParams.get("page");
  const limitParam = url.searchParams.get("limit");

  const page = pageParam ? parseInt(pageParam, 10) : 1;
  const limit = limitParam ? parseInt(limitParam, 10) : 20;
  const skip = (page - 1) * limit;

  const teamId = teamIdParam ? parseInt(teamIdParam, 10) : undefined;
  const authorId = authorIdParam ? parseInt(authorIdParam, 10) : undefined;

  try {
    const threads = await prisma.thread.findMany({
      where: {
        AND: [
          title ? { title: { contains: title } } : {},
          authorId ? { authorId } : {},
          hiddenFilter(currentRole),
          tag
            ? {
                tags: {
                  some: {
                    name: tag,
                  },
                },
              }
            : {},
          teamId !== undefined ? { teamId } : {},
        ],
      },
      include: {
        team: true,
        match: { include: { homeTeam: true, awayTeam: true } },
        posts: {
          where: { parentId: null, ...hiddenFilter(currentRole) },
          include: {
            versions: { orderBy: { createdAt: "desc" }, take: 1 },
            replies: {
              include: {
                versions: { orderBy: { createdAt: "desc" }, take: 1 },
                polls: { where: hiddenFilter(currentRole), include: { options: true } },
              },
            },
            polls: { where: hiddenFilter(currentRole), include: { options: true } },
          },
        },
        tags: true,
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });

    const response = threads.map((thread) => {
      const { homeSentiment, awaySentiment, totalSentiment } = computeSentiment(thread);
      return {
        id: thread.id,
        title: thread.title,
        authorId: thread.authorId,
        createdAt: thread.createdAt,
        opensAt: thread.opensAt,
        closesAt: thread.closesAt,
        isHidden: thread.isHidden,
        teamId: thread.teamId,
        team: thread.team?.name ?? null,
        matchId: thread.matchId,
        homeSentiment,
        awaySentiment,
        totalSentiment,
        match: thread.match
          ? {
              id: thread.match.id,
              homeTeam: thread.match.homeTeam?.name ?? null,
              awayTeam: thread.match.awayTeam?.name ?? null,
              startTime: thread.match.startTime,
              endTime: thread.match.endTime,
            }
          : null,
        tags: thread.tags.map((t) => t.name),
        posts: thread.posts.map((post) => ({
          id: post.id,
          threadId: post.threadId,
          authorId: post.authorId,
          createdAt: post.createdAt,
          isHidden: post.isHidden,
          content: post.versions[0]?.content ?? "",
          polls: post.polls.map((poll) => ({
            id: poll.id,
            question: poll.question,
            deadline: poll.deadline,
            options: poll.options.map((opt) => ({ id: opt.id, text: opt.text })),
          })),
          replies: post.replies.map((reply) => ({
            id: reply.id,
            threadId: reply.threadId,
            parentId: reply.parentId,
            authorId: reply.authorId,
            createdAt: reply.createdAt,
            isHidden: reply.isHidden,
            content: reply.versions[0]?.content ?? "",
            polls: reply.polls.map((poll) => ({
              id: poll.id,
              question: poll.question,
              deadline: poll.deadline,
              options: poll.options.map((opt) => ({ id: opt.id, text: opt.text })),
            })),
          })),
        })),
      };
    });

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("Error fetching threads:", error);
    return NextResponse.json({ error: "Unable to fetch threads" }, { status: 500 });
  }
}



// Create a new thread with an initial post
export async function POST(req: Request) {
  try {
    // --- AUTH ---
    const userId = getUserId(req as any); // cast to NextRequest temporarily
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Ensure user exists and is not banned
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const banCheck = await enforceNotBanned(userId);
    if (banCheck) return banCheck;

    const body = await req.json();
    const { title, content, tags, teamId, matchId } = body;

    // Validate required fields
    if (!title || !content) {
      return NextResponse.json(
        { error: "Missing required fields: title, content" },
        { status: 400 }
      );
    }

    // Convert numeric IDs
    const numericMatchId = matchId ? Number(matchId) : null;
    const numericTeamId = teamId ? Number(teamId) : null;

    // A thread may belong to a team OR a match OR neither — but not both
    if (numericTeamId && numericMatchId) {
      return NextResponse.json(
        { error: "Thread cannot belong to both a team and a match" },
        { status: 400 }
      );
    }

    if (numericTeamId) {
      const team = await prisma.team.findUnique({ where: { id: numericTeamId } });
      if (!team) {
        return NextResponse.json({ error: "Team not found" }, { status: 404 });
      }
    }

    let opensAt: Date | null = null;
    let closesAt: Date | null = null;

    if (numericMatchId) {
      const match = await prisma.match.findUnique({ where: { id: numericMatchId } });
      if (!match) {
        return NextResponse.json({ error: "Match not found" }, { status: 404 });
      }

      const open = new Date(match.startTime);
      open.setDate(open.getDate() - 14);

      const close = new Date(match.endTime ?? new Date());
      close.setDate(close.getDate() + 14);

      opensAt = open;
      closesAt = close;
    }

    // Create thread with first post and tags
    const createdThread = await prisma.thread.create({
      data: {
        title,
        authorId: userId,
        teamId: numericTeamId,
        matchId: numericMatchId,
        opensAt,
        closesAt,
        posts: {
          create: [
            {
              authorId: userId,
              versions: { create: [{ content }] },
            },
          ],
        },
        tags: tags?.length
          ? {
              // Note: ChatGPT 5.0 was used to create this part with connectOrCreate
              connectOrCreate: tags.map((tagName: string) => ({
                where: { name: tagName },
                create: { name: tagName },
              })),
            }
          : undefined,
      },
      include: {
        team: true,
        match: { include: { homeTeam: true, awayTeam: true } },
        posts: { include: { versions: true } },
        tags: true,
      },
    });

    const response = {
      id: createdThread.id,
      title: createdThread.title,
      authorId: createdThread.authorId,
      createdAt: createdThread.createdAt,
      teamId: createdThread.teamId,
      team: createdThread.team?.name ?? null,
      matchId: createdThread.matchId,
      match: createdThread.match
        ? {
            id: createdThread.match.id,
            homeTeam: createdThread.match.homeTeam?.name ?? null,
            awayTeam: createdThread.match.awayTeam?.name ?? null,
            startTime: createdThread.match.startTime,
            endTime: createdThread.match.endTime,
          }
        : null,
      posts: createdThread.posts.map((post) => ({
        id: post.id,
        authorId: post.authorId,
        threadId: post.threadId,
        createdAt: post.createdAt,
        content: post.versions[0]?.content ?? "",
      })),
      tags: createdThread.tags.map((tag) => tag.name),
    };

    // Run AI content checker
    await autoReportContent({ threadId: createdThread.id, content: createdThread.title });
    const initialPost = createdThread.posts[0];
    await autoReportContent({ postId: initialPost.id, content: initialPost.versions[0]?.content ?? "" });

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error("Error creating thread:", error);
    return NextResponse.json({ error: "Unable to create thread" }, { status: 500 });
  }
}