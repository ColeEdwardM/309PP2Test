import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// POST /api/users/:id/follow — follow a user
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const followerId = getUserId(request);
  if (!followerId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const followingId = parseInt(id);
  if (isNaN(followingId)) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  // Can't follow yourself
  if (followerId === followingId) {
    return NextResponse.json({ error: "You cannot follow yourself" }, { status: 400 });
  }

  try {
    // Check target user exists
    const targetUser = await prisma.user.findUnique({ where: { id: followingId } });
    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Check already following
    const existing = await prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId: followerId,
          followingId,
        },
      },
    });
    if (existing) {
      return NextResponse.json({ error: "Already following this user" }, { status: 409 });
    }

    await prisma.follow.create({
      data: {
        followerId:  followerId,
        followingId,
      },
    });

    return NextResponse.json({ message: "Followed successfully" }, { status: 201 });
  } catch (error) {
    console.error("Error following user:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// DELETE /api/users/:id/follow — unfollow a user
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const followerId = getUserId(request);
  if (!followerId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const followingId = parseInt(id);
  if (isNaN(followingId)) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  try {
    // Check follow exists
    const existing = await prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId: followerId,
          followingId,
        },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "You are not following this user" }, { status: 404 });
    }

    await prisma.follow.delete({
      where: {
        followerId_followingId: {
          followerId: followerId,
          followingId,
        },
      },
    });

    return NextResponse.json({ message: "Unfollowed successfully" }, { status: 200 });
  } catch (error) {
    console.error("Error unfollowing user:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}