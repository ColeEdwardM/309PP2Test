import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const userId = parseInt(id);
  if (isNaN(userId)) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        avatarUrl: true,
        isBanned: true,
        favoriteTeam: {
          select: { id: true, name: true },
        },
        _count: {
          select: {
            followers: true,
            following: true,
          },
        },
        threads: {
          where: { isHidden: false },
          select: {
            id: true,
            title: true,
            createdAt: true,
            tags: { select: { id: true, name: true } },
            team: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const posts = await prisma.post.findMany({
      where: {
        authorId: userId,
        isHidden: false,
        parentId: null,
      },
      select: {
        id: true,
        createdAt: true,
        thread: { select: { id: true, title: true } },
        versions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { content: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    const replies = await prisma.post.findMany({
      where: {
        authorId: userId,
        isHidden: false,
        parentId: { not: null },
      },
      select: {
        id: true,
        createdAt: true,
        parentId: true,
        thread: { select: { id: true, title: true } },
        versions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { content: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    return NextResponse.json({
      id:             user.id,
      username:       user.username,
      avatarUrl:      user.avatarUrl,
      isBanned:       user.isBanned,
      favoriteTeam:   user.favoriteTeam,
      followersCount: user._count.followers,
      followingCount: user._count.following,
      threads:        user.threads,
      posts,
      replies,
    }, { status: 200 });

  } catch (error) {
    console.error("Error fetching user profile:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}