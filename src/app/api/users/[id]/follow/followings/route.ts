import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// GET /api/users/<id>/follow/followings — list of users that <id> is following
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {

  const userId = getUserId(_request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const profileUserId = parseInt(id);
  if (isNaN(profileUserId)) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  try {
    const following = await prisma.follow.findMany({
      where: { followerId: profileUserId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        following: {
          select: { id: true, username: true, avatarUrl: true },
        },
      },
    });

    return NextResponse.json(
      following.map((f) => ({
        followId:   f.id,
        followedAt: f.createdAt,
        user: f.following,
      })),
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching following:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}