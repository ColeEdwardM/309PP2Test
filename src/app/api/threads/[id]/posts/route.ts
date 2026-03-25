import { NextResponse, NextRequest  } from "next/server";
import { PrismaClient, Role} from "@prisma/client";
import { autoReportContent } from "@/lib/autoReport";
import { enforceNotBanned } from "@/lib/checkBan";
import { hiddenFilter } from "@/lib/filters";
import { getUser } from "@/lib/auth";
import axios from "axios";

const prisma = new PrismaClient();

// Post to a thread with given ID
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const resolvedParams = await params;
  const threadId = parseInt(resolvedParams.id, 10);

  if (isNaN(threadId)) {
    return NextResponse.json({ error: "Invalid thread ID" }, { status: 400 });
  }

  try {
    // ---- AUTHENTICATION ----
    const user = await getUser(req); 
    const authorId = user.id;
    const currentRole = user.role;

    // ---- REQUEST BODY ----
    const body = await req.json();
    const { content, parentId } = body;

    if (!content || content.trim() === "") {
      return NextResponse.json(
        { error: "Content is required" },
        { status: 400 }
      );
    }

    // ---- BAN CHECK ----
    const banCheck = await enforceNotBanned(authorId);
    if (banCheck) return banCheck;

    // ---- PARENT POST VALIDATION ----
    if (parentId) {
      const parentPost = await prisma.post.findUnique({
        where: { id: parentId },
      });

      if (!parentPost) {
        return NextResponse.json(
          { error: "Invalid parent post" },
          { status: 400 }
        );
      }

      if (parentPost.threadId !== threadId) {
        return NextResponse.json(
          { error: "Parent post not in given thread" },
          { status: 400 }
        );
      }

      if (parentPost.isHidden && currentRole !== Role.ADMIN) {
        return NextResponse.json(
          { error: "Parent post is deleted" },
          { status: 400 }
        );
      }
    }

    // ---- THREAD VALIDATION ----
    const thread = await prisma.thread.findUnique({
      where: { id: threadId, ...hiddenFilter(currentRole) },
      include: { match: true },
    });

    if (!thread) {
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }

    const now = new Date();
    let threadOpen: Date;
    let threadClose: Date;

    if (thread.matchId && thread.match) {
      const matchStart = thread.match.startTime;
      const matchEnd = thread.match.endTime ?? now;

      const maxOpen = new Date(matchStart);
      maxOpen.setDate(maxOpen.getDate() - 14);

      const maxClose = new Date(matchEnd);
      maxClose.setDate(maxClose.getDate() + 14);

      threadOpen = thread.opensAt
        ? new Date(Math.max(thread.opensAt.getTime(), maxOpen.getTime()))
        : maxOpen;
      threadClose = thread.closesAt
        ? new Date(Math.min(thread.closesAt.getTime(), maxClose.getTime()))
        : maxClose;
    } else {
      threadOpen = thread.opensAt ?? new Date(0);
      threadClose = thread.closesAt ?? new Date(8640000000000000);
    }

    if (now < threadOpen) {
      return NextResponse.json(
        { error: "Thread is not open yet" },
        { status: 403 }
      );
    }
    if (now > threadClose) {
      return NextResponse.json(
        { error: "Thread has been closed" },
        { status: 403 }
      );
    }

    // ---- SENTIMENT ----
    const sentiment = await predictSentiment(content, authorId, threadId, thread.matchId);

    const safeParentId = parentId && typeof parentId === "number" ? parentId : null;

    // ---- CREATE POST ----
    const createdPost = await prisma.post.create({
      data: {
        threadId,
        authorId,
        parentId: parentId ?? null,
        sentiment,
        versions: {
          create: { content },
        },
      },
      include: { versions: true },
    });

    const response = {
      id: createdPost.id,
      threadId: createdPost.threadId,
      parentId: createdPost.parentId ?? null,
      authorId: createdPost.authorId,
      createdAt: createdPost.createdAt,
      isHidden: createdPost.isHidden,
      content: createdPost.versions[0]?.content ?? "",
    };

    // ---- AUTO REPORT ----
    await autoReportContent({
      postId: createdPost.id,
      content: createdPost.versions[0]?.content ?? "",
    });

    return NextResponse.json(response, { status: 201 });
  } catch (error: any) {
    if (error.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    console.error("Error creating post:", error);
    return NextResponse.json(
      { error: "Unable to create post" },
      { status: 500 }
    );
  }
}

async function predictSentiment(
  content: string,
  authorId: number,
  threadId: number,
  matchId: number | null
): Promise<number | null> {
  if (matchId === null)
    return null;

  // get user team id
  const author = await prisma.user.findUnique({
    where: { id: authorId },
  })
  if (author === null)
    return null;
  const authorTeam = author.favoriteTeamId;

  // get match team ids
  const match = await prisma.match.findUnique({
    where: { id: matchId }
  });
  if (match === null)
    return null;
  const homeTeamId = match.homeTeamId;
  const awayTeamId = match.awayTeamId;

  if (authorTeam !== homeTeamId && authorTeam !== awayTeamId)
    return null;
  // author belongs to one of the teams, so sentiment assessment is needed
  const res = await axios.post(
    'https://router.huggingface.co/hf-inference/models/tabularisai/multilingual-sentiment-analysis',
    {
      inputs: content
    },
    {
      headers: {
        'Authorization': `Bearer ${process.env.HUGGING_FACE_API_KEY}`
      }
    }
  );
  const data = res.data;
  if (!Array.isArray(data) || data.length === 0) {
    console.error(`ERROR: returned data should be non-empty array`);
    return null;
  }

  const labels = data[0];
  if (!Array.isArray(labels) || labels.length === 0) {
    console.error(`ERROR: data[0] should be non-empty array`);
    return null;
  }

  // take the most certain prediction
  let prediction = 0;
  let certainty = 0;
  for (let [index, item] of labels.entries()) {
    const { label, score } = item;
    if (typeof label !== 'string' || typeof score !== 'number') {
      console.error(`ERROR: labels[${index}] is missing label or score`);
      return null;
    }
    if (score <= certainty)
      continue;
    certainty = score;
    if (label === 'Postitve' || label === 'Very Positive') {
      prediction = 1;
    } else if (label === 'Negative' || label === 'Very Negative') {
      prediction = -1;
    } else if (label === 'Neutral') {
      prediction = 0;
    } else {
      console.error(`ERROR: unrecognized label '${label}'`);
    }
  }

  // add sentiment contribution to correct team
  const updateData = authorId === homeTeamId
    ? {
        homeSentiment: { increment: prediction },
        homePosts: { increment: 1 },
      }
    : {
        awaySentiment: { increment: prediction },
        awayPosts: { increment: 1 },
      };
  await prisma.thread.update({
    where: { id: threadId },
    data: updateData
  })

  return prediction;
}
