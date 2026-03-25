import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Get all versions of a post (don't have to be the author)
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const resolvedParams = await params;
  const postId = parseInt(resolvedParams.id, 10);

  if (isNaN(postId)) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  const pageParam = req.nextUrl.searchParams.get("page");
  const limitParam = req.nextUrl.searchParams.get("limit");

  const page = pageParam ? parseInt(pageParam, 10) : 1;
  const limit = limitParam ? parseInt(limitParam, 10) : 20;
  const skip = (page - 1) * limit;

  let currentRole: Role = Role.USER;
  const userId = getUserId(req); // null if no token
  if (userId !== null) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (user?.role === Role.ADMIN) {
      currentRole = Role.ADMIN;
    }
  }

  try {
    // Fetch the post (all fields needed)
    const post = await prisma.post.findUnique({
      where: { id: postId },
    });

    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    // Only block if hidden and not admin
    if (post.isHidden && currentRole !== Role.ADMIN) {
      return NextResponse.json({ error: "Post not found or deleted" }, { status: 404 });
    }

    // Fetch all versions for the post
    const versions = await prisma.postVersion.findMany({
      where: { postId },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });

    return NextResponse.json(
      versions.map((v) => ({
        versionId: v.id,
        content: v.content,
        createdAt: v.createdAt,
      })),
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching post versions:", error);
    return NextResponse.json({ error: "Unable to fetch post versions" }, { status: 500 });
  }
}