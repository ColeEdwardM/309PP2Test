import { NextResponse } from "next/server";
import { PrismaClient, Team } from "@prisma/client";
import axios from 'axios';


const prisma = new PrismaClient();

interface Standing {
  position: number,
  team: Team,
  playedGames: number,
  won: number,
  draw: number,
  lost: number,
  goalsFor: number,
  goalsAgainst: number,
}

async function getOrCreateTeam(
  name: string,
  nickname: string | null,
  code: string,
  crest: string,
): Promise<Team> {
  // check if team already exists
  const existingTeam = await prisma.team.findFirst({
    where: { OR: [{ name }, { nickname }, { code }] }
  });
  if (existingTeam)
    return existingTeam;

  // team does not exist, so create it
  const newTeam = await prisma.team.create({
    data: {
      name,
      nickname,
      code,
      crest,
    }
  });
  return newTeam;
}

export async function GET(req: Request) {
  try {
    // get the standings table
    const res = await axios.get(
      'https://api.football-data.org/v4/competitions/PL/standings',
      {
        headers: { 'X-Auth-Token': process.env.FOOTBALL_DATA_API_KEY }
      }
    );
    const data = res.data;
    // console.log(`DEBUGGING: fetching standings`);
    // console.log(data? Object.keys(data) : data);

    // safely destructure
    if (data === null) {
      console.error(`ERROR: response had no data`);
      throw new Error('failed to fetch standings');
    }

    const { standings } = data;
    if (!Array.isArray(standings)) {
      console.error(`ERROR: 'standings' is missing`);
      throw new Error('failed to fetch standings');
    }

    const filteredStandings = standings.filter(standing => {
      const { type } = standing;
      return typeof type === 'string' && type === 'TOTAL';
    });
    if (filteredStandings.length === 0) {
      console.error(`ERROR: could not find total standings`);
      throw new Error('failed to fetch standings');
    }
    const totalStandings = filteredStandings[0];
    const { table } = totalStandings;
    const response: Standing[] = [];
    for (let [index, standing] of table.entries()) {
      const {
        position,
        team,
        playedGames,
        won,
        draw,
        lost,
        goalsFor,
        goalsAgainst
      } = standing;

      // validate number fields
      if (
        typeof position !== 'number'
        || typeof playedGames !== 'number'
        || typeof won !== 'number'
        || typeof draw !== 'number'
        || typeof lost !== 'number'
        || typeof goalsFor !== 'number'
        || typeof goalsAgainst !== 'number'
      ) {
        console.error(`ERROR: table entry ${index} is missing some field`);
        console.error(Object.keys(standing));
        throw new Error('failed to fetch standings');
      }

      // validate team
      const { name, shortName, tla, crest } = team;
      const prismaTeam = await getOrCreateTeam(name, shortName, tla, crest);
      response.push({
        position,
        team: prismaTeam,
        playedGames,
        won,
        draw,
        lost,
        goalsFor,
        goalsAgainst
      })
    }
    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("Error fetching standings", error);
    return NextResponse.json(
      { error: "Unable to fetch match" },
      { status: 500 }
    );
  }

};
