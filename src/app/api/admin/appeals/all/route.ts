import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get all appeals (admin only)
export async function GET(req: NextRequest) {
  const userId = getUserId(req);

  // Must be logged in
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Must be admin
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (!user || user.role !== Role.ADMIN) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const url = new URL(req.url);
  const pageParam = url.searchParams.get("page");
  const limitParam = url.searchParams.get("limit");

  const page = pageParam ? parseInt(pageParam, 10) : 1;
  const limit = limitParam ? parseInt(limitParam, 10) : 20;
  const skip = (page - 1) * limit;

  try {
    const appeals = await prisma.appeal.findMany({
      orderBy: { createdAt: "desc" }, // newest first
      include: {
        user: { select: { id: true, username: true, email: true } },
      },
      skip,
      take: limit,
    });

    return NextResponse.json({ appeals }, { status: 200 });
  } catch (error) {
    console.error("Error fetching appeals:", error);
    return NextResponse.json(
      { error: "Unable to fetch appeals" },
      { status: 500 }
    );
  }
}