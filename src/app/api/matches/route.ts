import { NextResponse, NextRequest } from "next/server";
import { PrismaClient, Match } from "@prisma/client";

const prisma = new PrismaClient();


interface MatchExtended extends Match {
  homeTeam: any,
  awayTeam: any,
  threads: any,
}

function cleanMatch(match: MatchExtended): any {
  return  {
    id: match.id,
    season: match.season,
    matchday: match.matchday,
    winner: match.winner,
    homeGoals: match.homeGoals,
    awayGoals: match.awayGoals,
    startTime: match.startTime,
    endTime: match.endTime,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    threads: match.threads,
  }
}

/**
 * By default, get the 10 most recent upcoming and played matches.
 */
export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  let seasonString = searchParams.get('season');
  const matchdayString = searchParams.get('matchday');
  const now = new Date();

  // return matches for a specific matchday
  if (matchdayString !== null) {
    // check matchday
    const matchday = parseInt(matchdayString);
    if (isNaN(matchday) || matchday < 1 || matchday > 38)
      return NextResponse.json({ error: "Invalid matchday" }, { status: 400 });

    // default to current season if missing
    const defaultSeason = now.getMonth() >= 8 ? now.getFullYear()
                                              : now.getFullYear() - 1;
    const season = seasonString === null ? defaultSeason
                                         : parseInt(seasonString)
    if (isNaN(season))
      return NextResponse.json({ error: "Invalid season" }, { status: 400 });

    // return matches and threads
    try {
      // console.log(`DEBUGGING: season: ${season}, matchday: ${matchday}`);
      const matches = await prisma.match.findMany({
        where: { season, matchday },
        include: { homeTeam: true, awayTeam: true, threads: true },
      })
      const response = matches.map(cleanMatch);
      const test = await prisma.match.findFirst({
        select: {
          _count: { select: { threads: true } }
        }
      });
      // console.log(`DEBUGGING: thread count: ${test?._count.threads}`);
      return NextResponse.json(response, { status: 200 });
    } catch (error) {
      console.error("Error fetching matches", error);
      return NextResponse.json(
        { error: "Unable to fetch match" },
        { status: 500 }
      );
    }

  }

  // get the 10 most recent upcoming and played matches
  try {
    const time = new Date(now.getTime() - 120 * 60 * 1000);
    // 10 most recent matches
    const recent = await prisma.match.findMany({
      where: { startTime: { lte: time } },
      orderBy: { startTime: 'desc' },
      take: 10,
      include: { homeTeam: true, awayTeam: true, threads: true },
    });
    // 10 soonest matches
    const upcoming = await prisma.match.findMany({
      where: { startTime: { gte: time } },
      orderBy: { startTime: 'asc' },
      take: 10,
      include: { homeTeam: true, awayTeam: true, threads: true },
    });

    const response = {
      recent: recent.map(cleanMatch),
      upcoming: upcoming.map(cleanMatch),
    };
    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("Error fetching matches", error);
    return NextResponse.json(
      { error: "Unable to fetch match" },
      { status: 500 }
    );
  }

}
