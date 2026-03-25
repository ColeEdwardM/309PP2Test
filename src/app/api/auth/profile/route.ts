import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// GET /api/auth/profile — get current user profile
export async function GET(request: NextRequest) {
  const userId = getUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        avatarUrl: true,
        favoriteTeamId: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json(user, { status: 200 });
  } catch (error) {
    console.error("Error fetching profile:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// PUT /api/auth/profile — update profile
export async function PUT(request: NextRequest) {
  const userId = getUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { username, avatarUrl, favoriteTeamId } = await request.json();

    // Validate
    if (username !== undefined && typeof username !== "string") {
      return NextResponse.json({ error: "Invalid username" }, { status: 400 });
    }
    if (avatarUrl !== undefined && typeof avatarUrl !== "string") {
      return NextResponse.json({ error: "Invalid avatar URL" }, { status: 400 });
    }
    if (favoriteTeamId !== undefined && typeof favoriteTeamId !== "number") {
      return NextResponse.json({ error: "Invalid favoriteTeamId" }, { status: 400 });
    }

    if (favoriteTeamId !== undefined) {
        const existingTeam = await prisma.team.findUnique({ where: { id: favoriteTeamId } });
        if (!existingTeam) {
          return NextResponse.json({ error: "Favorite team not found" }, { status: 404 });
        }
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(username !== undefined && { username }),
        ...(avatarUrl !== undefined && { avatarUrl }),
        ...(favoriteTeamId !== undefined && { favoriteTeamId }),
      },
      select: {
        id: true,
        email: true,
        username: true,
        avatarUrl: true,
        favoriteTeamId: true,
      },
    });

    return NextResponse.json(updatedUser, { status: 200 });
  } catch (error) {
    console.error("Error updating profile:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}