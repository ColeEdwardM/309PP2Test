import { PrismaClient, Team } from '@prisma/client';
import { createMatchThread } from '../src/lib/matchThread.ts';
import axios from 'axios';
import Redis from 'ioredis';

const prisma = new PrismaClient();
const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
  throw new Error("REDIS_URL is not defined in the environment");
}

const redis = new Redis(redisUrl);

redis.on("connect", () => console.log("Connected to Redis!"));
redis.on("error", (err) => console.error("Redis error:", err));

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomChoice<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomDateWithinLastDays(days: number): Date {
  const now = Date.now();
  return new Date(now - Math.random() * days * 24 * 60 * 60 * 1000);
}

// ---------------------- USERS ----------------------
async function seedUsers(): Promise<number[]> {
  const teams = await prisma.team.findMany();
  const emails = ["alice@example.com","bob@example.com","charlie@example.com","dave@example.com","eve@example.com"];
  const userIds: number[] = [];

  for (const email of emails) {
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      const favoriteTeam = randomChoice(teams);
      user = await prisma.user.create({
        data: {
          username: email.split("@")[0],
          email,
          password: "$2a$12$EglUmngsfwkhYM9Ea1K2l.OAznxljnOkWdDvbeIgAj.VYJY87zArK",
          role: "USER",
          favoriteTeamId: favoriteTeam.id,
        },
      });
      console.log(`Created user ${email}`);
    } else {
      console.log(`User ${email} exists`);
    }
    userIds.push(user.id);
  }

  // one admin
  let admin = await prisma.user.findUnique({ where: { email: "admin@sportsdeck.com" } });
  if (!admin) {
    admin = await prisma.user.create({
      data: {
        username: "admin",
        email: "admin@sportsdeck.com",
        password: "$2a$12$EglUmngsfwkhYM9Ea1K2l.OAznxljnOkWdDvbeIgAj.VYJY87zArK",
        role: "ADMIN",
      },
    });
    console.log("Created admin user");
  }

  return userIds;
}

// ---------------------- THREADS & POSTS ----------------------
async function seedThreadsAndPosts(userIds: number[]) {
  const teams = await prisma.team.findMany();
  const matches = await prisma.match.findMany();

  for (let i = 0; i < 10; i++) {
    const authorId = randomChoice(userIds);
    const team = randomChoice(teams);
    const match = randomChoice(matches);

    const thread = await prisma.thread.create({
      data: {
        title: `Discussion about ${team.name} #${i}`,
        authorId,
        teamId: team.id,
        matchId: match.id,
        createdAt: randomDateWithinLastDays(30),
      },
    });

    const numPosts = randomInt(3, 8);
    let previousPosts: number[] = [];
    for (let j = 0; j < numPosts; j++) {
      const postAuthor = randomChoice(userIds);
      const parentId = previousPosts.length && Math.random() > 0.5 ? randomChoice(previousPosts) : null;

      const post = await prisma.post.create({
        data: { threadId: thread.id, authorId: postAuthor, parentId, sentiment: parseFloat((Math.random() * 2 - 1).toFixed(2)), createdAt: randomDateWithinLastDays(30) },
      });

      previousPosts.push(post.id);

      await prisma.postVersion.create({
        data: { postId: post.id, content: `This is a generated post #${j} in thread #${i}.` },
      });
    }

    console.log(`Thread ${thread.id} seeded with ${numPosts} posts`);
  }
}

// ---------------------- SYSTEM USER ----------------------
async function ensureSystemUser() {
  let systemUser = await prisma.user.findUnique({ where: { email: "system@sportsdeck.com" } });

  if (!systemUser) {
    systemUser = await prisma.user.create({
      data: { username: "System", email: "system@sportsdeck.com", password: "$2a$12$EglUmngsfwkhYM9Ea1K2l.OAznxljnOkWdDvbeIgAj.VYJY87zArK", role: "ADMIN" },
    });
    console.log("System user created with id=" + systemUser.id);
  } else {
    console.log("System user already exists, skipping.");
  }

  return systemUser;
}

// ---------------------- TEAMS ----------------------
async function getOrCreateTeam(name: string, nickname: string | null, code: string, crest: string): Promise<Team> {
  const existingTeam = await prisma.team.findUnique({ where: { code } });
  if (existingTeam) return existingTeam;
  console.log(`Creating team: name=${name}, nickname=${nickname}, code=${code}`);
  return await prisma.team.create({ data: { name, nickname, code, crest } });
}

async function findTeamIdAny(team: any): Promise<number | null> {
  if (!team || typeof team !== "object") return null;
  const { name, shortName, tla, crest } = team;
  if (![name, shortName, tla, crest].every((x) => typeof x === "string")) return null;
  const prismaTeam = await getOrCreateTeam(name, shortName, tla, crest);
  return prismaTeam.id;
}

// ---------------------- MATCHES ----------------------
async function createMatches(season: number): Promise<void> {
  const cacheKey = `matches:${season}`;
  const cachedMatches = await redis.get(cacheKey);
  if (cachedMatches) {
    console.log(`Matches for season ${season} loaded from Redis cache`);
    return;
  }

  const existingMatches = await prisma.match.count({ where: { season } });
  if (existingMatches > 0) {
    console.log(`Matches already exist for season ${season}, skipping API call.`);
    return;
  }

  const res = await axios.get("https://api.football-data.org/v4/competitions/PL/matches", {
    params: { season },
    headers: { "X-Auth-Token": process.env.FOOTBALL_DATA_API_KEY },
  });

  const data = res.data;
  if (!data?.matches || !Array.isArray(data.matches)) return console.error(`ERROR: Season ${season} response has no matches`);

  const createdMatches = [];
  for (const [index, match] of data.matches.entries()) {
    const { score, homeTeam, awayTeam, utcDate, matchday } = match;
    if (!score || !homeTeam || !awayTeam || !utcDate || !matchday) continue;

    const homeTeamId = await findTeamIdAny(homeTeam);
    const awayTeamId = await findTeamIdAny(awayTeam);
    if (!homeTeamId || !awayTeamId) continue;

    let winner: number | null = null;
    if (score.winner === "HOME_TEAM") winner = homeTeamId;
    else if (score.winner === "AWAY_TEAM") winner = awayTeamId;

    const homeGoals = typeof score.fullTime?.home === "number" ? score.fullTime.home : null;
    const awayGoals = typeof score.fullTime?.away === "number" ? score.fullTime.away : null;
    const startTime = new Date(utcDate);
    if (isNaN(+startTime)) continue;

    try {
      const createdMatch = await prisma.match.create({
        data: { season, matchday, homeTeamId, awayTeamId, winner, homeGoals, awayGoals, startTime },
      });
      createdMatches.push(createdMatch);

      try { await createMatchThread(createdMatch.id); } 
      catch (threadError) { console.error(`Failed to create thread for match ${createdMatch.id}`, threadError); }
    } catch (err) {
      console.error(`Prisma error creating match ${index}`, err);
    }
  }

  // Store matches in Redis cache for 1 hour
  await redis.set(cacheKey, JSON.stringify(createdMatches), "EX", 3600);
  console.log(`Season ${season} matches seeded and cached in Redis.`);
}

// ---------------------- MAIN ----------------------
async function main() {
  await ensureSystemUser();
  const userIds = await seedUsers();
  await createMatches(2025);
  await seedThreadsAndPosts(userIds);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => {
    await prisma.$disconnect();
    await redis.quit();
  });
