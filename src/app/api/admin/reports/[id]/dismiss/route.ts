import { NextRequest, NextResponse } from "next/server";
import { PrismaClient, Role } from "@prisma/client";
import { getUserId } from "@/lib/auth";

const prisma = new PrismaClient();

// Dismiss a report (admin only)
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const reportId = Number(id);

    if (isNaN(reportId)) {
      return NextResponse.json(
        { error: "Invalid report ID" },
        { status: 400 }
      );
    }

    // Require logged-in user
    const userId = getUserId(req);
    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized: login required" },
        { status: 401 }
      );
    }

    // Check admin role
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      );
    }

    if (user.role !== Role.ADMIN) {
      return NextResponse.json(
        { error: "Forbidden: admin access required" },
        { status: 403 }
      );
    }

    const report = await prisma.report.findUnique({
      where: { id: reportId },
    });

    if (!report) {
      return NextResponse.json(
        { error: "Report not found" },
        { status: 404 }
      );
    }

    if (report.status !== "PENDING") {
      return NextResponse.json(
        { error: "Report is already resolved" },
        { status: 400 }
      );
    }

    const updatedReport = await prisma.report.update({
      where: { id: reportId },
      data: { status: "DISMISSED" },
    });

    return NextResponse.json(updatedReport);
  } catch (error) {
    console.error("Error dismissing report:", error);
    return NextResponse.json(
      { error: "Failed to dismiss report" },
      { status: 500 }
    );
  }
}