import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// GET /api/users/<id>/follow/followers — list of users following <id>
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {

  const userId = getUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const profileUserId = parseInt(id);
  if (isNaN(profileUserId)) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  try {
    const followers = await prisma.follow.findMany({
      where: { followingId: profileUserId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        follower: {
          select: { id: true, username: true, avatarUrl: true },
        },
      },
    });

    return NextResponse.json(
      followers.map((f) => ({
        followId:  f.id,
        followedAt: f.createdAt,
        user: f.follower,
      })),
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching followers:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// DELETE /api/users/<id>/follow/followers — remove a follower
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = getUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const profileUserId = parseInt(id);
  if (isNaN(profileUserId) || profileUserId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { followerId } = await request.json();

  if (!followerId || typeof followerId !== "number") {
    return NextResponse.json({ error: "Invalid followerId" }, { status: 400 });
  }

  // Can't remove yourself
  if (followerId === userId) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const existing = await prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId,
          followingId: userId,
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Follower not found" }, { status: 404 });
    }

    await prisma.follow.delete({
      where: {
        followerId_followingId: {
          followerId,
          followingId: userId,
        },
      },
    });

    return NextResponse.json({ message: "Follower removed successfully" }, { status: 200 });
  } catch (error) {
    console.error("Error removing follower:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}