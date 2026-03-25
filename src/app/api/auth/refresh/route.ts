import { NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import jwt from "jsonwebtoken";

const prisma = new PrismaClient();

export async function POST(request: Request) {
  const { refreshToken } = await request.json();

  if (!refreshToken) {
    return NextResponse.json({ error: "Refresh token required" }, { status: 400 });
  }
  try {
    const storedToken = await prisma.refreshToken.findUnique({
        where: { token: refreshToken },
        include: { user: true },
    });

    if (!storedToken) {
        return NextResponse.json({ error: "Invalid refresh token" }, { status: 401 });
  }
  
    if (storedToken.expiresAt < new Date()) {
        await prisma.refreshToken.delete({ where: { token: refreshToken } });
        return NextResponse.json({ error: "Refresh token expired" }, { status: 401 });
    }
    
    const user = storedToken.user;
    const newAccessToken = jwt.sign({ userId: user.id }, process.env.JWT_SECRET!, { expiresIn: "1h" });

    return NextResponse.json({ token: newAccessToken });
    } catch (error) {
        console.error("Error refreshing token:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}