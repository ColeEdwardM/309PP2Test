import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = getUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const profileId = parseInt(id);
  if (isNaN(profileId) || profileId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const page  = Math.max(1, parseInt(searchParams.get("page")  ?? "1"));
  const limit = Math.min(50, parseInt(searchParams.get("limit") ?? "20"));
  const skip  = (page - 1) * limit;

  try {
    const currentUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        favoriteTeamId: true,
        following: { select: { followingId: true } },
        posts: { select: { id: true } },
      },
    });

    if (!currentUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const followingIds = currentUser.following.map((f) => f.followingId);
    const myPostIds    = currentUser.posts.map((p) => p.id);

    // 1. Posts from followed users — group by thread
    const followedPosts = await prisma.post.findMany({
      where: {
        authorId: { in: followingIds },
        isHidden: false,
      },
      select: {
        id: true,
        createdAt: true,
        parentId: true,
        author:  { select: { id: true, username: true, avatarUrl: true } },
        thread:  { select: { id: true, title: true } },
        versions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { content: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    // Group followed posts by thread
    const followedByThread = new Map<number, {
      type: "followed_activity",
      threadId: number,
      threadTitle: string,
      latestAt: Date,
      postCount: number,
      replyCount: number,
      actors: { id: number, username: string | null, avatarUrl: string | null }[],
      preview: string | undefined,
    }>();

    for (const post of followedPosts) {
      const threadId = post.thread.id;
      const existing = followedByThread.get(threadId);
      const actorAlreadyAdded = existing?.actors.some((a) => a.id === post.author.id);

      if (!existing) {
        followedByThread.set(threadId, {
          type:        "followed_activity",
          threadId,
          threadTitle: post.thread.title,
          latestAt:    post.createdAt,
          postCount:   post.parentId === null ? 1 : 0,
          replyCount:  post.parentId !== null ? 1 : 0,
          actors:      [post.author],
          preview:     post.versions[0]?.content,
        });
      } else {
        existing.latestAt  = existing.latestAt > post.createdAt ? existing.latestAt : post.createdAt;
        existing.postCount  += post.parentId === null ? 1 : 0;
        existing.replyCount += post.parentId !== null ? 1 : 0;
        if (!actorAlreadyAdded) existing.actors.push(post.author);
      }
    }

    // 2. Replies to my posts — group by my post
    const repliesToMe = await prisma.post.findMany({
      where: {
        parentId: { in: myPostIds },
        isHidden: false,
        authorId: { not: userId },
      },
      select: {
        id: true,
        createdAt: true,
        parentId: true,
        author: { select: { id: true, username: true, avatarUrl: true } },
        thread: { select: { id: true, title: true } },
        versions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { content: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    // Group replies by parentId (my post)
    const repliesByPost = new Map<number, {
      type: "replies_to_me",
      myPostId: number,
      threadId: number,
      threadTitle: string,
      latestAt: Date,
      replyCount: number,
      actors: { id: number, username: string | null, avatarUrl: string | null }[],
      latestPreview: string | undefined,
    }>();

    for (const reply of repliesToMe) {
      const postId   = reply.parentId!;
      const existing = repliesByPost.get(postId);
      const actorAlreadyAdded = existing?.actors.some((a) => a.id === reply.author.id);

      if (!existing) {
        repliesByPost.set(postId, {
          type:          "replies_to_me",
          myPostId:      postId,
          threadId:      reply.thread.id,
          threadTitle:   reply.thread.title,
          latestAt:      reply.createdAt,
          replyCount:    1,
          actors:        [reply.author],
          latestPreview: reply.versions[0]?.content,
        });
      } else {
        existing.latestAt     = existing.latestAt > reply.createdAt ? existing.latestAt : reply.createdAt;
        existing.replyCount  += 1;
        existing.latestPreview = reply.versions[0]?.content;
        if (!actorAlreadyAdded) existing.actors.push(reply.author);
      }
    }

    // 3. Team threads — group by team
    const teamThreads = currentUser.favoriteTeamId
      ? await prisma.thread.findMany({
          where: { teamId: currentUser.favoriteTeamId, isHidden: false },
          select: {
            id: true,
            title: true,
            createdAt: true,
            author: { select: { id: true, username: true } },
            _count: { select: { posts: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 5,
        })
      : [];

    // 4. Team matches
    const teamMatches = currentUser.favoriteTeamId
      ? await prisma.match.findMany({
          where: {
            OR: [
              { homeTeamId: currentUser.favoriteTeamId },
              { awayTeamId: currentUser.favoriteTeamId },
            ],
          },
          select: {
            id: true,
            startTime: true,
            endTime: true,
            homeTeam: { select: { id: true, name: true } },
            awayTeam: { select: { id: true, name: true } },
          },
          orderBy: { startTime: "desc" },
          take: 5,
        })
      : [];

    // Merge feed groups and sort by latest activity
    const feedGroups = [
      ...Array.from(followedByThread.values()),
      ...Array.from(repliesByPost.values()),
    ]
      .sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime())
      .slice(skip, skip + limit);

    return NextResponse.json({
      feed: feedGroups,
      teamActivity: {
        threads: teamThreads,
        matches: teamMatches,
      },
      pagination: {
        page,
        limit,
        hasMore: feedGroups.length === limit,
      },
    }, { status: 200 });

  } catch (error) {
    console.error("Error fetching feed:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// Code generated by Claude code, with prompt: As a user, I want a personalized activity feed on my dashboard that shows recent posts and comments to my posts, or from the users I follow, as well as recent updates for my favorite team, including new match scores and new threads in the team's forum.